-- RB360 Secret Santa, part 6: profile photos, set by the admin only.
-- Run once in the Supabase SQL editor, after 0005.
--
--   * Each member may have one profile photo (members.photo_path). Without one, the app shows
--     the cartoon character as before.
--   * Only the admin can upload, change or remove a photo, for anyone on the team. Players cannot
--     upload to this bucket and cannot write members.photo_path (no grants, RPC is admin-only).
--   * Everyone on the team can see the photos (private bucket, signed links), like the characters.

begin;

alter table public.members
  add column photo_path text
  check (photo_path is null or (photo_path like id::text || '/%' and photo_path not like '%..%'));

create function private.am_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin')
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "profile photos: team reads" on storage.objects for select to authenticated
  using (bucket_id = 'profile-photos'
    and (select private.team_folder((storage.foldername(name))[1])));
create policy "profile photos: admin uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-photos'
    and (select private.am_admin())
    and (select private.team_folder((storage.foldername(name))[1])));
create policy "profile photos: admin deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'profile-photos'
    and (select private.am_admin())
    and (select private.team_folder((storage.foldername(name))[1])));

-- Sets (or, with an empty path, removes) a member's photo. Returns the old path so the app can
-- delete the old file.
create function public.admin_set_member_photo(p_member uuid, p_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_event uuid := private.require_admin();
  v_old text;
begin
  perform private.require_member(v_event, p_member);
  select photo_path into v_old from public.members where id = p_member for update;
  update public.members set photo_path = nullif(btrim(p_path), '') where id = p_member;
  return v_old;
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_member_id(), private.my_event_id(),
  private.my_recipient_id(), private.my_wishlist_open(),
  private.reveal_open(), private.my_giver_id(), private.team_folder(text),
  private.am_admin() to authenticated;

revoke execute on function public.admin_set_member_photo(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_set_member_photo(uuid, text) to authenticated;

commit;
