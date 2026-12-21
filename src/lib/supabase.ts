import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

// Both values are public by design: the database rules (RLS) protect the data.
// The service-role key must NEVER appear in this app.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const isConfigured = /^https?:\/\//.test(url) && anonKey.length > 20;

export const supabase = createClient(isConfigured ? url : 'http://localhost:54321', isConfigured ? anonKey : 'not-configured-placeholder-key', {
  auth: {
    storage: Platform.OS === 'web' ? undefined : AsyncStorage,
    persistSession: true,
    autoRefreshToken: true,
    // Web only: lets the password-reset email link sign the user in to the reset page.
    detectSessionInUrl: Platform.OS === 'web',
  },
});

export const WISHLIST_BUCKET = 'wishlist-images';
export const GIFT_BUCKET = 'gift-photos';
export const PROFILE_BUCKET = 'profile-photos';

const MESSAGES: Record<string, string> = {
  WISHLIST_LOCKED: 'Your wishlist is locked.',
  WISHLIST_FULL: 'Only 3 gifts allowed.',
  NEED_THREE_ITEMS: 'Add exactly 3 gifts first.',
  DRAW_ALREADY_DONE: 'The draw is already done, so this is locked.',
  NOT_EVERYONE_READY: 'Everyone must be ready first.',
  DRAW_NOT_DONE: 'The event has not started yet.',
  DRAFT_STALE: 'The team changed since you shuffled. Shuffle again.',
  NOT_ENOUGH_MEMBERS: 'At least 3 people are needed for a draw.',
  NOT_ADMIN: 'Only the event admin can do that.',
  MEMBER_NOT_FOUND: "That person isn't on the team any more.",
  CANNOT_REMOVE_SELF: "You can't remove yourself.",
  CANNOT_RESET_SELF: "You can't reset your own login.",
  CONFIRMATION_REQUIRED: 'Type RESET to confirm.',
  ALREADY_JOINED: 'That person has already joined.',
  NOT_JOINED: "That person hasn't joined yet.",
  RESET_BLOCKED_AFTER_DRAW: 'Login resets are blocked after the draw, to keep everyone\'s person private.',
  TOO_MANY_MEMBERS: 'The team is full.',
  NO_PROFILE: "Your login isn't linked to a team member yet. Ask Deva for a fresh invite link.",
  INVITE_INVALID: 'This invite link has expired or was already used. Ask Deva for a new one.',
  NO_ASSIGNMENT: 'Missions start after the draw.',
  MISSION_LIMIT: "You have already given all 3 tasks. Take one back to give a different one.",
  MISSION_TEXT: 'Write a task of 1 to 140 characters.',
  MISSION_NOT_FOUND: "That task isn't there any more.",
  MISSION_BAD_STATE: 'That task has already moved on. Pull to refresh.',
  MISSIONS_CLOSED: 'The big reveal has started, so missions are closed.',
  EVENT_NOT_STARTED: "The event hasn't started yet.",
  REVEAL_LOCKED: "The big reveal isn't open yet.",
  REVEAL_ALREADY_OPEN: 'The big reveal is already open and cannot be closed.',
  POST_LIMIT: 'You can share up to 5 posts.',
  POST_NOT_FOUND: "That post isn't yours or is already gone.",
  wishlists_unique_title: 'You already have a gift with that name.',
  members_unique_name: 'Someone with that name is already on the team.',
};

/** Turns any Supabase / network error into a short, friendly sentence. */
export function friendly(err: unknown): string {
  const msg = String((err as { message?: string })?.message ?? err ?? '');
  for (const [code, text] of Object.entries(MESSAGES)) if (msg.includes(code)) return text;
  if (/^(Please choose a JPG|That picture is over 5 MB)/.test(msg)) return msg;
  if (/Invalid login credentials/i.test(msg)) return "Hmm, that email and password don't match. Try again!";
  if (/Database error saving new user/i.test(msg)) return MESSAGES.INVITE_INVALID;
  if (/already registered|already been registered/i.test(msg)) return 'That email already has an account. Try logging in instead.';
  if (/password should be at least|weak/i.test(msg)) return 'Please choose a longer password (8+ characters).';
  if (/rate limit|too many/i.test(msg)) return 'Too many tries. Please wait a minute and try again.';
  if (/JWT expired|jwt|refresh token|not authenticated/i.test(msg)) return 'Your session expired. Please log in again.';
  if (/failed to fetch|network|load failed|timeout/i.test(msg)) return "Can't reach the server. Check your internet and try again.";
  if (/permission denied|row-level security/i.test(msg)) return "You're not allowed to do that.";
  return 'Something went wrong. Please try again.';
}
