/**
 * Live data layer on Supabase.
 *
 * The browser only ever asks the database questions it is allowed to answer:
 * row-level security limits wishlists to your own plus your drawn person's,
 * and assignments are reachable only through get_my_recipient(). The draw and
 * every business rule run inside Postgres (see supabase/migrations).
 */
import type { Session } from '@supabase/supabase-js';
import { router } from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { GIFT_BUCKET, PROFILE_BUCKET, WISHLIST_BUCKET, friendly, isConfigured, supabase } from '@/lib/supabase';

export type Gift = {
  id: string;
  title: string;
  description: string;
  price: number | null;
  imagePath: string | null;
  imageUrl: string | null;
};
export type Me = { id: string; name: string; character: number; photoUrl: string | null; role: 'participant' | 'admin'; ready: boolean };
export type Member = { id: string; name: string; character: number; photoUrl: string | null; photoPath: string | null; ready: boolean };
export type Recipient = { id: string; name: string; character: number; photoUrl: string | null; gifts: Gift[] };
export type AdminRow = {
  id: string;
  name: string;
  character: number;
  role: 'participant' | 'admin';
  account: 'joined' | 'invited' | 'expired' | 'not_invited';
  giftCount: number;
  ready: boolean;
  inviteExpiresAt: string | null;
};
export type GiftInput = {
  title: string;
  description: string;
  price: number | null;
  /** A freshly picked local photo to upload, if any. */
  newImageUri: string | null;
  /** The already-uploaded photo to keep, if any. */
  keepPath: string | null;
};
export type MissionStatus = 'requested' | 'assigned' | 'accepted' | 'rejected' | 'done' | 'completed' | 'cancelled' | 'change_requested' | 'changed';
/** `role` is which side I am on. The other person's identity is never part of this. */
export type Mission = {
  id: string;
  role: 'santa' | 'receiver';
  body: string | null;
  status: MissionStatus;
  createdAt: string;
};
/** `place` is the Santa's rank by confirmed tasks. Players never receive the score itself. */
export type RevealRow = { giver: string; giverCharacter: number; recipient: string; recipientCharacter: number; place: number };
/** Admin only: one person's task numbers. */
export type DashStat = { assigned: number; completed: number; changes: number; waitingChanges: number; santaGiven: number; santaCompleted: number };
export type PeekPair = { giver: string; giverCharacter: number; recipient: string; recipientCharacter: number };
export type PeekTask = { giver: string; recipient: string; body: string | null; status: string; createdAt: string; updatedAt: string };
export type TeamProgress = { completed: number; assigned: number };
export type DraftPair = { giver: string; giverCharacter: number; recipient: string; recipientCharacter: number };
/** Numbers are the players' daily snapshot (midnight, India time); live once the reveal is open. */
export type LeaderRow = { place: number; name: string; character: number; /** `given` is sent to the admin only. */ given: number | null; completed: number; changes: number; score: number };
/** Real scores, for the admin only. */
export type AdminScore = { completed: number; passed: number };
export type GiftPost = { id: string; memberId: string; note: string | null; imagePath: string | null; imageUrl: string | null; createdAt: string };
export type Result<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

