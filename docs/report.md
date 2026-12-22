# ClinicFlow project report
CS384 Advanced Web Programming · Fall 2026

Repository __________   Trello __________

## Problem and objectives
A front desk needs to coordinate reservations, waiting patients and fee collection without exposing clinical details. ClinicFlow connects those tasks through one visit record. Its objectives are to avoid overlapping appointments, preserve order of arrival, restrict access by responsibility and distinguish invoiced amounts from collected fees.

## Requirements and use cases
Patients register, choose a doctor and future slot, change upcoming bookings and review their own queue, prescriptions and bills. Reception registers patients, edits demographics, schedules and checks in arrivals, and records payments. Doctors call their first waiting ticket, inspect assigned history, enter notes and prescription text, then complete visits. Administrators maintain accounts, profiles, bookings and payments. Staff dashboards exclude clinical text. An admin can change an eligible account’s role in Accounts. Self-demotion and role changes that would orphan visits are blocked. Protected accounts and referenced profiles cannot be deleted.

## Architecture and data model
React in client/main.jsx fetches a role-filtered snapshot every five seconds. Express in server/app.js checks the write header and origin, verifies a six-hour HTTP-only JWT and reloads role and session version from MongoDB. Login is rate limited and passwords are bcrypt hashed. Mongoose transactions group profile and account writes and completion with invoice creation. server/models.js defines these collections.

| Collection | Relationships and constraints |
|---|---|
|users|Unique normalized email, role, hidden hash and reset fields|
|doctors|Unique user reference, specialty, weekday digits, integer hours and EGP fee|
|patients|Unique user reference, phone and birth date|
|appointments|Doctor and patient references, Cairo day and slot, ticket, status, notes fee snapshot and private visit notes|
|prescriptions|Unique appointment reference and clinician text|
|invoices|Unique appointment reference, single visit fee, paid flag and payment timestamp|
|assistant_actions|Admin and appointment references, action, before and after slots, timestamps and unique confirmation ID|

Booked becomes Waiting on same-day check-in, then Consulting and Completed. Cancellation releases a booked slot while keeping its history. Partial unique indexes enforce reserved doctor and patient slots, one consultation per doctor and numbered tickets per doctor per day. Estimated delay is 30 minutes per person ahead including the consultation. Charts sum paid invoices by payment time in Cairo. Undoing payment removes it from the total. Visit times are local half-hour slots. Luxon rejects skipped or repeated local times when daylight saving changes. Complete visits on the same clinic day. There is no automatic overnight queue transfer.

## Voice assistant
An administrator can type a request or record one turn at a time. A local interpreter or a configured language model extracts a structured intent. The server resolves profile names and bookings against MongoDB, checks availability and asks for clarification. Only prewritten functions can read or change records. A two-minute draft displays the patient, doctor, time and fee. A separate confirmation click triggers a fresh authorization check, transaction and audit entry. Clearing the conversation discards the draft. Spoken assent alone cannot commit changes. Replies and confirmation summaries are generated on the server.

The assistant is limited to scheduling, availability, waiting counts, unpaid invoices and payments collected. No clinical records are included in model prompts. Local interpretation supports the demonstration phrases in the README. Pronunciation, arbitrary paraphrases and dialect support depend on the selected speech service and model.

## REST interface
All paths start with /api. Except for WebM speech uploads, writes use JSON and X-Clinic set to 1. tests/api.js contains executable request examples.

| Method | Path | Purpose |
|---|---|---|
|POST|/signup, /login, /logout, /forgot, /reset|Patient registration, cookie sessions and password recovery|
|GET|/data|Scoped lists, record details, queue counts and clinic time|
|POST|/users|Account with associated profile where applicable|
|PUT, DELETE|/users/:id|Edit or remove an eligible account and profile|
|POST|/visits|Reserve a half-hour slot|
|PUT|/visits/:id|move, cancel, checkin, call, notes or complete|
|POST, PUT, DELETE|/prescriptions/:appointmentId|Assigned doctor's prescription CRUD|
|GET|/config, /slots|Demo flag or authorized free slots by doctor and date|
|DELETE|/visits/:id|Admin removal of a cancelled reservation|
|POST|/invoices|Reissue a missing invoice for a completed visit|
|PUT, DELETE|/invoices/:id|Change unpaid amount, record or reverse payment, remove eligible unpaid invoice|
|POST|/assistant/message, /assistant/confirm, /assistant/reset|Admin conversation, separate approval and draft discard|
|POST|/assistant/transcribe|Optional admin-only provider speech recognition|

