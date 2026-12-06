# Security Specification — Student ID Verification System

## 1. Data Invariants
1. **Strict Role Separation**: Only verified Administrators (bootstrapped root admin `paritalamounika6@gmail.com` or UIDs explicitly registered in `/admins/{adminUid}` by an existing Admin) may read `/students/{rollNumber}`, read other students' `/idSubmissions`, or update verification status (`Approved`, `Rejected`, `Details Mismatch`).
2. **No Self-Assigned Privileges**: Students cannot create or modify `/admins/{adminUid}` documents or escalate their own role. `/studentAccounts/{uid}` strictly locks `role` to `'student'`, forces initial `enrollmentStatus` (when present) to `'Active'`, forbids students from changing their own `enrollmentStatus` or reassigning an already-bound `rollNumber`, and never stores passwords.
3. **Submission Integrity**: When a Student creates an `/idSubmissions/{submissionId}` document, `studentUid` must equal `request.auth.uid`, `studentEmail` must equal `request.auth.token.email`, `status` must strictly be `'Pending'`, `adminRemarks` must be `''`, and `reviewedByUid` / `reviewedByEmail` must be `''`.
4. **Submission Immutability & Controlled Student Corrections**: Students cannot delete any `/idSubmissions` document and cannot modify `Pending` or `Approved` submissions. Students may submit corrections ONLY to their own submission when its current status is `'Rejected'` or `'Details Mismatch'`, which strictly resets `status` to `'Pending'` and clears review fields while logging an immutable audit record.
5. **Immutable Audit Trail**: `/verificationRecords/{recordId}` records are append-only (`update` and `delete` are forbidden for everyone, including Admins). Every Admin review and student correction writes both the status update and a `verificationRecords` entry atomically.
6. **PII Isolation**: Official student records (`/students/{rollNumber}`) and official reference photographs contain student PII and are strictly readable only by Admins. Registered `/studentAccounts/{uid}` documents are readable only by the owning student or an Admin. Students may only list/get their own `/idSubmissions` and `/verificationRecords` where `resource.data.studentUid == request.auth.uid`.
7. **Temporal & Volumetric Bounds**: All `createdAt`, `registeredAt`, and `updatedAt` timestamps must equal `request.time`. All string fields enforce `minLength` / `maxLength` bounds and regex patterns matching `firebase-blueprint.json`.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Self-Admin Escalation**: Student writes `/admins/{uid}` with `{ uid, email, displayName, role: "super_admin", createdAt }` -> `PERMISSION_DENIED`.
2. **Student Account Role Escalation**: Student creates `/studentAccounts/{uid}` with `role: "admin"` -> `PERMISSION_DENIED`.
3. **Pre-Approved Submission Forgery**: Student creates `/idSubmissions/{id}` with `status: "Approved"` -> `PERMISSION_DENIED`.
4. **Shadow Ghost Field Injection**: Student creates `/idSubmissions/{id}` with extra field `isAutoVerified: true` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Create**: Student creates `/idSubmissions/{id}` with `studentUid: "other-student-uid"` -> `PERMISSION_DENIED`.
6. **Student Status Tampering**: Student updates their own `/idSubmissions/{id}` to set `status: "Approved"` -> `PERMISSION_DENIED`.
7. **Student Master Registry Scraping**: Non-admin student attempts `list` or `get` on `/students/{rollNumber}` -> `PERMISSION_DENIED`.
8. **Cross-Student Submission List Scraping**: Non-admin student queries `/idSubmissions` without `where("studentUid", "==", uid)` -> `PERMISSION_DENIED`.
9. **Audit Log Tampering**: Admin or Student attempts `update` or `delete` on `/verificationRecords/{recordId}` -> `PERMISSION_DENIED`.
10. **Spoofed Timestamp**: Client submits `createdAt` in the past instead of `serverTimestamp()` (`request.time`) -> `PERMISSION_DENIED`.
11. **ID Poisoning**: Client writes `/idSubmissions/bad..id$with#invalidChars` -> `PERMISSION_DENIED`.
12. **Unverified Email Bypass**: User with `email_verified: false` attempts write or admin read -> `PERMISSION_DENIED`.
13. **Volumetric String Exhaustion**: Client sends 5,000-character `adminRemarks` or `studentName` -> `PERMISSION_DENIED`.
