# ONE SERVICES – Website + Admin Security (Integrated Preview v5)

## Website files (deploy these three files to the Vercel website root)
- `website/index.html` — current ONE SERVICES website, including the Admin Login link.
- `website/admin-login.html` — same-site Admin Login page containing all recovery/setup options.
- `website/admin.html` — protected Admin Dashboard.

The home page's existing **Admin Login** link opens `/admin-login.html`, so the controls are part of the ONE SERVICES website on the same domain, not a separate external portal.

## Admin features included in the website
- First-time admin setup: after allowlisted admin email/password and passkey verification, the owner chooses their own Admin ID.
- Admin ID: 6–24 letters/numbers, case-insensitive, unique.
- Normal login: Admin ID + registered admin email + password, followed by device passkey verification.
- Forgot Admin ID: OTP sent to `hrmkhrmadhu@gmail.com`; after OTP verification, a previously registered device passkey must also be verified. Only then is the new Admin ID form unlocked.
- Forgot password: Appwrite password-reset email link.
- Forgot/lost passkey: email OTP fallback to regain the admin session, then enrol a replacement device passkey using the one-time enrollment code.
- Device verification can use Face Unlock, fingerprint, or device PIN depending on the phone/browser. The website never receives face/fingerprint data and cannot guarantee face-only authentication.
- Admin allowlist is enforced server-side. Customer login and customer records are kept separate; the frontend does not delete a customer's existing session.

## Appwrite Function source
Deploy `appwrite-function/` as a separate Appwrite Function (Node.js 22+; entrypoint `main.js`; install command `npm install`). Do not deploy `main.js` as a public website file.

Configure server-side environment variables:
- `APPWRITE_API_KEY` (server-only, least-privilege permissions)
- `ADMIN_EMAILS=hrmkhrmadhu@gmail.com`
- `APPWRITE_DATABASE_ID=6b0842cf00184b534974`
- `APPWRITE_REQUESTS_TABLE_ID=service_requests`
- `APPWRITE_WEBAUTHN_CREDENTIALS_TABLE_ID=admin_webauthn_credentials`
- `APPWRITE_WEBAUTHN_CHALLENGES_TABLE_ID=admin_webauthn_challenges`
- `APPWRITE_ADMIN_PROFILE_TABLE_ID=admin_profiles`
- `WEBAUTHN_RP_ID` (exact live website hostname only)
- `WEBAUTHN_ORIGIN` (exact live HTTPS origin)
- `ADMIN_SESSION_SECRET` (random secret, at least 32 characters)
- `ADMIN_WEBAUTHN_ENROLLMENT_SECRET` (temporary setup secret; rotate/disable after passkey enrollment)

Update `FUNCTION_URL` in both `website/admin-login.html` and `website/admin.html` to the deployed Appwrite Function URL before publishing.

## Required Appwrite tables in the existing database
Create these tables with server-only permissions:
1. `admin_webauthn_credentials`: `credential_id` string, `public_key` string, `counter` integer, `transports` string, `user_id` string, `email` string, `device_name` string.
2. `admin_webauthn_challenges`: `challenge` string, `expires_at` integer.
3. `admin_profiles`: `user_id` string, `admin_id` string (indexed/unique if supported), `email` string. Row ID is the Appwrite admin user ID.

Do not grant public access to these tables. Do not put API keys or secrets in frontend code.

## Important deployment status
This is an integrated source/preview package only. It has **not** been deployed to Vercel or Appwrite. Deployment requires the live hostname, Appwrite Function configuration, tables, and secret environment variables. Test on a preview deployment first. Keep a backup of the current production website. Do not replace production until the owner explicitly approves after testing.

## Test checklist
- Admin first-time setup and unique Admin ID selection.
- Correct/incorrect Admin ID login.
- Forgot Admin ID: correct email OTP + registered passkey; ensure ID reset is blocked if either fails.
- Password reset email link.
- Passkey login and email OTP passkey recovery.
- Customer login and all existing customer records remain unchanged.
- Admin dashboard access blocked without valid server-signed admin session.

## ಮುಖ್ಯ ಪುಟ ಪರಿಶೀಲನೆ (v6)
- ಮುಖ್ಯ website `index.html` ನಲ್ಲಿ Admin Login ಗೆ ಒಂದೇ visible entry/link ಇದೆ; duplicate entry ಇಲ್ಲ.
- Language selector ಇದೆ: English, Kannada, Hindi, Telugu, Tamil, Malayalam, Bengali, Marathi.
- Admin login ಪುಟ (`admin-login.html`) ಸ್ವತಂತ್ರ secure login screen ಆಗಿಯೇ ಉಳಿದಿದೆ; ಅದು main page ನ duplicate menu entry ಅಲ್ಲ.
- ಈ ZIP ಇನ್ನೂ Preview/Productionಗೆ deploy ಆಗಿಲ್ಲ. Deploy ಮಾಡುವ ಮೊದಲು ಸರಿಯಾದ Vercel project ಆಯ್ಕೆ ಮತ್ತು ಪರೀಕ್ಷೆ ಅಗತ್ಯ.
