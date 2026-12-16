# TrueStep

Inclusive, trust-first opportunity discovery and career-development platform.

## Structure

- `client/` — React, TypeScript, Vite, and Tailwind CSS
- `server/` — Node.js, Express, TypeScript, Neon PostgreSQL, and MongoDB Atlas

## Development

1. Copy `.env.example` to `.env` and configure database credentials.
2. Install dependencies: `npm install`
3. Start both applications: `npm run dev`
4. Client: `http://localhost:5173`
5. API health: `http://localhost:5000/api/health`

## Production

Run `npm run build`, then `npm start`. The Express service serves `client/dist` and `/api/*` routes together.

## Engineering rules

Discovery records remain `pending` or `under_review` until administrator approval. Organization accounts remain `pending_verification`. Administrative approval, rejection, suspension, deletion, and verification revocation require audit entries.
