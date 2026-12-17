# Memory Garden — Amplify Deploy Runbook (guided session, ~15 minutes)

For Wen, with Mila guiding one step at a time. Everything below was verified
against the official AWS Amplify (Gen 3) docs on 2026-12-15. Commands are
`aws amplifygen3 …` — **not** the Gen 2 `npm create amplify` / `ampx sandbox`.

Official references:

- Getting started: https://docs.aws.amazon.com/amplify/latest/userguide/getting-started.html
- Full-stack tutorial: https://docs.aws.amazon.com/amplify/latest/userguide/getting-started-tutorial-fullstack.html
- `amplify.jsonc` reference: https://docs.aws.amazon.com/amplify/latest/userguide/yml-specification-syntax.html
- CLI reference: https://docs.aws.amazon.com/cli/latest/reference/amplifygen3/deploy.html

## What you will end up with

- A live **preview** URL (`https://preview-xxxx--memory-garden.amplify.app`)
  and then a **production** URL (`https://memory-garden.amplify.app`, or with
  a random suffix if the name is taken — always use the URL the deploy prints).
- A backend per environment: managed Postgres + email/password sign-in
  (managed Better Auth) + PostgREST-compatible Data API, with
  `migrations/20261216000001_init.sql` applied (gardens / memories / waterings, RLS
  owner-only via `auth.uid()`).
- The deployed site shows the fictional demo garden immediately. The Data API
  client (`AmplifyMemoryStore`) is still an honest stub, so the UI falls back
  to the local demo garden until that client is implemented — no fake sync.

## Cost notes (read before deploying)

- Amplify **Basic plan is $0/month** and Amplify never bills on Basic: when a
  monthly allowance runs out, that resource **pauses** until the next month
  instead of charging you. Allowances include 2 backends, 1 GB database
  storage per backend, 100 GB data transfer.
- A Basic backend with **no usage for 7 days pauses**; resume it with
  `aws amplifygen3 backend resume` before judging/demoing. A request alone
  does not resume it, and deploying to a paused backend stops immediately.
- **Other AWS services bill at their normal rates** on top of the plan —
  notably S3 and Bedrock if/when we connect those integrations. We do not
  connect them in this session.
- `amplify.jsonc` keeps `maxBackendCapacityUnits: 1` and
  `backupRetentionDays: 1` (Basic limits). Higher values fail the deployment.
- Cleanup is one command (Step 8) and is permanent — only run it when sure.

## Prerequisites

- AWS account with Amplify permissions; root user MFA on; use an admin IAM
  user/role for daily work, not root.
- AWS CLI v2 latest (≥ 2.43, includes `aws amplifygen3`).
- Node.js 24+ recommended by current docs (22.12+ minimum in some guides),
  npm 10+.
- Docker or Finch **only** if you want the local backend (`local run`).
  Not required to deploy.

## Step 0 — Check the toolchain (2 min, no AWS changes)

```bash
aws --version            # expect aws-cli/2.43.x or later
aws amplifygen3 help     # expect create / deploy / local … listed
node --version           # expect v24.x (v22.12+ minimum)
```

If `amplifygen3` is missing, update the CLI (`aws update` on CLI ≥ 2.36, or
reinstall from the AWS CLI guide), then re-check. Nothing is created in AWS
by these commands.

## Step 1 — Sign in (you type credentials; Mila never sees them)

```bash
aws login                          # opens browser, Console credentials
# or: aws sso login                # IAM Identity Center
aws sts get-caller-identity        # confirm account + ARN look right
```

Stop and check the account ID is the one you intend. Deploying creates real
resources in this account.

## Step 2 — (Optional but recommended) Local backend smoke test

Only if Docker/Finch is running. This creates **local files only**:

```bash
cd ~/workspace/memory-garden
aws amplifygen3 local init --type fullstack
```

⚠️ `local init` **rewrites `amplify.jsonc`** and drops comments and
top-level keys such as `spa_fallback`. Afterwards:

