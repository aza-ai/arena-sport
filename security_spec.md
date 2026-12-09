# ARENA SPORT Security Specification

## 1. Data Invariants
1. **Role Integrity**: A user registering in `/users/{userId}` can only self-assign `role: 'client'` unless they are the bootstrapped owner (`azimnurlanbekov64@gmail.com` with `email_verified == true`). Role escalation requires an existing `admin`/`super_admin`.
2. **PII Isolation**: `/users/{userId}`, `/bookings/{bookingId}`, `/payments/{paymentId}`, `/notifications/{notificationId}`, and `/contact_messages/{messageId}` contain PII or financial data and MUST NEVER allow blanket reads (`isSignedIn()`) or unfiltered `list` queries.
3. **Trainer Financial Restriction**: Users with role `trainer` MUST NOT read or list `/payments/{paymentId}` or `/user_memberships/{membershipId}` or `/settings/{settingId}` or `/audit_logs/{logId}`.
4. **Reception Restriction**: Users with role `reception` MUST NOT modify `/settings/{settingId}` or read `/audit_logs/{logId}` or modify `/users/{userId}` roles.
5. **Atomic Double-Booking Lock**: A `/booking_slots/{slotId}` document can only be created (`status == 'active'`) when no active lock exists, and must be written atomically with a valid `/bookings/{bookingId}` owned by `request.auth.uid`.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps on create/update must strictly equal `request.time`. `createdAt` and owner `userUid` fields are immutable.
7. **Terminal State Locking**: Once a booking reaches `cancelled`, `completed`, or `expired`, or a payment reaches `refunded`, non-admin users cannot mutate it.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Privilege Escalation on Register**: `{ uid: "u1", role: "super_admin", ... }` written by non-admin to `/users/u1`.
2. **Profile Role Tampering on Update**: `{ role: "admin" }` updated by client on own `/users/u1`.
3. **Ghost Shadow Field**: `{ ...validBooking, isVipBypass: true }` written to `/bookings/b1`.
4. **Spoofed User UID**: `{ ...validBooking, userUid: "victim_uid" }` written by attacker to `/bookings/b2`.
5. **Unverified Email Bypass**: Write by user with `email_verified: false` to `/bookings/b3`.
6. **Trainer Reading Financial Ledger**: `get` or `list` on `/payments` by user with `role: "trainer"`.
7. **Client Blanket List on Bookings**: `list` `/bookings` without `where('userUid', '==', auth.uid)`.
8. **Reception Reading Audit Logs**: `list` `/audit_logs` by user with `role: "reception"`.
9. **Client Self-Confirming Unpaid Card Booking**: Client updating booking `paymentStatus` from `'pending'` to `'paid'` directly without Stripe verification or tampering amount.
10. **Oversized ID Poisoning**: Path variable `{bookingId}` with 200+ chars or illegal characters (`../foo`).
11. **Timestamp Forgery**: `{ ...validReview, createdAt: "2020-01-01T00:00:00Z" }` instead of `request.time`.
12. **Mutating Terminal Booking**: Client attempting to revert a `'cancelled'` booking back to `'confirmed'`.