type Status = 'loading' | 'out' | 'in' | 'noprofile';

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: friendly(e) });
const randomId = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36);

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function useStoreImpl() {
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<Me | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [gifts, setGifts] = useState<Gift[]>([]);
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [drawn, setDrawn] = useState(false);
  const [autoDraw, setAutoDrawState] = useState(true);
  const [leaderboardVisible, setLeaderboardVisible] = useState(false);
  const [dash, setDash] = useState<Record<string, DashStat>>({});
  const [teamProgress, setTeamProgress] = useState<TeamProgress | null>(null);
  const [admin, setAdmin] = useState<AdminRow[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [revealAt, setRevealAt] = useState<number | null>(null);
  const [revealOpen, setRevealOpen] = useState(false);
  const [reveal, setReveal] = useState<RevealRow[]>([]);
  const [posts, setPosts] = useState<GiftPost[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderRow[]>([]);
  const [scores, setScores] = useState<Record<string, AdminScore>>({});
  const urlCache = useRef(new Map<string, { url: string; exp: number }>());
  const refreshing = useRef(false);

  const signUrls = useCallback(async (paths: string[], bucket: string = WISHLIST_BUCKET) => {
    const now = Date.now();
    const key = (p: string) => `${bucket}:${p}`;
    const need = paths.filter((p) => !(urlCache.current.get(key(p))?.exp! > now));
    if (need.length) {
      const { data } = await supabase.storage.from(bucket).createSignedUrls(need, 3600);
      for (const d of data ?? []) if (d.signedUrl && d.path) urlCache.current.set(key(d.path), { url: d.signedUrl, exp: now + 50 * 60 * 1000 });
    }
    return (p: string | null) => (p ? urlCache.current.get(key(p))?.url ?? null : null);
  }, []);

  /** Missions, the big reveal and shared gifts. All of it is empty until the draw. */
  const loadExtras = useCallback(
    async (isDrawn: boolean) => {
      if (!isDrawn) {
        setMissions([]);
        setRevealAt(null);
        setRevealOpen(false);
        setReveal([]);
        setPosts([]);
        setLeaderboard([]);
        setTeamProgress(null);
        return;
      }
      const [ms, info, lb, tp] = await Promise.all([
        supabase.rpc('get_my_missions'),
        supabase.rpc('reveal_info'),
        supabase.rpc('get_leaderboard'),
        supabase.rpc('get_team_progress'),
      ]);
      const tpRow = (tp.data as Row[] | null)?.[0];
      setTeamProgress(!tp.error && tpRow ? { completed: tpRow.completed, assigned: tpRow.assigned } : null);
      if (ms.error) throw ms.error;
      if (info.error) throw info.error;
      if (lb.error) throw lb.error;
      setLeaderboard(
        ((lb.data ?? []) as Row[]).map((x) => ({
          place: x.place,
          name: x.member_name,
          character: x.member_character,
          given: x.given,
          completed: x.completed,
          changes: x.changes,
          score: x.score,
        })),
      );
      setMissions(
        ((ms.data ?? []) as Row[]).map((x) => ({ id: x.id, role: x.role, body: x.body, status: x.status, createdAt: x.created_at })),
      );
      const i: Row | undefined = (info.data as Row[] | null)?.[0];
      const open = !!i?.is_open;
      setRevealAt(i ? new Date(i.reveal_at).getTime() : null);
      setRevealOpen(open);
      if (!open) {
        setReveal([]);
        setPosts([]);
        return;
      }
      const [rv, gp] = await Promise.all([
        supabase.rpc('get_reveal'),
        supabase.from('gift_posts').select('id, member_id, note, image_path, created_at').order('created_at', { ascending: false }),
      ]);
      if (rv.error) throw rv.error;
      if (gp.error) throw gp.error;
      setReveal(
        ((rv.data ?? []) as Row[]).map((x) => ({
          giver: x.giver_name,
          giverCharacter: x.giver_character,
          recipient: x.recipient_name,
          recipientCharacter: x.recipient_character,
          place: x.place,
        })),
      );
      const rows = (gp.data ?? []) as Row[];
      const url = await signUrls(rows.map((r) => r.image_path).filter(Boolean), GIFT_BUCKET);
      setPosts(
        rows.map((r) => ({
          id: r.id,
          memberId: r.member_id,
          note: r.note,
          imagePath: r.image_path,
          imageUrl: url(r.image_path ?? null),
          createdAt: r.created_at,
        })),
      );
    },
    [signUrls],
  );

  const toGift = (r: Row, url: (p: string | null) => string | null): Gift => ({
    id: r.id,
    title: r.title,
    description: r.description ?? '',
    price: r.estimated_price == null ? null : Number(r.estimated_price),
    imagePath: r.image_path ?? null,
    imageUrl: url(r.image_path ?? null),
  });

  /** Reloads everything this person is allowed to see. */
  const refresh = useCallback(async (): Promise<void> => {
    if (refreshing.current) return;
    refreshing.current = true;
    try {
      const meRes = await supabase.rpc('get_me');
      if (meRes.error) throw meRes.error;
      const m: Row | undefined = (meRes.data as Row[] | null)?.[0];
      if (!m) {
        setMe(null);
        setStatus('noprofile');
        return;
      }
      const [team, ev, wl, rec] = await Promise.all([
        supabase.from('members').select('id, display_name, character, photo_path, ready').order('created_at'),
        supabase.from('events').select('draw_complete, auto_draw, leaderboard_visible').maybeSingle(),
        supabase.from('wishlists').select('*').order('slot'),
        supabase.rpc('get_my_recipient'),
      ]);
      for (const r of [team, ev, wl, rec]) if (r.error) throw r.error;

      const wlRows = (wl.data ?? []) as Row[];
      const url = await signUrls(wlRows.map((r) => r.image_path).filter(Boolean));
      const recRow: Row | undefined = (rec.data as Row[] | null)?.[0];
      const teamRows = (team.data ?? []) as Row[];
      const photo = await signUrls(teamRows.map((x) => x.photo_path).filter(Boolean), PROFILE_BUCKET);
      const photoOfId = (id: string) => photo(teamRows.find((x) => x.id === id)?.photo_path ?? null);

      setMe({ id: m.member_id, name: m.display_name, character: m.character, photoUrl: photoOfId(m.member_id), role: m.role, ready: m.ready });
      setMembers(
        teamRows.map((x) => ({
          id: x.id,
          name: x.display_name,
          character: x.character,
          photoUrl: photo(x.photo_path ?? null),
          photoPath: x.photo_path ?? null,
          ready: x.ready,
        })),
      );
      setDrawn(!!ev.data?.draw_complete);
      setAutoDrawState(ev.data?.auto_draw ?? true);
      setLeaderboardVisible(!!ev.data?.leaderboard_visible);
      setGifts(wlRows.filter((r) => r.member_id === m.member_id).map((r) => toGift(r, url)));
      setRecipient(
        recRow
          ? {
              id: recRow.member_id,
              name: recRow.display_name,
              character: recRow.character,
              photoUrl: photoOfId(recRow.member_id),
              gifts: wlRows.filter((r) => r.member_id === recRow.member_id).map((r) => toGift(r, url)),
            }
          : null,
      );
      await loadExtras(!!ev.data?.draw_complete);
      if (m.role === 'admin') {
        const a = await supabase.rpc('admin_overview');
        if (a.error) throw a.error;
        setAdmin(
          ((a.data ?? []) as Row[]).map((x) => ({
            id: x.member_id,
            name: x.display_name,
            character: x.character,
            role: x.role,
            account: x.account,
            giftCount: x.wishlist_count,
            ready: x.ready,
            inviteExpiresAt: x.invite_expires_at,
          })),
        );
        if (ev.data?.draw_complete) {
          const d = await supabase.rpc('admin_dashboard');
          setDash(
            d.error
              ? {}
              : Object.fromEntries(
                  ((d.data ?? []) as Row[]).map((x) => [
                    x.member_id,
                    { assigned: x.assigned, completed: x.completed, changes: x.changes, waitingChanges: x.waiting_changes, santaGiven: x.santa_given, santaCompleted: x.santa_completed },
                  ]),
                ),
          );
          const sc = await supabase.rpc('admin_scores');
          if (sc.error) throw sc.error;
          setScores(Object.fromEntries(((sc.data ?? []) as Row[]).map((x) => [x.member_id, { completed: x.completed, passed: x.passed }])));
        } else {
          setScores({});
          setDash({});
        }
      } else {
        setAdmin([]);
        setDash({});
        setScores({});
      }
      setStatus('in');
    } catch (e) {
      const text = friendly(e);
      if (text.startsWith('Your session expired')) {
        await supabase.auth.signOut().catch(() => {});
        setNotice(text);
        setStatus('out');
      } else setNotice(text);
    } finally {
      refreshing.current = false;
    }
  }, [signUrls, loadExtras]);

  const clear = useCallback(() => {
    setMe(null);
    setMembers([]);
    setGifts([]);
    setRecipient(null);
    setAdmin([]);
    setDrawn(false);
    setMissions([]);
    setRevealAt(null);
    setRevealOpen(false);
    setReveal([]);
    setPosts([]);
    setLeaderboard([]);
    setScores({});
    setDash({});
    setTeamProgress(null);
    urlCache.current.clear();
  }, []);

  // Session lifecycle: restore on load, follow sign-in / sign-out / reset-link events.
  useEffect(() => {
    if (!isConfigured) {
      setStatus('out');
      return;
    }
    let alive = true;
    const onSession = (s: Session | null) => {
      if (!alive) return;
      if (s) refresh();
      else {
        clear();
        setStatus('out');
      }
    };
    supabase.auth.getSession().then(({ data }) => onSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') router.replace('/reset');
      else if (event === 'SIGNED_OUT') onSession(null);
      else if (event === 'SIGNED_IN') setTimeout(() => onSession(s), 0); // never await supabase calls inside this callback
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [refresh, clear]);

  // Keep the team's readiness fresh: poll while signed in, and refresh when the app/tab returns.
  useEffect(() => {
    if (status !== 'in') return;
    const t = setInterval(() => {
      if (Platform.OS !== 'web' || typeof document === 'undefined' || !document.hidden) refresh();
    }, 10000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [status, refresh]);

  const uploadImage = async (memberId: string, uri: string, bucket: string = WISHLIST_BUCKET): Promise<string> => {
    const blob = await (await fetch(uri)).blob();
    const ext = TYPES[blob.type];
    if (!ext) throw new Error('Please choose a JPG, PNG or WebP picture.');
    if (blob.size > MAX_BYTES) throw new Error('That picture is over 5 MB. Try a smaller one.');
    const path = `${memberId}/${randomId()}.${ext}`;
    const { error } = await supabase.storage.from(bucket).upload(path, await blob.arrayBuffer(), { contentType: blob.type });
    if (error) throw error;
    return path;
  };
  const removeImages = (paths: (string | null | undefined)[], bucket: string = WISHLIST_BUCKET) => {
    const p = paths.filter(Boolean) as string[];
    if (p.length) supabase.storage.from(bucket).remove(p).catch(() => {});
  };

  const actions = useMemo(() => {
    const act = async <T extends object = object>(fn: () => Promise<T | void>): Promise<Result<T>> => {
      try {
        const out = await fn();
        return { ok: true, ...(out ?? {}) } as Result<T>;
      } catch (e) {
        return fail(e);
      }
    };
    const rpc = async (name: string, args?: Row) => {
      const r = await supabase.rpc(name, args);
      if (r.error) throw r.error;
      return r.data;
    };
    const after = async () => {
      await refresh();
    };
    return {
      async signIn(email: string, password: string): Promise<Result> {
        if (!email.trim() || !password) return { ok: false, error: 'Please type your email and password.' };
        return act(async () => {
          const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
          if (error) throw error;
        });
      },
      async signUp(token: string, email: string, password: string): Promise<Result<{ needsConfirm: boolean }>> {
        return act(async () => {
          const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { invite_token: token } } });
          if (error) throw error;
          return { needsConfirm: !data.session };
        });
      },
      async peekInvite(token: string): Promise<{ name: string; character: number } | null> {
        const { data, error } = await supabase.rpc('peek_invite', { p_token: token });
        const row: Row | undefined = (data as Row[] | null)?.[0];
        return error || !row ? null : { name: row.display_name, character: row.character };
      },
      async sendReset(email: string): Promise<Result> {
        return act(async () => {
          const redirectTo = Platform.OS === 'web' && typeof window !== 'undefined' ? `${window.location.origin}/reset` : undefined;
          const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
          if (error) throw error;
        });
      },
      async updatePassword(password: string): Promise<Result> {
        return act(async () => {
          const { error } = await supabase.auth.updateUser({ password });
          if (error) throw error;
        });
      },
      async signOut() {
        await supabase.auth.signOut().catch(() => {});
        clear();
        setStatus('out');
      },
      refresh,
      dismissNotice: () => setNotice(null),

      async setCharacter(character: number) {
        setMe((m) => (m ? { ...m, character } : m));
        await rpc('set_my_character', { p_character: character }).catch(() => {});
        await after();
      },

      async addGift(g: GiftInput, memberId: string): Promise<Result> {
        let path: string | null = null;
        const r = await act(async () => {
          if (g.newImageUri) path = await uploadImage(memberId, g.newImageUri);
          const { error } = await supabase.from('wishlists').insert({
            member_id: memberId,
            title: g.title,
            description: g.description || null,
            estimated_price: g.price,
            image_path: path,
          });
          if (error) throw error;
        });
        if (!r.ok) removeImages([path]);
        await after();
        return r;
      },
      async updateGift(id: string, g: GiftInput, memberId: string, oldPath: string | null): Promise<Result> {
        let path: string | null = g.keepPath;
        const r = await act(async () => {
          if (g.newImageUri) path = await uploadImage(memberId, g.newImageUri);
          const { error } = await supabase
            .from('wishlists')
            .update({ title: g.title, description: g.description || null, estimated_price: g.price, image_path: path })
            .eq('id', id);
          if (error) throw error;
        });
        if (r.ok && oldPath && oldPath !== path) removeImages([oldPath]);
        if (!r.ok && g.newImageUri) removeImages([path === g.keepPath ? null : path]);
        await after();
        return r;
      },
      async deleteGift(gift: Gift): Promise<Result> {
        const r = await act(async () => {
          const { error } = await supabase.from('wishlists').delete().eq('id', gift.id);
          if (error) throw error;
        });
        if (r.ok) removeImages([gift.imagePath]);
        await after();
        return r;
      },
      async markReady(): Promise<Result<{ drawn: boolean }>> {
        const r = await act(async () => ({ drawn: (await rpc('mark_ready')) === true }));
        await after();
        return r;
      },

      // ---- secret missions ----
      /** Santa gives his person a task. At most 3 in total. */
      async giveMission(text: string): Promise<Result> {
        if (!text.trim()) return { ok: false, error: 'Type the task first.' };
        if (text.trim().length > 500) return { ok: false, error: 'Keep it under 500 characters.' };
        const r = await act(() => rpc('give_mission', { p_body: text.trim() }));
        await after();
        return r;
      },
      /** Santa marks a task completed once his person has done it. */
      async completeMission(id: string): Promise<Result> {
        const r = await act(() => rpc('complete_mission', { p_id: id }));
        await after();
        return r;
      },
      /** Admin only: set (uri) or remove (null) a teammate's profile photo. */
      async setMemberPhoto(memberId: string, uri: string | null, oldPath: string | null): Promise<Result> {
        const path = uri ? await uploadImage(memberId, uri, PROFILE_BUCKET).catch((e) => e as Error) : '';
        if (path instanceof Error) return fail(path);
        const r = await act(async () => {
          const old = await rpc('admin_set_member_photo', { p_member: memberId, p_path: path });
          removeImages([typeof old === 'string' ? old : oldPath], PROFILE_BUCKET);
        });
        if (!r.ok && path) removeImages([path], PROFILE_BUCKET);
        await after();
        return r;
      },
      /** The receiver asks for a task to be changed. */
      async requestChange(id: string): Promise<Result> {
        const r = await act(() => rpc('request_mission_change', { p_id: id }));
        await after();
        return r;
      },
      /** Santa replaces a task the receiver asked to change. Costs Santa 1 point. */
      async changeMission(id: string, text: string): Promise<Result> {
        if (!text.trim()) return { ok: false, error: 'Type the task first.' };
        if (text.trim().length > 500) return { ok: false, error: 'Keep it under 500 characters.' };
        const r = await act(() => rpc('change_mission', { p_id: id, p_body: text.trim() }));
        await after();
        return r;
      },
      async cancelMission(id: string): Promise<Result> {
        const r = await act(() => rpc('cancel_mission', { p_id: id }));
        await after();
        return r;
      },

      // ---- gift sharing (after the big reveal) ----
      async postGift(memberId: string, note: string, newImageUri: string | null): Promise<Result> {
        if (!note.trim() && !newImageUri) return { ok: false, error: 'Add a note or a photo first.' };
        let path: string | null = null;
        const r = await act(async () => {
          if (newImageUri) path = await uploadImage(memberId, newImageUri, GIFT_BUCKET);
          await rpc('post_gift', { p_note: note.trim(), p_image_path: path });
        });
        if (!r.ok) removeImages([path], GIFT_BUCKET);
        await after();
        return r;
      },
      async deletePost(id: string): Promise<Result> {
        const r = await act(async () => {
          const path = await rpc('delete_gift_post', { p_id: id });
          removeImages([typeof path === 'string' ? path : null], GIFT_BUCKET);
        });
        await after();
        return r;
      },

      // ---- admin ----
      /** Opens the big reveal for everyone at the given time. Once open it can't be closed. */
      async setRevealAt(at: Date): Promise<Result> {
        const r = await act(() => rpc('admin_set_reveal_at', { p_at: at.toISOString() }));
        await after();
        return r;
      },
      async addMember(name: string): Promise<Result> {
        if (!name.trim()) return { ok: false, error: 'Type a name first.' };
        const r = await act(() => rpc('admin_add_member', { p_name: name.trim() }));
        await after();
        return r;
      },
      async renameMember(id: string, name: string): Promise<Result> {
        if (!name.trim()) return { ok: false, error: 'Type a name first.' };
        const r = await act(() => rpc('admin_rename_member', { p_member: id, p_name: name.trim() }));
        await after();
        return r;
      },
      async removeMember(id: string): Promise<Result> {
        const r = await act(() => rpc('admin_remove_member', { p_member: id }));
        await after();
        return r;
      },
      /** Returns a join link containing a fresh one-time token. */
      async createInvite(id: string): Promise<Result<{ url: string }>> {
        const r = await act(async () => ({ url: inviteUrl(await rpc('admin_create_invite', { p_member: id })) }));
        await after();
        return r;
      },
      async resetAccount(id: string): Promise<Result<{ url: string }>> {
        const r = await act(async () => ({ url: inviteUrl(await rpc('admin_reset_account', { p_member: id })) }));
        await after();
        return r;
      },
      async unlockMember(id: string): Promise<Result> {
        const r = await act(() => rpc('admin_unlock_member', { p_member: id }));
        await after();
        return r;
      },
      /** Admin only: show or hide the leaderboard for everyone. */
      async setLeaderboardVisible(visible: boolean): Promise<Result> {
        const r = await act(() => rpc('admin_set_leaderboard_visible', { p_visible: visible }));
        await after();
        return r;
      },
      /** Admin only: make a joined person an admin, or take it away. */
      async setAdminRole(memberId: string, makeAdmin: boolean): Promise<Result> {
        const r = await act(() => rpc('admin_set_role', { p_member: memberId, p_admin: makeAdmin }));
        await after();
        return r;
      },
      /** Admin only, on demand: who is Santa to whom. */
      async peekPairs(): Promise<Result<{ pairs: PeekPair[] }>> {
        return act(async () => ({
          pairs: ((await rpc('admin_peek_pairs')) as Row[]).map((x) => ({
            giver: x.giver_name,
            giverCharacter: x.giver_character,
            recipient: x.recipient_name,
            recipientCharacter: x.recipient_character,
          })),
        }));
      },
      /** Admin only, on demand: every task with its text. */
      async peekTasks(): Promise<Result<{ tasks: PeekTask[] }>> {
        return act(async () => ({
          tasks: ((await rpc('admin_peek_tasks')) as Row[]).map((x) => ({
            giver: x.giver_name,
            recipient: x.recipient_name,
            body: x.body,
            status: x.status,
            createdAt: x.created_at,
            updatedAt: x.updated_at,
          })),
        }));
      },
      async setAutoDraw(enabled: boolean): Promise<Result> {
        const r = await act(() => rpc('admin_set_auto_draw', { p_enabled: enabled }));
        await after();
        return r;
      },
      async runDraw(): Promise<Result> {
        const r = await act(() => rpc('admin_run_draw'));
        await after();
        return r;
      },
      /** Admin only: shuffle and return who would be Santa to whom. Nothing is final until runDraw. */
      async previewDraw(): Promise<Result<{ pairs: DraftPair[] }>> {
        return act(async () => {
          const rows = (await rpc('admin_shuffle_draw')) as Row[];
          return {
            pairs: rows.map((x) => ({ giver: x.giver_name, giverCharacter: x.giver_character, recipient: x.recipient_name, recipientCharacter: x.recipient_character })),
          };
        });
      },
      /** Admin only: undo the draw so the Santas can be reassigned. Logins and wishlists stay. */
      async restartDraw(): Promise<Result> {
        const r = await act(() => rpc('admin_restart_draw'));
        await after();
        return r;
      },
      async discardDraft(): Promise<void> {
        await rpc('admin_discard_draft').catch(() => {});
      },
      async resetEvent(confirm: string): Promise<Result> {
        // Read the photo files before the reset so they can be deleted afterwards (the admin's own stays).
        const { data: pr } = await supabase.from('members').select('id, photo_path').not('photo_path', 'is', null);
        const { data: mine } = await supabase.rpc('get_me');
        const myId = (mine as Row[] | null)?.[0]?.member_id;
        const photos = ((pr ?? []) as Row[]).filter((x) => x.id !== myId).map((x) => x.photo_path as string);
        const r = await act(() => rpc('admin_reset_event', { p_confirm: confirm }));
        if (r.ok) removeImages(photos, PROFILE_BUCKET);
        await after();
        return r;
      },
    };
  }, [refresh, clear]);

  const readyCount = members.filter((m) => m.ready).length;
  const allReady = members.length >= 3 && readyCount === members.length;
  return {
    status, me, members, gifts, recipient, drawn, autoDraw, leaderboardVisible, dash, teamProgress, admin, notice, readyCount, allReady,
    missions, revealAt, revealOpen, reveal, posts, leaderboard, scores,
    ...actions,
  };
}

function inviteUrl(token: unknown): string {
  const origin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://YOUR-APP.vercel.app';
  return `${origin}/join#${String(token)}`;
}

type Store = ReturnType<typeof useStoreImpl>;
const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const value = useStoreImpl();
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}

export const inr = (n: number | null) => (n == null ? '' : `₹${n.toLocaleString('en-IN')}`);