1. `git diff amplify.jsonc` — review what changed.
2. Re-add `"spa_fallback": "/index.html"` at the top level.
3. Keep `backend.database` at Basic limits (1 / 1) and
   `backend.auth.emailAndPassword.enabled: true`.
4. It also installs `@aws-amplifygen3/backend-client-js` (+ auth/postgrest/db
   packages) and scaffolds `.secrets/` + `amplify.local.json` (both already
   gitignored). Commit the `package.json` / lockfile change.

Then:

```bash
aws amplifygen3 local run    # Postgres + auth + Data API + dev server
# open the printed Local URL, check the garden renders
aws amplifygen3 local stop   # stops backend, keeps local data
```

If Docker is unavailable, skip this step — deploy does not need it. The
migration was written to the official tutorial's pattern (`auth.uid()`,
`authenticated` role, explicit grants), but it has not yet run against a
real Postgres; the preview deploy is the first true test, and a failed
migration rolls back while the last good version keeps serving.

## Step 3 — Deploy to preview (first real AWS resources)

```bash
cd ~/workspace/memory-garden
npm test && npm run build    # local gate: must be green before deploying
aws amplifygen3 deploy       # preview is the default environment
```

What happens: first deploy creates the app + IAM roles + backend, builds in
the cloud from `amplify.jsonc` (`npm ci`, `npm run build`, `dist`), applies
`migrations/` to the preview backend branch, then prints a `Visit:` URL and
checks the URL and backend `/health` answer.

Check together:

- [ ] Preview URL loads, spring demo garden renders, plants clickable.
- [ ] Season scrubber + language toggle work; mobile width looks right.
- [ ] Deploy output says backend READY and lists migration `20261216000001_init.sql`.

If the build fails, read the build log link the CLI prints before retrying;
do not keep redeploying blindly.

## Step 4 — Deploy to production

```bash
aws amplifygen3 deploy --env production
```

Production has its **own database and users**; preview data does not carry
over. Use the printed production URL for the hackathon submission, and
re-check the same list as Step 3.

## Step 5 — Connect GitHub (after Wen confirms public repo)

Once the repo is public and pushed:

```bash
aws amplifygen3 app edit --git . --git-branch main
```

Then pushes deploy automatically (main → production, other branches / PRs →
preview). Commit `amplify.jsonc` and `migrations/` — they are the source of
truth. Note: a Git-push deployment does not add a backend by itself; ours
already exists from Step 3/4, so this is fine.

## Step 6 — Later integrations (not this session)

- **S3 media / Bedrock captions:** `aws amplifygen3 integration connect s3 …`
  / `… connect bedrock …` register **existing** resources (the command never
  creates them) and expose variables (`BUCKET_NAME`, `BEDROCK_MODEL_ID`) to
  **server code only**. This static Vite SPA has no server runtime yet, so
  wiring `AmplifyMediaStore` / `BedrockCaptionService` needs a server
  endpoint design first. Both bill at normal AWS rates when used.
- **Data API client:** implement `AmplifyMemoryStore` with
  `@aws-amplifygen3/backend-client-js`
  (`createClient(backendUrl, publishableKey)`), sign-in UI, then remove the
  UI demo fallback. Config already flows via `src/lib/backendConfig.ts`.

## Rollback

- **Site:** rollback is one step in the Amplify console (Deployments) to any
  of the last 50 deployments, no rebuild. It does **not** undo database
  changes — undo schema changes with a new migration (Basic has no
  point-in-time restore).
- **Bad migration:** deployment rolls the migration back and the last good
  version keeps serving; fix the SQL and redeploy.

## Step 7 — Before judging / demo day

```bash
aws amplifygen3 backend resume   # in case the 7-day Basic pause kicked in
```

Then open the production URL once yourself. Do this the day before the
deadline, not the morning of.

## Step 8 — Cleanup (permanent, only when truly done)

```bash
aws amplifygen3 app delete --app memory-garden --yes
```

Deletes the app, both environments, backend, databases, backups, and users.
Integrations are separate: `aws amplifygen3 integration delete --name <name>`.
