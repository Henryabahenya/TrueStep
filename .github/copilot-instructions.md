Inspect the project structure (`client/`, `server/`, root `package.json`, and `render.yaml`) and set up a complete, production-ready `render.yaml` Blueprint and GitHub Actions CI/CD workflow for TrueStep:

### 1. Audit & Harden `render.yaml`
- Inspect the existing `render.yaml` at the repository root and verify it cleanly configures all required services for the monorepo:
  - **Backend Web Service (`truestep-api` or unified service):**
    - `runtime: node`, `plan: free` (or configurable), `healthCheckPath: /api/health`
    - Proper `buildCommand` and `startCommand` compiling TypeScript cleanly before starting Node.
    - Environment variables declared cleanly: `NODE_ENV=production`, `JWT_SECRET` (`generateValue: true`), `DATABASE_URL` (`sync: false`), `MONGODB_URI` (`sync: false`), `RESEND_API_KEY` (`sync: false`), `GEMINI_API_KEY` (`sync: false`), `CLIENT_URL` (`sync: false`), plus optional `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (`sync: false`).
  - **Frontend Static Site (`truestep-client`, if deployed separately from the Node server):**
    - Proper `buildCommand` and `staticPublishPath` (`client/dist`), `VITE_API_URL` (`sync: false`), and an SPA fallback rewrite rule (`type: rewrite`, `source: /*`, `destination: /index.html`) so direct visits or reloads on `/login`, `/register`, `/dashboard`, `/organization`, and `/admin` never return a 404.
  - Ensure CORS and cookie/auth headers in `server/` allow the deployed Render frontend domain (`CLIENT_URL`) cleanly.

### 2. Create GitHub Actions CI/CD Workflow (`.github/workflows/ci.yml`)
- Create `.github/workflows/ci.yml` triggered on `push` to `main` and on all `pull_request` events targeting `main`:
  - **Job 1 (`build-and-verify`):**
    - Runs on `ubuntu-latest` with Node.js LTS (`actions/setup-node@v4` with npm cache).
    - Installs dependencies cleanly across the monorepo (`npm ci` or root + `client` + `server` installs matching the repo's lockfile setup).
    - Runs TypeScript type-checking (`tsc --noEmit`) and production builds (`npm run build`) for both `server` and `client`.
    - Fails fast if any TypeScript error, Vite bundle issue, or missing import is detected.
  - **Optional Deploy Hook Trigger (`deploy-render`):**
    - Add a clean step/commented hook on `push` to `main` (after `build-and-verify` passes) that can optionally trigger a Render Deploy Hook (`RENDER_DEPLOY_HOOK_URL` secret) if auto-deploy on Render is gated behind CI checks.

### 3. Security & Pre-Push Verification
- Confirm `.gitignore` excludes `.env`, `.env.*` (except `.env.example` if present), `node_modules`, and `dist` build artifacts.
- Validate `render.yaml` syntax and run `npm run build` across `client` and `server` to confirm everything builds cleanly.
- Provide a concise summary of the updated `render.yaml`, the `.github/workflows/ci.yml` pipeline, and the exact environment variables to paste into Render on first deploy.