# Photos Sit in a Camera Roll. Memories Should Grow Somewhere.

*AWS Amplify Your Ideas — Personal Expression. Live app:
https://memory-garden-p2wgh3.amplify.app. Code:
https://github.com/sunwen1983/memory-garden. Demo video: [video link TBD].
All demo media in screenshots and video is fictional (the Maple Creek demo
family); no real family photos, voices, or names are used.*

Last week I recorded a voice memo in the driveway: "玛雅今天第一次自己骑车" —
Maya rode her bike by herself for the first time today. I said it in Chinese,
the way I talk to her. Then the memo went where all our family memories go:
into a camera roll with eleven thousand photos, sorted by date, searchable by
nobody, visited by no one.

I spent fourteen years as a landscape architect before I became a software
engineer. In that life I learned that people don't remember places as lists.
They remember the path, the season, the tree that was small when they planted
it and taller than the house a decade later. So I built the place my family's
memories deserved: a garden.

## Place, growth, season — mechanics, not decoration

In Memory Garden, every memory is planted. A photo becomes a flowering shrub,
its bloom color drawn from the photo itself. A voice memo becomes tall grass
with seed heads that sway — tap it, and you hear the voice. A note becomes an
herb cluster with a wooden botanical stake. A milestone becomes a tree in the
grove, and only in the grove: I authored sixteen planting anchors across
path, beds, grove, and pond, the way I'd stake out a real planting plan, so
composition is designed rather than scattered.

Memories grow through real time in five stages — sprout, seedling, blooming,
mature, evergreen — and watering a memory with a new note helps it along.
The whole scene re-renders by season, and you can scrub spring to winter to
watch the same garden change. Every year, within a week of its planting
anniversary, a memory blooms again. My daughter is six. One day she can walk
this garden and hear her father's voice from the year she learned to ride a
bike.

The art direction is a feature, not a skin. I wanted a children's picture
book, then pushed further: watercolor on cold-press paper. The Canvas
renderer layers translucent washes with bleeding edges, dry-brush foliage,
and pigment that granulates into the valleys of a seeded paper substrate.
Cloud tops, sun, and water sparkle are reserved paper-white, never painted
white. Each plant is generated from its memory's seed, so every memory has a
unique, stable silhouette — no two shrubs alike, the way no two memories are.

## Building on AWS Amplify

I built this on the current AWS Amplify — the Gen 3 service that puts
hosting, a Postgres database, and sign-in in one account, driven by
`aws amplifygen3` in AWS CLI 2.43+. (Not the Gen 2 `ampx` flow; the docs are
explicit about that distinction, and so was I, after one false start.)

The app is Vite + React + TypeScript, local-first by design: the fictional
demo garden runs offline with no account, which made art iteration fast.
Cloud sits behind four seams — `AuthService`, `MemoryStore`, `MediaStore`,
`CaptionService` — so swapping local adapters for Amplify ones is a config
change, not a rewrite. Amplify injects `AMPLIFY_BACKEND_URL` and
`AMPLIFY_BACKEND_PUBLISHABLE_KEY` into each deployment; for a Vite app you
inline them into browser code with a `define` block in `vite.config.ts`,
which is exactly the pattern the framework docs prescribe. A small
`resolveBackendConfig()` decides: config present, use the backend seam;
absent, run the local demo garden.

`amplify.jsonc` declares the Vite build, an SPA fallback, email/password
sign-in, and the backend database pinned to Basic-plan limits (one capacity
unit, one backup day — values above your plan fail the deployment, a detail
the configuration reference states plainly and I appreciated). The schema
lives in `migrations/20261216000001_init.sql`: gardens, memories, and waterings, with
row-level security doing the real privacy work. Policies target the
`authenticated` role and compare `auth.uid()` against the garden owner
through the whole tree, so the public publishable key can never read another
family's garden. Anonymous callers get no grants at all.

Deployment is the part that sold me: `aws amplifygen3 deploy` to preview,
check the printed URL, then `aws amplifygen3 deploy --env production`.
Preview and production have separate databases and users, migrations apply
before the site goes live, and a failed migration rolls back while the last
good version keeps serving.

**Running cost:** Memory Garden runs on the AWS Amplify Basic plan at
**$0/month** — when a monthly allowance runs out, the resource pauses instead
of billing, so there are no surprise charges. (One operational note I wrote
into my runbook: a Basic backend unused for seven days pauses automatically, so
resume it before demo day.)

Honest status, because building on a weeks-old platform deserves it: email and
password sign-in/sign-up, session restore, and garden/memory/watering CRUD are
wired to the Amplify Gen 3 backend via `@aws-amplifygen3/backend-client-js`.
Signed-out visitors keep the fictional Maple Creek demo garden locally, and
signing in switches straight to your private RLS-protected Postgres garden
(starting empty, never seeded with demo rows). S3 media uploads and Bedrock
transcription/captioning are still on the roadmap: those integrations expose
their variables to server code only, and this static SPA has no server runtime
yet — so `AmplifyMediaStore` and `BedrockCaptionService` stay honest stubs that
throw "not wired yet" while photos and voice clips remain local in this
preview.

## The bilingual layer

I didn't add bilingual support to check a localization box. In a bilingual
household, memory already lives across two languages: Grandma Mei speaks
Chinese into a voice memo after a summer rain, while my daughter grows up
reading mostly in English. When Maya taps that same plant years from now, I
want her to see Grandma's Chinese words first, with a quiet English
translation resting underneath — nothing erased, nobody left outside the
doorway. Every memory carries both captions in the data model; the garden
opens in English and keeps the toggle tucked in the corner, because
translation here isn't a headline feature. It is simply a way of taking care
of two generations standing in front of the same plant.

## What I learned, and what's next

Art direction is product direction: three rounds — cartoon, picture book,
watercolor paper — each changed what the app felt like it was for. Procedural
generation from per-memory seeds gave uniqueness for free. And local-first
seams let a hackathon demo stay honest about what is cloud and what is not.

Next: add a server endpoint for S3 presigned media uploads and Bedrock
transcription with bilingual summaries, family invites with shared plots, and
anniversary notifications. After the hackathon I plan to keep growing Memory
Garden as its own product — gardens should not be demos. They should be kept.
