# Memory Garden — Product & Design Brief

**Hackathon:** AWS Amplify Your Ideas, Personal Expression. Deadline Jan 15, 2027, 11:59 PM PT.
**Beyond the hackathon:** built as a real product seed Wen can keep promoting — a family memory garden, not a demo shell.

## One line

Plant a family memory — a photo, a voice memo, a sentence — and it grows in a garden
organized by season and place, so a daughter can one day walk through it and hear her
father's voice from the year she learned to ride a bike.

Tagline for the demo: *"Photos sit in a camera roll. Memories should grow somewhere."*

## Why this is not a photo album (the design contract)

An album is a grid sorted by date; you scroll, you forget. A garden is a place:
it has a layout, paths, seasons, and things that change while you are away.
Every feature must pass one test — **does it use place, growth, or season as a real
mechanic, not decoration?** If a feature works identically in a grid, cut it.

1. **Place, not list.** Each memory is planted at a spot in a designed landscape —
   beds, a path, a pond edge, a grove — laid out with a landscape architect's hand
   (Wen, 2007–2021): foreground/midground/background, a winding path as the timeline,
   sight lines. Where a memory sits means something (near the path = everyday,
   in the grove = the big ones).
2. **Growth, not timestamps.** A planted memory starts as a sprout and grows through
   stages over real time (sprout → seedling → blooming → mature → evergreen).
   Revisiting and adding to a memory ("watering" it with a note or a second photo)
   speeds growth. Old memories are literally bigger in the garden.
3. **Season, not filter.** The garden renders in the current season — palette, light,
   falling leaves/petals/snow, which plants bloom. A memory planted in spring blooms
   every spring: its anniversary is visible in the garden before any notification.
   A season scrubber lets you travel: "show me the garden last winter."

## Core loop

1. **Plant** — add a photo and/or voice memo (or just a sentence), pick a spot on the
   path/beds, choose a plant type. A sprout appears with a planting animation.
2. **Grow** — over days/weeks the plant grows through stages; seasonal rendering
   changes around it. Watering (adding a note/photo/voice) nudges growth.
3. **Revisit** — walk the path (scroll/pan), tap a plant: photo, voice playback,
   bilingual caption, who/when/where. Season scrubber re-renders the whole garden.
4. **Share the garden** — family members get their own plot corner / can plant too
   (post-hackathon: invites; hackathon: single garden, demo data).

## Visual system (the make-or-break)

Canvas 2D, **watercolor-on-cold-press-paper picture-book illustration** — genuine transparent watercolor behavior over fibrous 300gsm cold-press cotton paper, visible brushstroke & bristle texture, tighter overlapping composition, warm yet sophisticated. Not flat vector cartoon, not clip-art, not photorealistic.

- **Cold-press paper substrate & pigment granulation:**
  - **Seeded cold-press paper substrate:** a pre-rendered, tileable offscreen paper heightmap combining multi-scale pulp undulation, clustered pitted valleys, and clumped cotton fibers (never uniform white noise). Laid underneath translucent washes as a warm cotton paper base (`#f7f1e3`) and composited over the finished scene with `multiply` (pitted valleys + fibers) and subtle `overlay` (raised ridge light catch) so paper tooth is tactile in close-up while full view stays bright and the 9 hero memories remain clearly readable.
  - **Valley pigment granulation:** derived from the same seeded valley heightmap so darker pigment speckling settles preferentially into pitted paper valleys inside washes — strongest in sky, rolling hills, and pond; gentle in meadow; subtle in foliage.
  - **Reserved paper-white:** highlights (sunlit cloud tops, pond water sparkles, flower centers, winter snow drifts/crests, sun core) are unpainted cold-press cotton paper showing through (via wash lifting / warm cotton-paper reservation) paired with translucent shadows rather than opaque painted white shapes on top.
  - **Day 2.8 watercolor polish fixes:**
    - *Organic non-striped sky washes:* replaced full-width horizontal sky stripes with staggered partial-width washes featuring torn wavy contours, smooth horizontal fades, soft diagonal wet-on-wet blooms, and clumped pigment granulation pockets while preserving each season's top-to-horizon value gradient and graded paper-white clouds.
    - *Fuller layered tree canopies:* added core branch-fork foliage clusters and richer layered shadow→midtone→sunlit brushstrokes across hero trees and distant treeline so branches emerge from foliage rather than standing naked, keeping broken non-lollipop silhouettes and fewer, smaller bounded sky holes.
    - *Asymmetric merged winter snow drifts:* replaced repeated round snow pillows across beds, distant treeline, fence, ground, shrubs, and tree crowns with fewer, larger wind-swept asymmetric drifts (flattened lee tails, wide size/aspect-ratio variance, merged multi-lobe drift lines, lee-concentrated blue-violet shadow wash, reserved paper-white crests, and elongated snow ledges along boughs/crowns).
