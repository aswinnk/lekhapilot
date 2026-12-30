# LekhaPilot Security Specification (Payload-First TDD)

## Data Invariants
1. **Strict Tenant Isolation**: A user can only read, list, create, update, or delete their own `/users/{userId}` document and `/businesses/{businessId}` records where `ownerId == request.auth.uid`.
2. **Master Gate**: Every subcollection document (`invoices`, `transactions`, `filings`) requires both matching `ownerId == request.auth.uid`, matching `businessId == path.businessId`, and verified parent ownership (`get(/businesses/{businessId}).data.ownerId == request.auth.uid`) on single-document operations.
3. **Immutable Identity & Temporal Integrity**: `ownerId`, `businessId`, and `createdAt` can never be mutated after creation. `createdAt` on create and `updatedAt` on update must equal `request.time`.
4. **Terminal State Locking**: Once an `invoice` or `filing` reaches `status == 'archived'`, no subsequent update or delete is allowed.
5. **Email Verification Gate**: All write operations require `request.auth.token.email_verified == true`.
6. **Zero Shadow Fields & Bounded Sizes**: Every `create` verifies `keys().hasAll(...)` and `keys().hasOnly(...)`; every `update` uses `affectedKeys().hasOnly(...)` combined with `isValid[Entity](incoming())`; every string field enforces `.size()` bounds.

## Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-tenant User PII Read**: Authenticated user B tries `get /users/{userA}`.
2. **Identity Spoofing on Business Create**: User A submits `ownerId: "userB"` creating `/businesses/biz1`.
3. **Shadow Field Injection**: User A adds `{ isAdmin: true }` when creating a `Business` or `Invoice`.
4. **Unverified Email Write**: User A with `email_verified: false` tries creating a `Business`.
5. **ID Poisoning**: Creating `/businesses/{1500_char_string}`.
6. **Forged Timestamp**: Submitting a client date for `createdAt` instead of `request.time`.
7. **Orphaned Invoice Subcollection**: Creating `/businesses/nonexistent/invoices/inv1`.
8. **Cross-parent Invoice Tampering**: Setting `businessId: "bizB"` inside `/businesses/bizA/invoices/inv1`.
9. **Archived Filing Mutation**: Updating a `FilingSnapshot` whose existing `status` is `'archived'`.
10. **Archived Invoice Deletion**: Deleting an `Invoice` whose existing `status` is `'archived'`.
11. **Negative Tax Value Poisoning**: Updating `taxableValue: -5000` on an `Invoice`.
12. **Blanket List Without Owner Filter**: Querying `/businesses` without `where('ownerId', '==', uid)`.
