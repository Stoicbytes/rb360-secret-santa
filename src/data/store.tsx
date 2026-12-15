/**
 * PREVIEW DATA LAYER (UI-only phase).
 *
 * Everything the screens need goes through `useStore()`. Today it is backed by
 * sample data kept in this browser. When the backend phase starts, this single
 * file is swapped for Supabase calls (RPCs like mark_ready / get_my_recipient);
 * no screen needs to change. The draw and the privacy rules below are the
 * preview's stand-ins: in production they live in Postgres, never in the browser.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

export type Gift = { id: string; title: string; description: string; price: number | null; image: string | null };
export type Account = 'joined' | 'invited' | 'not_invited';
export type Member = {
  id: string;
  name: string;
  character: number;
  role: 'participant' | 'admin';
  account: Account;
  ready: boolean;
  gifts: Gift[];
};
type State = {
  members: Member[];
  meId: string | null;
  drawn: boolean;
  autoDraw: boolean;
  assign: Record<string, string>;
};
export type Result = { ok: true; drawn?: boolean } | { ok: false; error: string };

const NAMES = ['Abinaya', 'Tharun', 'Lavanya', 'Raj Sri', 'Sarath', 'Kiruthika', 'Saira', 'Deva', 'Mythili', 'Divya', 'Purna', 'Likitha'];

const POOL: [string, string, number][] = [
  ['Cozy fuzzy socks', 'Thick winter pair, any bright colour', 499],
  ['Scented candle set', 'Vanilla or cinnamon please', 799],
  ['Insulated steel bottle', '750ml, keeps drinks hot all day', 1100],
  ['Desk plant', 'Low-maintenance succulent with a cute pot', 450],
  ['Mini bluetooth speaker', 'Pocket-sized, loud for its size', 1999],
  ['Hot chocolate gift box', 'With marshmallows!', 650],
  ['Notebook and gel pens', 'Dotted pages, pastel pens', 550],
  ['Phone stand', 'Foldable, works for video calls', 350],
  ['Board game', 'Something for 4+ players', 1500],
  ['Scarf', 'Soft wool, red or green', 899],
  ['Photo frame', 'Wooden, holds a 6x4 print', 599],
  ['Tote bag', 'Canvas with a funny print', 400],
  ['Chocolate hamper', 'Dark chocolate if possible', 1200],
  ['Fairy lights', 'Warm white, battery powered', 480],
  ['Coffee mug', 'Big one, with a quote', 380],
  ['Jigsaw puzzle', '500 pieces, festive scene', 700],
  ['Wireless earbuds case', 'Silicone, cartoon style', 420],
  ['Cookie baking kit', 'Cutters and sprinkles included', 950],
  ['Mini humidifier', 'USB powered for the desk', 1300],
  ['Pyjama set', 'Medium, anything cosy', 1400],
];

const gid = () => Math.random().toString(36).slice(2, 10);

function sampleGifts(seed: number): Gift[] {
  return [0, 1, 2].map((k) => {
    const [title, description, price] = POOL[(seed * 3 + k) % POOL.length];
    return { id: gid(), title, description, price, image: null };
  });
}

function seed(): State {
  const members: Member[] = NAMES.map((name, i) => {
    const prefilled = [0, 1, 2, 4, 6].includes(i); // a few teammates are already ready
    return {
      id: `m${i + 1}`,
      name,
      character: i,
      role: name === 'Deva' ? 'admin' : 'participant',
      account: 'joined',
      ready: prefilled,
      gifts: prefilled ? sampleGifts(i) : [],
    };
  });
  return { members, meId: null, drawn: false, autoDraw: true, assign: {} };
}

/** Shuffle until nobody is their own Secret Santa (a true derangement). */
function derange(ids: string[]): Record<string, string> {
  for (;;) {
    const r = [...ids];
    for (let i = r.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [r[i], r[j]] = [r[j], r[i]];
    }
    if (ids.every((id, i) => id !== r[i])) return Object.fromEntries(ids.map((id, i) => [id, r[i]]));
  }
}

