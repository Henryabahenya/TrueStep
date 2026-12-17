Update the "Continue with Google" button/link in the frontend login/auth UI so it navigates to the backend OAuth endpoint instead of the frontend domain, and include the official four-color Google "G" emblem inside the button.

Requirements:
1. Target Backend URL:
   - Build the URL using the frontend API base URL environment variable (e.g., `VITE_API_URL` or existing API base helper), stripping any trailing slashes and avoiding duplicate `/api/api` segments if the base URL already ends with `/api`.
   - Point to `${apiBase}/api/auth/google?role=${encodeURIComponent(selectedRole)}` (defaulting `role` to `'seeker'` if not set) so clicking it goes to `https://truestep-api.onrender.com/api/auth/google?role=...` in production rather than `https://truestep-client.onrender.com/api/auth/google?...`.
   - Use full browser navigation (`window.location.href = googleAuthUrl` or an `<a href={googleAuthUrl}>`) rather than a client-side router link or `fetch` request.

2. Official Google "G" Icon:
   - Render the crisp four-color Google "G" SVG icon (`#4285F4` blue, `#34A853` green, `#FBBC05` yellow, `#EA4335` red) directly on the left side of the "Continue with Google" button (`aria-hidden="true"` on the SVG) with clean spacing and alignment.
   - Keep the button clean, accessible, and consistent with the existing minimalist UI styling without breaking responsiveness.

3. Verification:
   - Check how `VITE_API_URL` / API base URLs are configured across the client codebase and `render.yaml` / `.env` examples so there are no mismatches or broken builds.
   - Summarize every file changed and show the exact URL produced for a seeker role.