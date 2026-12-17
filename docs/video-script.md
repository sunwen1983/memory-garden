# Memory Garden — Demo Video Script (< 3 minutes)

Rules: Wen on camera for narration beats marked **[WEN]**; screen capture of
the fictional Maple Creek demo garden only — no real family photos, voices,
or names. Garden opens in spring + English. Record at 1080p, garden full
screen, cursor visible. Target runtime 2:30–2:50.

## Shot list + narration

### 0:00–0:15 — Hook [WEN on camera, then cut to garden]

> "Photos sit in a camera roll. Memories should grow somewhere. I'm Wen —
> fourteen years a landscape architect, now a software engineer — and this
> is Memory Garden."

Screen: spring garden full frame, petals drifting. Hold 3 seconds before
moving the cursor. Let the watercolor paper texture register.

### 0:15–0:45 — The garden and its mechanics [screen]

> "Every memory here is planted. A photo becomes a flowering shrub — its
> bloom color comes from the photo itself. A voice memo becomes tall grass
> that sways. A milestone becomes a tree in the grove. Sixteen authored
> planting spots — path, beds, grove, pond — composed like a real planting
> plan, not scattered icons."

Screen: slow pan/hover across beds → path → grove trees → pond. Click one
photo shrub; detail panel opens with caption and growth stage.

### 0:45–1:10 — Plant something live [screen]

> "Planting takes ten seconds. Pick a spot, add a photo or a voice memo,
> and a sprout appears — generated from this memory's own seed, so no two
> plants in any garden are alike."

Screen: open Plant modal, choose a bed anchor, plant a demo note
("First tomato of the season" / 院子里第一个番茄）, sprout pops in. Then
water it once; show the ripple and stage advance.

### 1:10–1:35 — Seasons and anniversary [screen]

> "Memories grow through real seasons. Scrub the year — spring, summer,
> autumn, winter — same garden, watercolor washes re-tuned each season.
> And every year, on its anniversary, a memory blooms again."

Screen: season scrubber spring → summer → autumn → winter (linger on winter
blue shadows + warm cottage window), back to spring. Point at the
anniversary-bloom glow on the tree.

### 1:35–1:45 — The bilingual beat (10 seconds) [screen]

> "Grandma Mei left this voice memo in Chinese, after a summer rain. Her
> granddaughter reads English. Same plant — her words first, translation
> resting underneath."

Screen: click the tall-grass cicada plant by the pond. Detail panel shows
Chinese transcript first, English translation below. Hold the full 10
seconds; do not rush this shot.

### 1:45–2:20 — Built on Amplify [screen: terminal + config, brief]

> "Under the watercolor, it's AWS Amplify. `amplify.jsonc` declares the
> Vite build, sign-in, and a Postgres backend. One SQL migration creates
> gardens, memories, and waterings, with row-level security so each family
> sees only its own garden — the publishable key is public, the policies do
> the protecting. Deploy to preview, check it, deploy to production."

Screen: quick cuts — `amplify.jsonc`, migration RLS policy lines, terminal
`aws amplifygen3 deploy` → preview URL, then production URL loading the
garden. Keep each cut ≤ 4 seconds. (Record after deploy; if deploy slips,
show local run + config and say "preview" honestly — do not fake a URL.)

### 2:20–2:45 — Close [WEN on camera, garden behind/beside]

> "My daughter is six. One day she'll walk this garden and hear voices from
> the year she learned to ride a bike — in both her languages. Gardens
> shouldn't be demos. They should be kept. This is Memory Garden, built for
> the AWS Amplify Your Ideas Competition."

Screen: end card — live URL (`https://memory-garden-p2wgh3.amplify.app`) + repo
URL (`https://github.com/sunwen1983/memory-garden`), "Demo garden data is
fictional" small print.

## Recording checklist

- [ ] Production URL live and backend resumed (`aws amplifygen3 backend resume`)
- [ ] Demo garden reset to seed state before recording
- [ ] Browser zoom 100%, notifications off, bookmarks bar hidden
- [ ] Mic check; narration lines above are the script, natural delivery fine
- [ ] Export < 3:00, captions burned or uploaded
- [ ] YouTube description starts with `#AWSAmplifyCompetition` and includes the live URL `https://memory-garden-p2wgh3.amplify.app`
