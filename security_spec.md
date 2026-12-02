# Sakinah Ops Firestore Security Specification

## 1. Data Invariants
1. **Strict Workspace Ownership**: Every record under `/users/{userId}/...` belongs solely to `userId` and must carry `ownerId == request.auth.uid`. Cross-user reads, lists, creates, updates, or deletes are denied.
2. **Email Verification Required**: Only authenticated users with `request.auth.token.email_verified == true` may read or write cloud records.
3. **Immutable Identity & Audit Timestamps**: `id`, `ownerId`, `readableId`, and `createdAt` cannot change after creation. Server-enforced `request.time` is required for `createdAt` on create and `updatedAt` on update.
4. **Relational Integrity**: Sub-records with a non-empty `clientId` (`stations`, `assets`, `incidents`, `workOrders`, `journalEntries`, `maintenanceSchedules`, `documents`) require the parent `/users/{userId}/clients/{clientId}` document to exist at creation time.
5. **Strict Schema & Bounds**: Unknown shadow fields are rejected via `keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update (covering `stations`, `assetModels`, `stationId`/`modelId` on `assets`, and bounded `colorPalette` enum on `settings`). Every string, number, boolean, enum, and list length is strictly bounded.
6. **Terminal State Locking**: Closed incidents (`status == 'Closed'`) and cancelled work orders (`status == 'Cancelled'`) cannot be modified after reaching terminal state.
7. **Client Portal Isolation**: Invited client contacts (`request.auth.token.email_verified == true`) can only read their own active `/portalInvites`, their assigned `/portalSites/{clientId}` summary (which excludes IP/MAC/serial/notes), and `/portalTickets` belonging to their `clientId`. Clients can only create new tickets with `status: 'New'`, empty `publicResolution`, and `reportedByUid == request.auth.uid`, and cannot modify or delete technician workspace collections under `/users/{ownerId}/...`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User Read (`GET /users/victimUid/clients/c1` as `attackerUid`)** -> `PERMISSION_DENIED` (violates `isOwner(userId)`).
2. **Unverified Token Write (`CREATE /users/u1/clients/c1` with `email_verified: false`)** -> `PERMISSION_DENIED` (violates `isVerified()`).
3. **Owner Spoofing (`CREATE /users/u1/assets/a1` with `ownerId: "victimUid"`)** -> `PERMISSION_DENIED` (violates `incoming().ownerId == request.auth.uid`).
4. **Shadow Field Injection (`CREATE /users/u1/assets/a1` with extra `isAdmin: true` ghost key)** -> `PERMISSION_DENIED` (violates `keys().hasOnly(...)`).
5. **Path ID Poisoning (`CREATE /users/u1/assets/bad$id/..` or >128 char ID)** -> `PERMISSION_DENIED` (violates `isValidId(assetId)`).
6. **Client Timestamp Forgery (`CREATE /users/u1/incidents/i1` with client-picked `createdAt`)** -> `PERMISSION_DENIED` (violates `incoming().createdAt == request.time`).
7. **Immutable Field Tampering (`UPDATE /users/u1/workOrders/w1` modifying `ownerId` or `createdAt`)** -> `PERMISSION_DENIED` (violates immutability & `affectedKeys().hasOnly(...)`).
8. **Orphaned Asset Creation (`CREATE /users/u1/assets/a1` with non-existent `clientId: "missing-client"`)** -> `PERMISSION_DENIED` (violates `exists()` parent client check).
9. **Oversized String / Resource Exhaustion (`CREATE /users/u1/documents/d1` with 200KB `title`)** -> `PERMISSION_DENIED` (violates string `.size()` boundary).
10. **Unbounded List Poisoning (`CREATE /users/u1/workOrders/w1` with 500 `tasks`)** -> `PERMISSION_DENIED` (violates bounded list `.size() <= 40`).
11. **Terminal State Mutation (`UPDATE /users/u1/incidents/i1` when `existing().status == "Closed"`)** -> `PERMISSION_DENIED` (violates terminal state lock).
12. **Blanket List Query Scraping (`LIST /users/victimUid/documents` as `attackerUid`)** -> `PERMISSION_DENIED` (violates `allow list` owner + `resource.data.ownerId` check).
13. **Client Portal Privilege Escalation (`CREATE /portalTickets/t1` by invited client with `status: 'Closed'` or forged `reportedByUid`)** -> `PERMISSION_DENIED` (violates client ticket `status == 'New'` & identity binding).
14. **Revoked Client Ticket Submission (`CREATE /portalTickets/t1` after email removed from `/portalSites/{clientId}.authorizedEmails`)** -> `PERMISSION_DENIED` (violates Master Gate membership check on `portalSites`).
15. **Cross-Client Portal Snooping (`LIST /portalTickets` without matching verified email in `authorizedEmails`)** -> `PERMISSION_DENIED` (violates `allow list` resource check).
