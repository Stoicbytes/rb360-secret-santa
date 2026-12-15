-- Run in the Supabase SQL editor AFTER the migration, to create Deva's admin login.
-- It returns a one-time token, valid for 7 days. Open:
--     https://YOUR-APP.vercel.app/join#THE_TOKEN
-- Run it again if the link expires. If it returns no row, Deva has already joined.

select private.new_invite(m.id, 'admin') as admin_token
from public.members m
where m.display_name = 'Deva'
  and not exists (select 1 from public.profiles p where p.member_id = m.id);
