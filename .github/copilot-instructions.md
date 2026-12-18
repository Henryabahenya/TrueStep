Inspect `server/src/config/env.ts` (or wherever env vars are loaded), `server/src/index.ts`, and `server/src/services/emailService.ts` to verify why Resend API emails are failing on Render.

Tasks:
1. Check whether `dotenvx` or `dotenv` is overriding or failing to read OS-level `process.env.RESEND_API_KEY` and `process.env.EMAIL_FROM`. Ensure both variables fall back directly to `process.env` even when no `.env` file exists on Render.
2. Add safe, non-secret diagnostic logging in `emailService.ts`:
   - Log `{ hasResendKey: Boolean(env.RESEND_API_KEY), emailFrom: env.EMAIL_FROM, recipient: to }` before attempting to send (NEVER log the actual API key value).
   - Log the exact HTTP status code and full response body from `https://api.resend.com/emails` on any non-2xx response or caught error.
3. Verify the request uses HTTPS (`fetch('https://api.resend.com/emails', ...)`) with `Authorization: Bearer ...`, `Content-Type: application/json`, and `from`, `to`, `subject`, `html` fields, and does not fall back to blocked SMTP ports on Render.
4. Run `npm run build --prefix server` and summarize what you found and changed.