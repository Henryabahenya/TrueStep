Make two targeted updates:

1. Registration flow (show success message, prompt to login, keep Google OAuth unchanged):
   - In the backend registration handler, when `SKIP_EMAIL_VERIFICATION` is `true`, still save the user as verified (`isVerified = true`) and skip OTP/email sending, and return a clear success response (e.g., `{ success: true, message: "Account created successfully. Please log in to continue." }`).
   - In `Register.tsx`, when registration succeeds with `SKIP_EMAIL_VERIFICATION` (or without OTP), do NOT auto-redirect to the dashboard; instead display a clear green success banner telling the user their account was created and they can now log in, with a button/link to `/login`.
   - Leave the "Continue with Google" button and OAuth flow completely unchanged.

2. Fix the Render `ENOENT: /opt/render/project/src/client/dist/index.html` 404 error in `truestep-api`:
   - In `server/src/index.ts` (or wherever `express.static` / catch-all `*` serves `client/dist/index.html`), check with `fs.existsSync(clientIndexPath)` before serving static files or sending `index.html`.
   - If `client/dist/index.html` does not exist (as in Render's separate `truestep-api` service), return a clean JSON `404` (`{ message: "Route not found" }`) instead of throwing an `ENOENT` error.

Run `npm run build --prefix server` and `npm run build --prefix client` and summarize the changed files.