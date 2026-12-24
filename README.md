# ClinicFlow

A teaching clinic for CS384, Fall 2026. React, Vite and Tailwind CSS share one origin with Express and Mongoose. The assistant handles administrative work. Clinical notes and prescriptions are written by doctors. Use **fictional information only**. Payment tracking records a status and time, with no card handling.

## Run on Windows

Use Node.js 24 and PowerShell in the project folder. On a clean checkout run `npm.cmd ci` first. For the Atlas-backed app, configure `.env` as described below and run:

```powershell
Set-Location D:\advanced_web\project
npm.cmd run build
npm.cmd start
```

Open the exact address from `APP_URL`. This workspace uses **http://localhost:3851** with `PORT=3851`. Google sign-in and email recovery are available in this mode and in `npm.cmd run dev:atlas`.

### Optional disposable demo

```powershell
Set-Location D:\advanced_web\project
npm.cmd run demo
```

Open **http://localhost:3850** using that exact origin. The demo builds the client and starts Express on loopback with an isolated MongoDB 8.0.12 replica set. A cached binary is reused if available. First use can download mongod. The database and local session key are disposable. Ctrl+C and rerun to reset fictional data. Demo never connects to Atlas.

Use the quick sign-in buttons or the following accounts. All demo passwords are `Clinic384!`.

| Account | Email |
| --- | --- |
| Admin | admin@demo.test |
| Dr. Nour Ali | doctor@demo.test |
| Dr. Karim Omar | doctor2@demo.test |
| Dr. Sara Fawzy | doctor3@demo.test |

Local demo and development start with only the admin and three doctors. The queue, patients, appointments and billing start empty. Add patients and receptionists in Accounts or use patient signup. Create a fictional patient named Ahmed Hassan before trying the booking examples.

Sign out to change roles, or use separate browser profiles. Appointments are 30 minutes long and use Africa/Cairo. The queue refreshes every five seconds.

### Commands

| Command                      | Behavior                                                                                      |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| `npm.cmd run dev`          | Local Vite middleware, disposable replica set and fictional seed data                         |
| `npm.cmd run demo`         | Build and serve the standalone local demo                                                     |
| `npm.cmd run dev:atlas`    | Vite middleware with configured MongoDB. Use a dedicated development database                 |
| `npm.cmd run build`        | Produce the React client in dist/flow                                                         |
| `npm.cmd run seed`         | Add the first admin only when no admin exists in the configured database                      |
| `npm.cmd start`            | Serve dist/flow and the API with the configured database                                      |

Run one demo or development process at a time on port 3850.

## Try the assistant

1. Sign in as Admin. Open **Flow Assistant** for text, or click the floating microphone to start a voice turn. Select English or مصري. Allow the browser microphone if desired. Browser recognition ends after one utterance. Tap again for a follow-up. Remote recording ends on the stop button or after 20 seconds.
2. Ask “How many patients are waiting?” or “Show me today's appointments.” Try “Which doctor is available tomorrow afternoon?”, “Show unpaid invoices” and “How much revenue did we collect this month?”
3. Request “Book Ahmed Hassan with Dr. Sara tomorrow at 4.” The local parser treats bare 1–7 as PM. Use 24-hour times or explicit AM/PM for precision. Review both names, the Cairo time and EGP fee. Only **Confirm booking** writes the appointment. Use **View appointment** to see it.
4. Ask “Move it to Thursday morning.” Pick a free slot and confirm the move. “Cancel it” brings up another confirmation. Use **Discard** to leave the appointment unchanged. The original booking stays available after cancellation as a cancelled record. Only admins may permanently remove cancelled bookings. Confirmed assistant actions appear under Analytics.
5. Try “احجز أحمد حسن مع دكتورة سارة بكرة الساعة ٤” and “كام واحد في الانتظار؟”. Arabic support is best effort. The local interpreter recognizes a limited vocabulary, common relative dates, weekday names, ISO dates, demo name aliases and Arabic digits. A weekday means the next occurrence. Use one operation per turn. Tap a choice if a name or booking is ambiguous.

The waveform indicates activity, not measured audio levels. The microphone can interrupt playback. Text input and manual forms remain available if speech is denied or unsupported. Use the reset icon to clear a conversation. Server context expires after ten minutes of inactivity and confirmation cards after two minutes. Keep one assistant conversation per signed-in browser session.

