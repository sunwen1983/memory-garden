# Memory Garden · 记忆花园

> *"Photos sit in a camera roll. Memories should grow somewhere."*

**Memory Garden** plants family memories in a watercolor garden instead of a
chronological photo grid. A photo becomes a flowering shrub whose bloom color
comes from the photo itself. A voice memo becomes tall grass with seed heads
that sway — tap it and you hear the voice. A milestone becomes a tree in the
grove. Memories grow through real seasons, watering helps them along, and
every year on their anniversary they bloom again.

Built for the **AWS Amplify Your Ideas** hackathon (Personal Expression) by a
landscape architect turned software engineer: place, growth, and season are
mechanics here, not decoration. If a feature works just as well in a grid, it
doesn't belong in the garden.


**Live demo:** https://memory-garden-p2wgh3.amplify.app

![Memory Garden in spring](docs/screenshots/spring.png)

| Winter | Paper texture (close-up) | Mobile at dusk |
| --- | --- | --- |
| ![Winter garden](docs/screenshots/winter.png) | ![Watercolor paper close-up](docs/screenshots/paper-closeup.png) | ![Mobile garden at dusk](docs/screenshots/mobile-dusk.png) |

*All screenshots show the fictional Maple Creek demo garden. No real family
photos, voices, or names appear anywhere in this project.*

## How it works

- **Plant** — add a photo, voice memo, note, or milestone at one of 16
  authored landscape anchors (path, beds, grove, pond). Milestone trees grow
  only in the grove.
- **Grow** — five deterministic stages (Sprout → Seedling → Blooming →
  Mature → Evergreen) from real elapsed time; watering adds effective days.
- **Revisit** — scrub through spring/summer/autumn/winter, toggle
  daylight/dusk, tap a plant to open its memory. Anniversary blooms glow
  within ±7 days of the planting date, every year.
- **Bilingual by architecture** — every memory carries English and Chinese
  captions; the garden opens in English with the toggle tucked in the
  corner. One demo plant keeps Grandma Mei's Chinese voice memo first, with
  the English translation resting underneath.

## Art direction: watercolor on cold-press paper

The scene is procedural Canvas 2D, rendered like a children's picture book:
layered translucent washes with bleeding edges, dry-brush foliage, pigment
granulating into the valleys of a seeded cold-press paper substrate, and
reserved paper-white for cloud tops, sun, and water sparkle. Each plant is
generated from its memory's seed, so every planted memory has a unique,
stable silhouette. Seasonal palettes re-tune the same watercolor language —
fresh spring washes, deep summer green, amber autumn, blue-violet winter
shadows with warm window light.

## Architecture

Vite + React + TypeScript, local-first with clean cloud seams:

| Layer | Where | Notes |
| --- | --- | --- |
| Domain logic | `src/lib/garden.ts` | Seasons, growth stages, anniversary blooms, seeded RNG, anchors. Pure and unit-tested. |
| Rendering | `src/lib/plantRenderer.ts` | Watercolor scene + procedural plants, paper substrate, particles. |
| Demo data | `src/lib/seed.ts` | Fictional Maple Creek family; relative dates so every growth stage and an anniversary bloom show on any day. |
| Storage & auth seams | `src/lib/storage.ts`, `src/lib/auth.ts` | `MemoryStore` / `MediaStore` / `CaptionService` / `AuthService`; `AmplifyMemoryStore` and `AmplifyAuthService` are wired to the Amplify Gen 3 Data API and BetterAuth via `@aws-amplifygen3/backend-client-js`, while S3/Bedrock adapters remain honest stubs. |
| Backend config | `src/lib/backendConfig.ts` | Resolves Amplify-injected backend URL + publishable key; absent config = fully local demo. |

## AWS Amplify (Gen 3)

This app targets the current AWS Amplify (`aws amplifygen3`, AWS CLI ≥ 2.43)
— hosting, managed Postgres, email/password sign-in (managed Better Auth),
and a PostgREST-compatible Data API in one account.

- [`amplify.jsonc`](amplify.jsonc) — verified against the official
  configuration reference: Vite build (`npm ci` → `npm run build` → `dist`),
  SPA fallback, backend database at Basic-plan limits, email/password auth,
  preview + production environments.
- [`migrations/20261216000001_init.sql`](migrations/20261216000001_init.sql) — `gardens`,
  `memories`, `waterings` with row-level security: owner-only policies via
  `auth.uid()` for the `authenticated` role, explicit grants, no anonymous
  access. The publishable key is public; these policies keep each family's
  garden private.
- Amplify sets `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY`
  per deployment; `vite.config.ts` inlines them into the browser bundle with
  the documented `define` pattern, and `createGardenStores()` swaps the
  memory store by config alone.
- Deploy steps, cost notes (Basic plan is $0; allowances pause rather than
  bill; S3/Bedrock integrations bill separately), rollback, and cleanup:
  [docs/deploy-runbook.md](docs/deploy-runbook.md).

Honest status: email/password sign-in/sign-up, session restore, and
gardens/memories/waterings CRUD are wired to the Amplify Gen 3 backend via
`@aws-amplifygen3/backend-client-js`. Signed-out visitors see the fictional
Maple Creek demo garden locally; signing in switches to the user's private
RLS-protected Postgres garden. S3 media uploads and Bedrock transcription are
still roadmap items — their integration variables are server-only and this
static SPA has no server runtime yet, so `AmplifyMediaStore` and
`BedrockCaptionService` remain honest throwing stubs while media stays local.

## Run locally

No AWS account or network needed for the demo garden:

```bash
npm install
npm run dev      # Vite dev server
npm test         # Vitest unit tests
npm run build    # tsc --noEmit && vite build
```

With Docker/Finch and AWS CLI ≥ 2.43, `aws amplifygen3 local run` starts the
local backend (Postgres + auth + Data API) against the same migrations.

## Privacy

- Seed data is entirely fictional (Maple Creek demo family, invented names
  and stories, procedurally generated SVG imagery).
- Locally planted photos/voice stay in your browser (`localStorage` /
  object URLs) and are never transmitted in demo mode.
- No credentials or service-role keys belong in this repo or the browser
  bundle; the Amplify publishable key is safe only because RLS enforces
  ownership server-side.

## Docs

- [Design brief](docs/design-brief.md) — product contract and art direction
- [Deploy runbook](docs/deploy-runbook.md) — guided Amplify deployment
- [Builder Center article](docs/builder-center-article.md) — hackathon write-up
- [Demo video script](docs/video-script.md) — under-3-minute shot list
