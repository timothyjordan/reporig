# Design Spec: Automatic Project Key File Resolution for Bundled Linear CLI Fallback

Date: 2026-11-30

## Goal

Update the bundled Linear CLI fallback in `reporig` so remote Antigravity sessions can automatically discover a mounted project resource key file across all chats in a project, and so running `/reporig update` in existing repositories rolls out the updated shim, reference documentation, and `.gitignore` rules cleanly.

## Requirements

### 1. Canonical Key Filenames

Support two canonical filenames for mounted or staged Linear personal API keys:

1. `linear-key.txt` (recommended for Antigravity project file resources and macOS/web file pickers, which hide dotfiles).
2. `.linear-key` (dotfile convention matching `.env` and `.dev.vars`).

### 2. Key Resolution and `auth-key` in `skills/reporig/scripts/templates/linear-cli.mjs`

Extend `resolveApiKey(tokenPath)` to resolve credentials in this strict precedence order (first non-empty trimmed value wins, ignoring `ENOENT` on optional paths, never printing key contents):

1. `process.env.LINEAR_API_KEY`
2. `process.env.LINEAR_API_KEY_FILE`: when set and non-empty, read the file and throw a clear error if unreadable or empty.
3. `"$APP_DATA_DIR/linear-token"`, where `APP_DATA_DIR` is `process.env.ANTIGRAVITY_APP_DATA_DIR || path.join(os.homedir(), '.gemini', 'jetski')`.
4. Mounted or staged key files in order:
   1. `path.join(os.homedir(), 'upload', 'linear-key.txt')`
   2. `path.join(os.homedir(), 'upload', '.linear-key')`
   3. `path.join(os.homedir(), 'linear-key.txt')`
   4. `path.join(os.homedir(), '.linear-key')`
   5. `path.join(process.cwd(), 'linear-key.txt')`
   6. `path.join(process.cwd(), '.linear-key')`

Update `linear auth-key` to support three mutually exclusive input modes:

1. `--from-file <path>`: read and trim the key from the file (throw a clear error if unreadable or empty).
2. `--stdin`: read and trim the key from stdin (throw a clear error if empty).
3. Positional `<KEY>`: existing behavior preserved for backward compatibility.

Reject combinations of multiple input modes or missing input with a clear usage error. All modes verify viewer identity via `fetchViewer` and save `"$APP_DATA_DIR/linear-token"` with mode `0600` without printing raw key contents.

Update the missing-key error message and `--help` output to document `LINEAR_API_KEY`, `LINEAR_API_KEY_FILE`, mounted `linear-key.txt` / `.linear-key` files, and `linear auth-key --from-file <path>` / `--stdin`.

### 3. `.gitignore` Hygiene in `skills/reporig/scripts/upgrades.mjs` and `skills/reporig/scripts/cli.mjs`

Update `computeGitignoreUpdate(existingContent, cfg)` (keeping `cfg` optional for backward compatibility):

- Always enforce `.env*` followed by `!.env.example`.
- When `cfg?.providers?.issues?.includeCliFallback === true`, also ensure `linear-key.txt` and `.linear-key` are present in `.gitignore`, without duplicating entries already covered by exact or anchored/recursive matches (`linear-key.txt`, `/linear-key.txt`, `**/linear-key.txt`, `.linear-key`, `/.linear-key`, `**/.linear-key`).
- Pass `cfg` (`config`) to `computeGitignoreUpdate` in both `skills/reporig/scripts/cli.mjs` (`handleApply`, covering `apply` and `apply --dry-run`) and `skills/reporig/scripts/upgrades.mjs` (`detectManagedFilesDrift`), so `/reporig update` automatically flags `.gitignore`, `.agents/references/linear-cli.mjs`, and `.agents/references/linear-cli-shim.md` under `drift:managed-files` and updates all three.

### 4. Bootstrap Documentation in `skills/reporig/scripts/render-references.mjs`

Update `renderLinearCliShimMd(cfg)` so `.agents/references/linear-cli-shim.md`:

- Directs session bootstrap to check `$LINEAR_API_KEY`, `$LINEAR_API_KEY_FILE`, `"$APP_DATA_DIR/linear-token"`, and mounted project resource files (`linear-key.txt` or `.linear-key` in `<project_resources>`, `~/upload/`, `~/`, or repo root) before asking the user in chat.
- Prefers automatic key file resolution or `linear auth-key --from-file <path>` (or `--stdin`) instead of pasting raw keys into chat or passing them on the command line.
- Reminds agents never to print, copy into tracked paths, or commit key files.
- Documents adding `linear-key.txt` (recommended because file pickers hide dotfiles) or `.linear-key` as a private project resource to share Linear access across all chats in a project.
- Instructs agents to update any persistent saved `linear` skill (`save_skill` with `overwrite: true` or `~/.gemini/config/skills/linear/SKILL.md`) with the same auto-discovery rules.

### 5. Versioning, Dogfooding, and Tests

- Sync this repository's own dogfooded copies (`.agents/references/linear-cli.mjs`, `.agents/references/linear-cli-shim.md`, `.gitignore`, `.agents/skills/reporig/`) so `tests/skill-compliance.test.mjs` confirms zero pending drift.
- Version handling: confirm with the user whether to let `release-please` bump all 9 version surfaces from `0.1.3` to `0.1.4` on merge (since `drift:managed-files` already detects all three changed managed files unconditionally) or bump all 9 surfaces plus `.release-please-manifest.json` manually in this PR.
- Add unit tests in `tests/linear-cli.test.mjs`, `tests/upgrades.test.mjs`, and `tests/render-references.test.mjs` verifying all new behaviors as a black-box oracle.