function maybeDraw(s: State): State {
  const everyoneReady = s.members.length >= 3 && s.members.every((m) => m.ready && m.gifts.length === 3);
  if (s.drawn || !s.autoDraw || !everyoneReady) return s;
  return { ...s, drawn: true, assign: derange(s.members.map((m) => m.id)) };
}

const KEY = 'rb360-preview-v2';

function useStoreImpl() {
  const [state, setState] = useState<State>(seed);
  const [hydrated, setHydrated] = useState(false);
  const live = useRef(state);
  live.current = state;

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) setState(JSON.parse(raw));
      })
      .catch(() => {})
      .finally(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    // Picked photos are temporary blob URLs in the preview, so don't keep them across reloads.
    const json = JSON.stringify(state, (k, v) => (k === 'image' && typeof v === 'string' && v.startsWith('blob:') ? null : v));
    AsyncStorage.setItem(KEY, json).catch(() => {});
  }, [state, hydrated]);

  const me = state.members.find((m) => m.id === state.meId) ?? null;
  const recipient = me && state.drawn ? state.members.find((m) => m.id === state.assign[me.id]) ?? null : null;
  const readyCount = state.members.filter((m) => m.ready).length;
  const allReady = state.members.length >= 3 && readyCount === state.members.length;

  const edit = useCallback((fn: (s: State) => State) => setState((s) => fn(s)), []);
  const patchMe = (s: State, fn: (m: Member) => Member): State => ({
    ...s,
    members: s.members.map((m) => (m.id === s.meId ? fn(m) : m)),
  });

  const actions = useMemo(
    () => ({
      signIn(memberId: string) {
        edit((s) => ({ ...s, meId: memberId }));
      },
      /** Preview login: matches a first name or email like "tharun@…". Real auth comes with the backend. */
      signInWithCredentials(email: string, password: string): Result {
        const key = email.trim().toLowerCase().split('@')[0].replace(/[^a-z]/g, '');
        const m = live.current.members.find((x) => x.name.toLowerCase().replace(/[^a-z]/g, '') === key);
        if (!email.trim() || !password) return { ok: false, error: 'Please type your email and password.' };
        if (!m || password.length < 4) return { ok: false, error: "Hmm, that email and password don't match. Try again!" };
        edit((s) => ({ ...s, meId: m.id }));
        return { ok: true };
      },
      signOut() {
        edit((s) => ({ ...s, meId: null }));
      },
      addGift(g: Omit<Gift, 'id'>): Result {
        const s = live.current;
        const mine = s.members.find((m) => m.id === s.meId);
        if (!mine) return { ok: false, error: 'Please sign in again.' };
        if (mine.ready || s.drawn) return { ok: false, error: 'Your wishlist is locked.' };
        if (mine.gifts.length >= 3) return { ok: false, error: 'Only 3 gifts allowed.' };
        if (mine.gifts.some((x) => x.title.trim().toLowerCase() === g.title.trim().toLowerCase()))
          return { ok: false, error: 'You already have a gift with that name.' };
        edit((st) => patchMe(st, (m) => ({ ...m, gifts: [...m.gifts, { ...g, id: gid() }] })));
        return { ok: true };
      },
      updateGift(id: string, g: Omit<Gift, 'id'>): Result {
        const s = live.current;
        const mine = s.members.find((m) => m.id === s.meId);
        if (!mine || mine.ready || s.drawn) return { ok: false, error: 'Your wishlist is locked.' };
        if (mine.gifts.some((x) => x.id !== id && x.title.trim().toLowerCase() === g.title.trim().toLowerCase()))
          return { ok: false, error: 'You already have a gift with that name.' };
        edit((st) => patchMe(st, (m) => ({ ...m, gifts: m.gifts.map((x) => (x.id === id ? { ...g, id } : x)) })));
        return { ok: true };
      },
      deleteGift(id: string): Result {
        const s = live.current;
        const mine = s.members.find((m) => m.id === s.meId);
        if (!mine || mine.ready || s.drawn) return { ok: false, error: 'Your wishlist is locked.' };
        edit((st) => patchMe(st, (m) => ({ ...m, gifts: m.gifts.filter((x) => x.id !== id) })));
        return { ok: true };
      },
      markReady(): Result {
        const s = live.current;
        const mine = s.members.find((m) => m.id === s.meId);
        if (!mine) return { ok: false, error: 'Please sign in again.' };
        if (s.drawn) return { ok: false, error: 'The draw is already done.' };
        if (mine.gifts.length !== 3) return { ok: false, error: 'Add exactly 3 gifts first.' };
        const next = maybeDraw(patchMe(s, (m) => ({ ...m, ready: true })));
        edit(() => next);
        return { ok: true, drawn: next.drawn && !s.drawn };
      },
      setCharacter(character: number) {
        edit((s) => patchMe(s, (m) => ({ ...m, character })));
      },
      // ---- admin ----
      addMember(name: string): Result {
        const n = name.trim();
        const s = live.current;
        if (!n) return { ok: false, error: 'Type a name first.' };
        if (s.drawn) return { ok: false, error: 'The draw is done, so the team is locked.' };
        if (s.members.some((m) => m.name.toLowerCase() === n.toLowerCase())) return { ok: false, error: 'Someone with that name is already on the team.' };
        edit((st) => ({
          ...st,
          members: [...st.members, { id: `m${gid()}`, name: n, character: st.members.length % 12, role: 'participant', account: 'not_invited', ready: false, gifts: [] }],
        }));
        return { ok: true };
      },
      renameMember(id: string, name: string): Result {
        const n = name.trim();
        if (!n) return { ok: false, error: 'Type a name first.' };
        edit((st) => ({ ...st, members: st.members.map((m) => (m.id === id ? { ...m, name: n } : m)) }));
        return { ok: true };
      },
      removeMember(id: string): Result {
        const s = live.current;
        if (s.drawn) return { ok: false, error: 'The draw is done, so the team is locked.' };
        if (id === s.meId) return { ok: false, error: "You can't remove yourself." };
        edit((st) => ({ ...st, members: st.members.filter((m) => m.id !== id) }));
        return { ok: true };
      },
      /** Preview invite link. The real one carries a one-time token. */
      inviteLink(id: string): string {
        edit((st) => ({ ...st, members: st.members.map((m) => (m.id === id && m.account === 'not_invited' ? { ...m, account: 'invited' } : m)) }));
        const name = live.current.members.find((m) => m.id === id)?.name ?? '';
        const origin = typeof window !== 'undefined' && window.location ? window.location.origin : 'https://your-app';
        return `${origin}/join?name=${encodeURIComponent(name)}&id=${id}`;
      },
      unlockMember(id: string) {
        edit((st) => (st.drawn ? st : { ...st, members: st.members.map((m) => (m.id === id ? { ...m, ready: false } : m)) }));
      },
      setAutoDraw(autoDraw: boolean) {
        edit((s) => (s.drawn ? s : maybeDraw({ ...s, autoDraw })));
      },
      runDraw(): Result {
        const s = live.current;
        if (s.drawn) return { ok: false, error: 'The draw is already done.' };
        if (!(s.members.length >= 3 && s.members.every((m) => m.ready))) return { ok: false, error: 'Everyone must be ready first.' };
        edit((st) => ({ ...st, drawn: true, assign: derange(st.members.map((m) => m.id)) }));
        return { ok: true };
      },
      resetEvent(confirm: string): Result {
        if (confirm !== 'RESET') return { ok: false, error: 'Type RESET to confirm.' };
        edit((s) => ({ ...s, drawn: false, assign: {}, autoDraw: false, members: s.members.map((m) => ({ ...m, ready: false })) }));
        return { ok: true };
      },
      // ---- preview helpers (removed with the backend) ----
      previewFillOthers(readyToo: boolean) {
        edit((s) => {
          const members = s.members.map((m, i) => {
            if (m.id === s.meId) return m;
            const gifts = m.gifts.length === 3 ? m.gifts : sampleGifts(i + 3);
            return { ...m, gifts, ready: readyToo ? true : m.ready };
          });
          return maybeDraw({ ...s, members });
        });
      },
      previewReset() {
        setState(seed());
      },
    }),
    [edit],
  );

  return { ...state, hydrated, me, recipient, readyCount, allReady, ...actions };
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
