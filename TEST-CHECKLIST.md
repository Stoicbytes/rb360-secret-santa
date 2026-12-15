# RB360 Secret Santa: pre-launch test checklist

Live site: https://rb360-secret-santa.vercel.app

Do this **before** sending real invite links. The draw can only be undone with Admin → Reset, and a reset unlocks every wishlist.

## 0. Setup
- You need 3 test emails you can read, for example `you+t1@gmail.com`, `you+t2@gmail.com` and `you+t3@gmail.com`. Gmail delivers `+` aliases to your own inbox.
- Use a phone for part of this. Photo upload and modals have only been checked on desktop.
- Deva (admin) uses the admin invite link. It works once, so don't open it in a spare tab.

## 1. Admin sign-up (Deva)
- [ ] Open the admin join link. The page says "Welcome, Deva!".
- [ ] Mismatched passwords show a friendly error.
- [ ] Join with your real email. You land on Home and the **Admin** tab is visible.
- [ ] Opening the same link again shows an "invite invalid or used" message.
- [ ] Log out and log in again. Wrong password gives a friendly error.

## 2. Add test participants (Admin tab)
- [ ] Add 3 new participants, for example "Test One", "Test Two" and "Test Three".
- [ ] Create an invite link for each.
- [ ] Open each link in a private window and join with a test email.
- [ ] Joining with an email that is already in use gives a friendly error.
- [ ] The Admin list shows each person as invited, then joined.

> The real 12 are already in the list. A draw needs **everyone** ready, so for this test either remove the 11 unjoined real members, or use a separate throwaway Supabase project. Removing them is safe only before the real launch, and you would then re-add them.

## 3. Wishlist rules (as a test user)
- [ ] Adding an item with no name is rejected.
- [ ] You can't add a 4th item.
- [ ] Two items with the same name are rejected.
- [ ] Price, description and photo are optional. A negative price is rejected.
- [ ] Upload a JPG/PNG under 5 MB. It appears on the card.
- [ ] A file over 5 MB is rejected with a friendly message.
- [ ] A non-image file (PDF, txt) is rejected.
- [ ] Edit and delete an item.
- [ ] **Ready** is disabled or refused until you have 3 items.
- [ ] After Ready, the wishlist is locked. Edit, delete and photo actions fail with a message.
- [ ] Admin can unlock a person. They can then edit and mark Ready again.

## 4. Privacy (the most important part)
- [ ] User A can't see User B's wishlist before the draw.
- [ ] The Team page shows readiness only, not wishlist contents.
- [ ] The Admin tab never shows who has whom, before or after the draw.
- [ ] A photo link copied from User A's card doesn't open for User B before the draw. It's a private, signed link.
- [ ] After the draw, each user sees **only** their own recipient and that person's wishlist.

## 5. The draw
- [ ] The draw doesn't run while anyone is not ready.
- [ ] When the **last** person marks Ready, the draw fires automatically and that person is taken to the reveal.
- [ ] Every user opens the gift box and sees a recipient who isn't themselves.
- [ ] The recipients form a closed set: nobody is picked twice, and nobody is left out.
- [ ] Refreshing and logging out and in again shows the same recipient.
- [ ] Admin → **Run draw** is refused after a draw has happened.

## 6. Admin tools
- [ ] Rename a participant.
- [ ] **Reset login** gives a fresh link and the old login stops working. After the draw this is blocked, by design.
- [ ] Remove a participant. It's blocked after the draw, and you can't remove yourself.
- [ ] Turn auto-draw off. Then everyone ready does not trigger a draw until you press Run draw.
- [ ] **Reset event** needs you to type `RESET`. It clears the draw and unlocks everyone.

## 7. Password reset
- [ ] "Forgot your password?" sends an email. Check spam.
- [ ] The email link opens `/reset`, and the new password works.

## 8. Phone check
- [ ] Login, Home, Wishlist, Reveal and Admin all fit the screen.
- [ ] The photo picker opens, and the add-item and Ready dialogs aren't cut off.
- [ ] Known cosmetic issue: the toast can overlap the header on the wishlist page.

## 9. Go live
- [ ] Reset the event (type `RESET`) so nothing is left drawn.
- [ ] Remove the test participants. Re-add any real members you removed.
- [ ] Create real invite links and send each to the right person privately.
- [ ] Do not post links in a group chat. Anyone holding a link can claim that person's account.

## If something breaks
Note the screen, what you tapped, and the exact message. Then tell Claude.
