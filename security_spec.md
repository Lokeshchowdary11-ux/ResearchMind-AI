# ResearchMind AI — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Ownership Isolation:** Every document under `/users/{userId}` and its subcollections (`private`, `projects`, `reports`, `notes`, `bookmarks`, `collections`, `monitors`) can only be read, listed, created, updated, or deleted when `request.auth != null && request.auth.uid == userId`.
2. **Verified Email Gate for Writes:** Every create/update/delete operation requires `request.auth.token.email_verified == true`.
3. **Immutable Ownership & Creation Time:** `ownerId` and `createdAt` can never be mutated on update (`incoming().ownerId == existing().ownerId`, `incoming().createdAt == existing().createdAt`).
4. **Temporal Integrity:** `createdAt == request.time` on create and `updatedAt == request.time` on update.
5. **PII Split Isolation:** Email address and verification flags live strictly in `/users/{userId}/private/{docId}` and never leak to shared or blanket queries.
6. **ID Poisoning & Shadow Field Defense:** All path IDs match `^[a-zA-Z0-9_\-]+$` (`size() <= 128`). All creates enforce both `hasAll` and `hasOnly`; all updates enforce `affectedKeys().hasOnly(...)` wrapped by `isValid[Entity](incoming())`.
7. **No Client Role Escalation:** No `role` or `isAdmin` field is accepted on user profile documents; admin checks require `exists(/databases/$(database)/documents/admins/$(request.auth.uid))` or verified runtime bootstrap email (`channamallulokesh@gmail.com` with `email_verified == true`).
8. **Bounded Arrays & Strings:** Every string has `.size() <= MAX`; `tags` <= 10 items; `providers` <= 5 items.

## 2. "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Identity Spoofing on Report Create:** User A writes `/users/userA/reports/rep1` with `ownerId: "userB"`.
2. **Cross-User Read:** User A reads `/users/userB/private/info`.
3. **Unverified Email Write:** User with `email_verified: false` creates `/users/userA/notes/n1`.
4. **Shadow Field Injection:** User A creates `/users/userA` with extra ghost field `isAdmin: true`.
5. **Blanket List Scraping:** Unauthenticated or User B runs `list` on `/users/userA/reports`.
6. **ID Poisoning:** User A creates `/users/userA/projects/<200-char-invalid-id>`.
7. **Value Poisoning on Update:** User A updates `title` of a report to a number `12345` or string > 240 chars.
8. **Timestamp Spoofing:** User A creates a note with forged `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
9. **Owner Mutation on Update:** User A updates `ownerId` from `userA` to `userB`.
10. **Unbounded Array Bomb:** User A creates a note with `tags` array containing 25 items (limit 10).
11. **Admin Spoof via Unverified Email:** Token has `email: "channamallulokesh@gmail.com"` but `email_verified: false`.
12. **Client Write to `/admins/{uid}`:** Any user attempts to create `/admins/attackerUid`.
