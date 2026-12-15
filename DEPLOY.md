# RB360 Secret Santa: setup and deployment

Stack: Expo (React Native for web + phones) · Supabase (Auth, Postgres, Storage) · Vercel (hosting).

## 1. Supabase project

1. Create a project at <https://supabase.com/dashboard> (pick the region nearest your team). Save the database password somewhere safe.
2. **Authentication → Sign In / Providers → Email**: turn **Confirm email OFF** so invited teammates can log in right away. Leave **Allow new users to sign up** ON. Sign-ups are still invite-only: a database trigger rejects any account without a valid one-time invite.
3. **Authentication → URL Configuration**:
   - **Site URL**: your Vercel address, e.g. `https://rb360-secret-santa.vercel.app`
   - **Redirect URLs**: add `https://YOUR-APP.vercel.app/reset` (and `http://localhost:8081/reset` for local testing).
4. **SQL Editor → New query**: paste all of [`supabase/migrations/0001_secret_santa.sql`](supabase/migrations/0001_secret_santa.sql) and click **Run**. Run it **once**. It creates the tables, security rules, the draw engine, the private image bucket and the 12 team members.
5. **Project Settings → API Keys**: copy the **Project URL** and the **anon / publishable** key. Never use or share the `service_role` / secret key; this app does not need it.

## 2. Environment variables

| Name | Value |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | Project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key |

Locally: copy `.env.example` to `.env` and fill it in (`.env` is git-ignored).
On Vercel: **Project → Settings → Environment Variables**, add both for Production, Preview and Development, then **redeploy** (they are baked in at build time).

## 3. Deploy on Vercel

1. <https://vercel.com/new> → import the GitHub repo. `vercel.json` already sets the build (`npx expo export --platform web`), output (`dist`) and the single-page-app rewrite. Add the two environment variables, then **Deploy**.
2. Every push to `main` redeploys automatically.

## 4. Make Deva the admin

1. In the SQL Editor run [`supabase/create-admin-invite.sql`](supabase/create-admin-invite.sql). It returns a one-time token (valid 7 days).
2. Open `https://YOUR-APP.vercel.app/join#THE_TOKEN`, add Deva's email and a password.
3. Deva now sees the **Admin** tab: invite teammates one by one (**Invite 🔗** copies a private link), add or remove people, and watch progress.

If the link expires before use, run the SQL again for a new one. If it returns no row, Deva has already joined.

## 5. Running the event

1. Deva invites everyone and sends each person their own link.
2. Everyone adds 3 gifts and taps **I'm Ready**.
3. When the last person is ready, the draw runs inside the database (or Deva taps **Run the draw now**, or turns auto-draw off to hold it).
4. Each person opens their gift box and sees only their own person's wishlist. Nobody, including Deva, can list who got whom.

## Security model (short version)

- Every rule is enforced by Postgres, not by the app: 3 wishlist slots, lock-after-ready, one draw, no self-assignment, one giver per recipient.
- `assignments` and `member_invites` have no API access at all. Assignments are reachable only through `get_my_recipient()`, which returns the caller's own person.
- Wishlists are readable only by their owner and by the owner's giver, and only after the draw.
- Photos live in a **private** bucket under `member_id/…`. The app shows them through short-lived signed URLs; image type and 5 MB size are enforced by the bucket.
- Admin rights come from `profiles.role` in the database; every admin function re-checks it server side.

## Tests

```
npm run typecheck     # TypeScript
npm run test:db       # security + draw tests against a real in-memory Postgres (PGlite)
```
