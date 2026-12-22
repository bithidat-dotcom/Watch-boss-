# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Verified Identity**: Only signed-in users with `request.auth.token.email_verified == true` may read or mutate gameplay documents.
2. **PII Isolation**: User email addresses reside strictly inside `/users/{uid}/private/account` and are readable/writable only by `uid == request.auth.uid`. Public `/profiles/{uid}` never stores emails or private PII.
3. **One-Time Username Lock**: Once `profiles/{uid}.usernameLocked == true`, `username`, `usernameLower`, `usernameLocked`, `playerId`, `uid`, and `createdAt` become immutable forever.
4. **Atomic Room Creation & Secret Lock**: Creating `/rooms/{roomId}` requires atomically creating `/rooms/{roomId}/members/{hostUid}` in the same `writeBatch`, and if `hasPassword == true`, atomically creating `/rooms/{roomId}/secrets/lock`.
5. **Zero-Read Password Lock**: `/rooms/{roomId}/secrets/lock` enforces `allow read: if false;` so no client can ever download a room's `passwordHash`. Security rules verify `incoming().authProof == get(.../secrets/lock).data.passwordHash` on member join.
6. **Master Gate Membership**: Subcollection reads (`members`) require active membership on the parent room (`exists(.../members/$(request.auth.uid))`), and updates to a member loadout (`rosterId`, `character`, `weaponId`, `ready`) can only target the caller's own doc (`memberId == request.auth.uid`).
7. **Terminal Match Lock**: Once `/rooms/{roomId}.phase == 'ended'`, no further updates are permitted on that room document.
8. **Temporal Integrity & Path Hardening**: All document IDs are checked with `isValidId(id)` (`<= 128` chars, `^[a-zA-Z0-9_\-]+$`), and `createdAt`/`updatedAt`/`joinedAt` must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Write**: Writing `/profiles/u1` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Writing `/rooms/r1` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **PII Blanket Read**: Signed-in user `u2` attempting `get('/users/u1/private/account')` -> `PERMISSION_DENIED`.
4. **Ghost / Shadow Field Injection**: Creating `/profiles/u1` with `{ ...validProfile, isAdmin: true }` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Room Create**: Creating `/rooms/r_evil` with `hostUid: 'other_uid'` -> `PERMISSION_DENIED`.
6. **ID Poisoning Attack**: Creating `/rooms/bad$id_1.5kb_...` -> `PERMISSION_DENIED`.
7. **Username Unlock Bypass**: Updating `/profiles/u1` where `usernameLocked` was `true` to `{ username: 'NewName', usernameLocked: false }` -> `PERMISSION_DENIED`.
8. **Private Room Password Read**: Any user attempting `get('/rooms/r1/secrets/lock')` -> `PERMISSION_DENIED`.
9. **Wrong Password Join Bypass**: Joining password-protected room `/rooms/r1/members/u2` with empty or wrong `authProof` -> `PERMISSION_DENIED`.
10. **Host Spoof by Member**: Non-host member `u2` attempting to update `/rooms/r1` `phase: 'playing'` -> `PERMISSION_DENIED`.
11. **Terminal State Mutation**: Updating `/rooms/r1` after `phase == 'ended'` -> `PERMISSION_DENIED`.
12. **Timestamp Forgery & Match Scraping**: Creating `/matches/m1` with backdated `createdAt`, or listing `/matches` without `request.auth.uid in resource.data.participantUids` -> `PERMISSION_DENIED`.
