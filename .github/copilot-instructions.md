Add a `SKIP_EMAIL_VERIFICATION` boolean environment variable (default `false`) to `env.ts`, `render.yaml`, and `.env.example`.

In the registration controller/service:
1. When `env.SKIP_EMAIL_VERIFICATION` is `true`, automatically mark newly registered users as verified (`isVerified = true` / skip generating and emailing an OTP), return their auth token/session immediately, and let them proceed straight to the dashboard.
2. When `false`, keep the existing Resend email verification flow unchanged.
3. Run `npm run build --prefix server` and summarize the changed files.