The queue is a view of appointments. Check-in creates a ticket, calling it starts consultation, undoCheckin removes a waiting ticket, and completion removes it from the active queue. Doctors create, edit or clear notes on their own consultations and completed visits. The dashboard is computed from live data.

## Interface evidence
Captured in Edge during the local walkthrough.

![Sign in](signin.png)
![Admin overview](overview.png)
![Reviewing an assistant proposal](assistant.png)
![Fourteen days of analytics and two confirmed actions](analytics.png)
![Admin mobile layout](mobile.png)
![Doctor consultation](consult.png)
![Patient mobile layout](patient.png)

## Verification and setup
Follow the [Windows setup](../README.md). On December 22, 2026 the full npm verification command passed on Windows with Node 24. The Vite production build, six core API test groups, four assistant test groups, the Edge walkthrough, and two startup paths ran successfully. An isolated replica set was used for each suite. A concurrent reservation test returned one success and one conflict. The reset test injected a token digest. The startup test ran bootstrap twice, checked a single admin and signed in using the production bundle and Vite middleware.

Edge exercised all roles, including mobile patient registration, scheduling, moving and cancelling, plus an admin voice simulation, draft review, booking, moving, discarding, opening the updated visit, analytics and profile CRUD. API tests cover separate-session approval denial, stale or expired cards, ambiguous names and dates, a taken slot, strict provider validation, queue order, clinical privacy and invoice changes. Browser speech events and the HTTP model and audio services used test fixtures. Atlas, live external services, hardware audio quality, actual mail delivery and hosting remain unverified.

## Live walkthrough and rubric
Start with a fresh demo. Use the same password from the README. Switch roles by signing out.

| Marks | Evidence to present |
|---|---|
|4|Show seven collections at startup and links in models. Add Atlas Data Explorer evidence after configuration.|
|1|Show .env.example and ignore rules. Keep actual secrets closed.|
|1|Explain Mongoose startup, validation and partial indexes using the concurrent test.|
|3|As patient book a future appointment with Nour Ali. Move it and cancel. As reception check in Ziad.|
|3|As admin create a spare patient, search, inspect, edit and delete. Try deleting a patient with visits to show the guard.|
|1|Show admin counts before payment and paid EGP afterwards.|
|3|As doctor call ticket 1, add notes, create and edit a prescription and complete. As reception record payment. Show the patient's prescription and invoice at mobile width.|
|2|Register a fictional patient, reload, log out and show staff account management and denied access tests.|
|2|Present this report with actual team records, links and handwritten attendance.|

For the assistant demonstration, choose Admin and open Flow Assistant. Ask for the waiting count. Book Ahmed Hassan with Sara tomorrow at 4, review and confirm, then ask “Move it to Thursday morning.” Pick a time and confirm. Open Analytics to show the audit log. See the README for an Arabic example and the optional provider settings.

Bonus candidates include search, voice commands, hosting configuration and password recovery. Email delivery requires configuration. No score is assumed.

## Team task board and attendance
Create Trello lists Backlog, In progress, Review and Done. Suggested cards cover Atlas and indexes, authentication, scheduling and queue, clinician workflow, billing, responsive UI, integration tests and report rehearsal. Assign real owners and attach actual commit and test evidence before moving cards to Done.

| Actual name | Student ID | Actual contributions and evidence | Handwritten attendance signature |
|---|---|---|---|
| | | | |
| | | | |
| | | | |
| | | | |

Add rows as needed. Print and sign by hand before discussion.
