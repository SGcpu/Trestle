# Trestle Landing Page & Documentation (`website/`)

Self-contained Next.js 15 + Tailwind CSS v4 + Fumadocs website for **Trestle**.

## Local Development

```bash
cd website
npm install
npm run dev
```

Runs on **`http://localhost:3005`** (so it never collides with the Trestle simulator on `:4000`).

## Production Build

```bash
cd website
npm run typecheck
npm run build
npm run start
```

## Deploying to Vercel / Cloudflare Pages

1. Connect the `SGcpu/Trestle` repository.
2. Set **Root Directory** to `website`.
3. Build command: `npm run build` (Next.js App Router).
4. Zero environment variables or external search keys required (Fumadocs Orama search runs locally via `/api/search`).