## Configuration

Only create the local environment file if needed. Restart after changes. Never commit keys, Atlas URIs or the environment file.

```powershell
if (-not (Test-Path .env)) { New-Item -ItemType File .env }
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Use the generated value for JWT_SECRET in persistent mode.

| Variable                             | Meaning                                                                                                                     |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| MONGO_URI                            | Dedicated transaction-capable MongoDB connection, including database name                                                   |
| JWT_SECRET                           | At least 32 characters. Use a random generated secret                                                                       |
| APP_URL                              | Exact public origin with scheme, no trailing slash. This workspace uses http://localhost:3851                              |
| PORT                                 | HTTP listening port, default 3850. Local demo and development use fixed port 3850                                           |
| ADMIN_EMAIL, ADMIN_PASSWORD          | Persistent bootstrap admin, at least 8 characters and at most 72 UTF-8 bytes for password                                   |
| GOOGLE_CLIENT_ID                     | Web client ID for Google Identity Services. The server uses it as the required token audience                                 |
| SMTP_URL, MAIL_FROM                  | SMTP connection URL and authorized sender address for reset email                                                            |
| LLM_BASE_URL                         | Trusted OpenAI-compatible base ending in /v1. Default https://api.openai.com/v1                                             |
| LLM_MODEL, LLM_API_KEY               | Chat Completions model supporting strict function tools and a server-side key. Both required to enable model interpretation |
| STT_PROVIDER                         | browser by default, remote for WebM transcription or off for text input                                                     |
| STT_BASE_URL, STT_API_KEY, STT_MODEL | Trusted transcription API base ending in /v1, separate key and model for remote speech.                    |
| TTS_PROVIDER                         | browser for browser speech synthesis or off to mute                                                                         |
| VOICE_LANGUAGE                       | en-US or ar-EG                                                                                                              |

### Google sign-in

1. Create or select a Google Cloud project and configure its [branding and audience](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). If access is restricted, include the accounts that should be able to sign in.
2. Open [Google Auth Platform clients](https://console.cloud.google.com/auth/clients), create a **Web application** client and add `http://localhost` and `http://localhost:3851` to **Authorized JavaScript origins**. Add the exact HTTPS origin for a deployed site. This integration uses the Google popup and a JavaScript callback.
3. Copy the client ID ending in `.apps.googleusercontent.com` into `GOOGLE_CLIENT_ID` in `.env`. A Google client secret is unnecessary. Restart the server.

Select **Continue with Google**. Express verifies the signed Google ID token, its audience, issuer, expiry and browser challenge. Existing users confirm their ClinicFlow password once to link their account. Subsequent logins use Google's unique subject and the matching email. Existing clinic roles are preserved. New Gmail or Workspace users complete their patient details before registration. Other users can register with email and then link Google. Changing the clinic email disconnects the old Google identity. Sign-in attempts use short-lived process memory, so complete the flow on the same server.

### Forgot password

