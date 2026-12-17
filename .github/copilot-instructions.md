Investigate and fix two live TrueStep issues without touching `.github/copilot-instructions.md` or `client/public/icons.svg`:

1. **Gemini `503 UNAVAILABLE` resilience (`server/src/services/aiOpportunityDiscovery.ts` & `geminiClient.ts`):**
   - When Gemini returns HTTP `503` / `UNAVAILABLE`, add retry with short exponential backoff (e.g., 2 retries with ~800ms and ~1800ms delay), and if `503` persists on `gemini-3.5-flash-lite`, automatically try a fallback model (`gemini-3.1-flash-lite` or `gemini-3.8-flash`) before returning `502`.

2. **Other users denied access to their dashboards (`client/` & `server/`):**
   - Check how roles (`seeker`, `organization`, `admin`) and protected routes (`/dashboard`, `/organization`, `/admin`) are checked on login, OTP verification, and Google OAuth callback.
   - Ensure routes wait for auth loading/hydration (`isLoading` / `isHydrating`) before redirecting away from a user's dashboard, and ensure users with `seeker` or `organization` roles can access `/dashboard` and `/organization` respectively without getting bounced or blocked by misconfigured role checks.
   - Also log the authenticated user's `id` and `role` on protected dashboard/auth responses (without sensitive tokens) so we can verify in Render logs what role a test user actually received.

Run `npm run build --prefix server` and `npm run build --prefix client` after fixing.