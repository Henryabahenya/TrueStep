Update `emailService.ts` to send verification and contact emails via Resend's HTTPS REST API (`https://api.resend.com/emails`) when `RESEND_API_KEY` is set, logging errors clearly and avoiding SMTP ports on Render.

Requirements:
1. When `RESEND_API_KEY` is configured, send an HTTP POST via `fetch` to `https://api.resend.com/emails` with:
   - `Authorization: Bearer ${RESEND_API_KEY}`
   - `Content-Type: application/json`
   - `User-Agent: truestep-api/1.0`
2. Pass `{ from, to: [to], subject, html }` in the JSON body, using `EMAIL_FROM` if set, otherwise `onboarding@resend.dev`.
3. Check `response.ok` and any returned error payload; log non-2xx status codes, error bodies, or caught exceptions with `console.error`.
4. Ensure `RESEND_API_KEY` and `EMAIL_FROM` are declared in `env.ts`, `render.yaml`, and `.env.example` (no real secrets).
5. Run `npm run build --prefix server` and summarize all changed files.