- **Watercolor behavior & brushstroke texture system:**
  - **Transparent layered glazes & edge darkening:** sky, hills, meadow, beds, stones, and pond are built from 2–3 translucent overlapping washes letting paper luminosity shine through from underneath, with capillary pigment-pooling edge darkening at wash boundaries and occasional crisp hard edges where a wash dried against dry paper.
  - **Wet-on-wet blooms & backruns:** soft bleeding wash transitions with deliberate watercolor backruns (pale pushed-out bloom cores ringed by feathered darker capillary tide-lines) across sky, hills, meadow, and pond margins.
  - **Broken dry-brush foliage & irregular canopies:** grass, hill ridges, tree canopies, shrubs, and distant treeline use directional broken split-bristle dry-brush strokes that let paper tooth breathe through. Tree canopies are asymmetric multi-cluster brushstrokes with negative-space sky holes and wispy outer leaf-tip sprigs (never round lollipops). Clouds are graded horizontal watercolor washes with wet-on-wet underside shadows, wind wisps, and reserved paper-white upper billows (never round cartoon puffs).
  - **Minimal hard outlines:** forms are defined by wash value/hue edges, capillary rims, and brushstroke direction, reserving delicate dark ink-touch strokes for structural accents (tree trunks, signposts, lantern frames).
  - **Performance & stability:** static layers (cold-press paper tooth & granulation tiles, full-viewport paper base, granulated sky wash, and granulated landscape washes) are pre-rendered to HiDPI offscreen canvases cached per `(season, dusk, viewport size, dpr)` using seeded deterministic RNG, invalidating cleanly on season/dusk/resize change so texture never boils or shimmers between frames.
- **Tighter composed layout & portrait recomposition:**
  - One unified illustration with deliberate depth overlap: larger foreground dry-brush foliage framing along bottom corners/edge and upper corner boughs, interlocking midground beds + pond + S-curve stepping-stone path leading the eye toward the grove/arbor/cottage focal ridge, and a fuller, closer wooded backdrop that eliminates empty upper-lawn gaps.
  - Planting spots remain authored anchor points along path/beds/grove/pond edge (`x, y, depthScale, zone`), keeping the 9 hero memories clearly readable at a glance while decorative greenery stays quieter.
  - **Mobile portrait recomposition:** portrait viewports recompose the scene (stacked sky/hills/garden bands, horizontal margin framing, balanced plant/prop scale, and a roundish horizontal pond with dry bank clearance) rather than vertically stretching the landscape layout.
