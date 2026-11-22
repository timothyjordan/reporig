# Landing Page and Demo Video Runbook

The `reporig.dev` static landing page lives in `site/` (Astro, deployed on Cloudflare Pages from `site/` with build command `npm run build` and output directory `dist`).

## When to re-record the hero demo video

Coding agents working in this repository must check whether a change alters what a developer sees when rigging a repository:

1. Changes to `/reporig` onboarding stages, questionnaire prompts, or default recommendations (`skills/reporig/SKILL.md`).
2. Changes to `cli.mjs inspect`, `preset`, or `apply` output formatting (`skills/reporig/scripts/`).
3. Changes to default curated spines, craft packs, SDLC presets, or the generated `.agents/` file layout.

When a pull request or release includes any of those changes, proactively notify the user and offer to help them run `./site/scripts/record-demo.sh` locally on their machine and commit the refreshed media files (`site/public/media/demo.webm`, `site/public/media/demo.mp4`, and `site/public/media/demo-poster.png`). Committing and pushing those files triggers a Cloudflare Pages rebuild automatically.

## Local commands

### Develop and build the landing page

```bash
cd site
npm install
npm run dev
npm run build
npm run preview
```

### Record the hero demo video

Interactive recording in a disposable temporary repo (default, uses `asciinema`, `agg`, and `ffmpeg`):

```bash
./site/scripts/record-demo.sh --mode live
```

Pass `--local-source` when recording unreleased changes or while testing against a local checkout:

```bash
./site/scripts/record-demo.sh --mode live --local-source
```

Fast deterministic offline CLI demo (uses Charm `vhs` and `ffmpeg`):

```bash
./site/scripts/record-demo.sh --mode cli
```

After previewing the output in `site/public/media/`, commit and push to trigger Cloudflare Pages deployment:

```bash
git add site/public/media/demo.webm site/public/media/demo.mp4 site/public/media/demo-poster.png
git commit -m "chore(site): refresh hero setup demo video"
```

## Pre-launch password gate (Cloudflare Workers and Pages)

`site/worker.js` (with `site/wrangler.jsonc` `"run_worker_first": true` on Cloudflare Workers Static Assets) and `site/functions/_middleware.js` (on Cloudflare Pages) gate every request behind a styled password prompt whenever `SITE_PASSWORD` is configured:

1. **Set Root directory on both Production and Previews:** In Cloudflare Dashboard -> **Workers & Pages** -> **`reporig`** -> **Settings** -> **Build**, confirm **Root directory** is set to `site` on both **Production** and **Previews Base** (otherwise PR preview builds run from `/` and fail with `Missing script: "build"`).
2. **Enable or rotate the password:** Under **Settings** -> **Variables and Secrets**, add a secret named `SITE_PASSWORD` on both **Production** and **Previews Base** (on Cloudflare Pages, also set **Settings -> Runtime -> Fail closed** and redeploy).
3. **Remove at launch:** Delete `SITE_PASSWORD` from **Variables and Secrets** (redeploy if using Cloudflare Pages), and optionally remove `site/worker.js`, `site/functions/_middleware.js`, and the `"main"` / `"run_worker_first"` fields in `site/wrangler.jsonc` so static assets bypass Worker invocations entirely.
