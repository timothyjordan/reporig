# Landing Page and Hero Preview Runbook

The `reporig.dev` static landing page lives in `site/` (Astro, deployed on Cloudflare Workers Static Assets from `site/` with build command `npm run build` and output directory `dist`).

## When to update the hero terminal preview

The hero bezel on `reporig.dev` renders the static SVG screenshot at `site/public/media/demo-poster.svg` (no `<video>` element or playback controls). Coding agents working in this repository must check whether a change alters what a developer sees when rigging a repository:

1. Changes to `/reporig` onboarding stages, questionnaire prompts, or default recommendations (`skills/reporig/SKILL.md`).
2. Changes to `cli.mjs inspect`, `preset`, or `apply` output formatting (`skills/reporig/scripts/`).
3. Changes to default curated spines, craft packs, SDLC presets, or the generated `.agents/` file layout.

When a pull request or release includes any of those changes, update `site/public/media/demo-poster.svg` (or notify the user if visual sign-off is needed) so the hero preview stays accurate. Committing and pushing `site/public/media/demo-poster.svg` triggers a Cloudflare Workers Static Assets rebuild automatically.

## Local commands

### Develop and build the landing page

```bash
cd site
npm install
npm run dev
npm run build
npm run preview
```

### Optional: regenerate a local demo video

The live site does not render `<video>` or reference `demo.webm` / `demo.mp4`. Do not commit video files unless video playback is explicitly re-enabled in `site/src/components/Hero.astro`. The local recording helper `site/scripts/record-demo.sh` remains available as an optional utility if you want to regenerate an offline terminal capture:

- Interactive capture in a disposable temporary repo (`asciinema`, `agg`, and `ffmpeg`): `./site/scripts/record-demo.sh --mode live` (add `--local-source` for unreleased local changes).
- Deterministic offline CLI capture (`vhs` and `ffmpeg`): `./site/scripts/record-demo.sh --mode cli`.

## Deployment (Cloudflare Workers Static Assets)

`site/wrangler.jsonc` (used when building from `Root directory: site`) and root `wrangler.jsonc` (paired with root `package.json` `scripts.build` when Cloudflare Workers Builds runs non-production branch previews from `/`) configure static-assets-only delivery with no Worker script or password gate. Static files in `dist/` are served directly from Cloudflare's edge.
