Update `emailService.ts` so TrueStep can send verification and contact notification emails to any external user inbox without relying on Resend's sandbox `onboarding@resend.dev` sender.

Requirements:
1. Install `nodemailer` and `@types/nodemailer` in the server workspace if not already installed.
2. Support `EMAIL_FROM` (falling back to `SMTP_USER` or `TrueStep <onboarding@resend.dev>` only if unset) instead of hardcoding `onboarding@resend.dev`.
3. Add Gmail SMTP support via `nodemailer` using `SMTP_USER` and `SMTP_PASS` (App Password) when those env vars are set, while keeping Resend as a fallback if `SMTP_USER`/`SMTP_PASS` are not set.
4. Log non-success responses and caught errors in `emailService.ts` with `console.error` so Render logs clearly show why an email failed to send.
5. Document `EMAIL_FROM`, `SMTP_USER`, and `SMTP_PASS` in `render.yaml` and `.env.example` (do not commit real secrets).
6. Run the server build and summarize the changed files.