- **Plant types by memory kind:**
  - Photo memory → flowering gouache shrub (clustered brush-dab blooms tinted from the photo's dominant hue)
  - Voice memo → swaying dry-brush wind-chime reeds with feathery seed plumes; tap = voice
  - Written note → tapered brush-leaf herb with a small painted wooden botanical stake
  - Milestone (user-flagged) → painterly grove tree with layered brushstroke canopy; only trees go in the grove
- **Growth stages:** 5 stages, drawn procedurally (stem height, leaf/stroke count, bloom count/size, canopy radius) from a per-memory seed so every plant is unique but stable. Growth = f(age, waterings), capped; evergreen stage adds a soft glow ring.
- **Picture-book gouache seasonal palette:** warm, slightly muted-sophisticated analogous hues with complementary accents (no candy primaries).
  - Spring: fresh sage/pistachio washes, dusty rose/buttercup/periwinkle drifts, drifting blossom petals.
  - Summer: deep verdant olive-greens + warm ochre gold, fireflies at dusk.
  - Autumn: burnt sienna, amber, ochre, and russet washes with tumbling leaves.
  - Winter: textured paper-white snow with cool blue-violet shadows, bare frosted branches + snow-draped evergreens, warm amber cottage windows and garden lanterns (winter beds show frosted cream/ice/seedhead accents — no summer-red flowers).
  - Golden-hour warm sunlit wash by day; cozy indigo-plum twilight vignette at dusk.
- **Motion:** gentle sway (wind field), bounded seasonal particles, planting sprout animation, growth transition on revisit ("it grew while you were away" moment).
- **Typography/UI:** quiet, gallery-like. Serif display for headings (EN) + clean sans; Chinese captions in a warm Songti-style stack. UI chrome minimal — the garden is the interface.

## Bilingual touches (EN/CN, architectural not decorative)

- Every memory carries caption_en + caption_cn; UI toggles EN / 中文 / 双语.
- Voice memos transcribed (Bedrock) and summarized bilingually — grandma in China
  reads the Chinese line; the daughter in Austin reads English. Same plant.
- Season names and plant labels bilingual: 春 Spring · 夏 Summer · 秋 Autumn · 冬 Winter.
- Date rendering respects both: "2026年12月15日 · Dec 15, 2026".

## Data model (product seed, keep honest)

- `gardens` (id, owner_id, name, created_at)
- `memories` (id, garden_id, kind: photo|voice|note|milestone, title_en, title_cn,
  body_en, body_cn, media_key (S3), transcript, anchor_id, plant_seed, planted_at,
  waterings, growth_stage cached)
- `waterings` (id, memory_id, kind, body, media_key, created_at)

Growth/season math is pure functions (unit-tested): stage from age+waterings,
season from date+hemisphere, bloom-anniversary check.

## Amplify architecture (Gen 3, current as of Dec 2026)

Verified Dec 15, 2026: AWS relaunched Amplify (Gen 3, Nov 30, 2026) — `aws
amplifygen3` in AWS CLI ≥2.43; `local init` writes `amplify.jsonc` + `migrations/`,
backend = managed Postgres + sign-in (Better Auth) + generated Data API via
`@aws-amplifygen3/backend-client-js`; deploy preview → production. Gen 2 commands
(`npm create amplify`, `ampx sandbox`) are the previous generation — do not use.

- Frontend: Vite + React + TypeScript SPA (Canvas garden), Amplify Hosting.
- Backend: Amplify Gen 3 fullstack — Postgres (memories/gardens/waterings via
  migrations), sign-in for the family account.
- Media: photo/voice files — confirm Gen 3 storage story at deploy time; fallback
  is S3 via Amplify custom resources. Until then, media layer sits behind an
  interface with a local implementation (object URLs + localStorage metadata).
- AI: Bedrock for voice transcription + bilingual caption summary (server-side
  function; key never in frontend). Stubbed behind an interface until deploy.
- Local-first: the app must run and demo fully offline with seeded demo memories
  (synthetic, no real family media) — the video and judging never depend on a
  live backend being warm.

## Build plan (3–4 days total; this run = skeleton)

- **Skeleton (now):** repo, Vite React TS app, Canvas garden scene with authored
  anchors + procedural plants + seasons + season scrubber, plant-a-memory flow
  (photo/voice/note, local media), memory detail panel with voice playback,
  bilingual UI toggle, growth/season pure logic + unit tests, seeded demo garden,
  Amplify Gen 3 config/migrations as code (not deployed), README.
- **Day 2:** art pass (palette, particles, dusk), watering flow, anniversary bloom.
- **Day 3:** Amplify deploy with Wen (AWS login), real auth/data/media wiring,
  Bedrock transcription+captions.
- **Day 4:** polish, demo video (<3 min), Builder Center article (500+ words),
  submission. Buffer before Jan 15.

## Risks

- Art direction (top risk): if it reads as a pretty album, it loses. Mitigation:
  authored composition, procedural unique plants, seasons as mechanic, motion.
- Gen 3 newness: docs/tooling young. Mitigation: local-first architecture; deploy
  early (day 3, not deadline week); Gen 2 fallback only if Gen 3 blocks.
- Privacy: family media is sensitive. Demo uses synthetic seed data only; NO real family media in demo/screenshots/video/public material (Wen, Dec 15) — synthetic/stock/demo-only media, fictional seed family. Data deletable, owner-only.