Use an authorized sender. For Gmail, turn on [2-Step Verification](https://myaccount.google.com/signinoptions/two-step-verification) and create a [Google app password](https://myaccount.google.com/apppasswords) for ClinicFlow. If the account does not support app passwords, use another [SMTP provider](https://nodemailer.com/smtp). Edit the existing lines in your private `.env` file.

```dotenv
MAIL_FROM=yourname@gmail.com
SMTP_URL=smtps://yourname%40gmail.com:YOUR_APP_PASSWORD@smtp.gmail.com:465
```

Replace both instances of `yourname`. The URL uses `%40` for the email's `@`. Paste the app password without spaces. Keep your regular Gmail password out of the file. Restart ClinicFlow after saving. Use an HTTPS `APP_URL` that recipients can reach when hosting online. Localhost links open on the machine running ClinicFlow.

Choose **Forgot password?**, enter the account email, open the email and type the new password twice. A link works once for 15 minutes. A newer request replaces the old link. The server stores a digest and invalidates previous sessions on reset. The same request confirmation appears for every address. Check the server console for a delivery failure if no message arrives.

### AI and voice providers

Without LLM credentials the interface labels **Local commands**. The app can still schedule, clarify, confirm and query the real database through its built-in parser. For broader phrasing, select an account model that supports the [Chat Completions function calling contract](https://developers.openai.com/api/docs/guides/function-calling), set the base URL, model ID and key, restart and repeat the booking demo. An invalid model response or provider outage yields an error and no automatic change. Remove the LLM key and restart for local commands.

Default [speech recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) and [speech synthesis](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis) depend on the browser, installed voices, permissions and language. Test on localhost or HTTPS. Browser speech may use external processing. If browser recognition is unavailable, set STT_PROVIDER to remote with a separate key, base URL and supported [file transcription model](https://developers.openai.com/api/docs/guides/speech-to-text). The server forwards WebM clips of at most 2 MB. Third-party use may incur charges. No audio files are saved by ClinicFlow.

The model sees the current request after best-effort masking of known names and number patterns, clinic time and a previous operation label. It receives no database results, clinical notes, prescription history, raw session IDs or confirmation IDs. Redaction cannot guarantee anonymity. Remote transcription receives the spoken audio, and synthesis may speak names aloud. Use fictional data and avoid private information.

### Atlas and hosting

1. Provision a dedicated MongoDB Atlas cluster and database user scoped to readWrite on clinicflow. Allow the application host IP in network access. Copy the driver URI, percent-encode credentials, and set the database path to /clinicflow before any query string. Set MONGO_URI, JWT_SECRET, APP_URL, PORT and the bootstrap admin variables.
2. Run `npm.cmd run seed` once, then remove the bootstrap credentials from the environment. This never clears existing records. Build with `npm.cmd run build` and launch with `npm.cmd start`. Create staff and fictional patient accounts in Accounts. Quick sign-in is limited to disposable modes.
3. Compare the collection names printed on startup against Atlas Data Explorer. Inspect users, admins, receptionists, doctors, patients, appointments, prescriptions, invoices and assistant_actions. Verify references after a completed visit and review the appointment indexes and an audit entry after a confirmed booking. Do not display hashes or credentials during discussion.
4. For deployment use one Node 24 service with `npm ci && npm run build` and `npm start`, injected secrets and HTTPS termination. APP_URL must match the browser origin for write checks and secure cookies. Keep the database private. Conversation state and rate limits are process-local. A proxy can group clients under one IP. Multi-instance operation would need shared state and proxy configuration.
5. To verify email reset in persistent mode configure SMTP_URL and MAIL_FROM. Request a reset, use the link within 15 minutes, then verify the same link cannot be reused and the prior session is invalid. The database stores a digest only.

## Architecture

- client/main.jsx coordinates auth, the role-specific UI and polling. Dashboard.jsx, Records.jsx and Editor.jsx present the schedule, charts and CRUD. Assistant.jsx and voice.js manage voice, text and confirmation cards.
- server/app.js checks the custom write header, request origin, JWT, session version, role and ownership. server/models.js defines Mongoose schemas and partial unique indexes. server/rules.js is shared by manual and assistant booking. Transactions couple accounts and profiles, visit completion and invoicing, and confirmed changes and their audit entries.
- server/language.js validates the single allowlisted function schema with Zod. conversation.js resolves entities and proposals, queries.js uses predefined queries, and assistant.js binds approvals to the signed-in admin session. No generated query or code runs. The confirmation endpoint accepts only a single-use ID, explicit true and optional language. A spoken “yes” cannot commit a change.
- Payment charts use paidAt, excluding unpaid bills and older records without a recorded payment time. No payment timestamp is invented for legacy records. Analytics and lists use a small-clinic snapshot rather than pagination.

## Troubleshooting

- For a download failure check access to fastdl.mongodb.org or point MONGOMS_SYSTEM_BINARY at a compatible mongod executable. A standalone MongoDB without replica-set transactions is unsuitable.
- For rejected writes use localhost exactly in demo mode. For persistent mode check APP_URL and reload after session expiry. For startup failures check the database user, IP access, secret length and database name.
- If no slots appear, select another working date. Slots exclude past times and existing doctor or patient reservations. After a conflict ask again to refresh the proposal.
- For voice errors try text, check microphone permission or choose another language. The permission and device settings belong to the user.
