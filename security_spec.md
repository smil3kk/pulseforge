# FormaAI Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Tenant Isolation & PII Protection**: Every document in `/users/{userId}` and its subcollections (`meals`, `workoutPlans`, `workoutAdaptations`, `sleepLogs`) is strictly owned by `userId == request.auth.uid`. Non-owners cannot read, list, create, update, or delete any document.
2. **Master Gate Relational Integrity**: Subcollection single-document writes require the parent `/users/{userId}` document to exist.
3. **Verified Identity**: All authenticated writes require `request.auth.token.email_verified == true`.
4. **Immutable Ownership & Timestamps**: `userId` and `createdAt` cannot be altered after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
5. **Terminal State Locking**: Once a `WorkoutAdaptation` reaches `status == 'completed'`, no subsequent updates are allowed.
6. **Strict Schema & Volumetric Bounds**: All strings enforce exact `.size()` ceilings matching `firebase-blueprint.json`; all arrays enforce `.size() <= MAX` and first-element type validation; all document IDs match `^[a-zA-Z0-9_\-]+$`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read**: User B attempts `get` on `/users/userA`. Expected: `PERMISSION_DENIED`.
2. **Cross-Tenant List Scraping**: User B attempts `list` on `/users/userA/meals`. Expected: `PERMISSION_DENIED`.
3. **Unverified Email Write**: User A with `email_verified: false` attempts to create `/users/userA`. Expected: `PERMISSION_DENIED`.
4. **Identity Spoofing on Create**: User A attempts to create `/users/userA/meals/m1` with `userId: "userB"`. Expected: `PERMISSION_DENIED`.
5. **Shadow Ghost Field Injection**: User A attempts to create/update `/users/userA` with extra field `isAdmin: true`. Expected: `PERMISSION_DENIED`.
6. **Orphaned Subcollection Write**: User A attempts to create `/users/userA/meals/m1` before `/users/userA` exists. Expected: `PERMISSION_DENIED`.
7. **Resource Poisoning via Long ID**: User A attempts to create `/users/userA/meals/${"a".repeat(200)}`. Expected: `PERMISSION_DENIED`.
8. **Resource Poisoning via Oversized String**: User A attempts to write a `rawInput` string of 5000 chars (> 1000 limit). Expected: `PERMISSION_DENIED`.
9. **Client Timestamp Tampering**: User A creates a meal with `createdAt` set to a past timestamp instead of `request.time`. Expected: `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: User A updates a meal trying to change `createdAt` or `userId`. Expected: `PERMISSION_DENIED`.
11. **Terminal State Bypass**: User A attempts to update a `WorkoutAdaptation` whose existing `status == 'completed'`. Expected: `PERMISSION_DENIED`.
12. **Array Type/Size Poisoning**: User A submits `ingredients` with 50 items (> 30 max) or non-map element `[123]`. Expected: `PERMISSION_DENIED`.
