# Repository instructions

- This repository contains `dsh-plotfig` (PlotFig), formerly `dsh-seedream`. Internal ids (`seedream` cordis id, tab ids, tool names, `/seedream`, the `$DSH_HOME/seedream` data directory) keep their old names so existing canvases and settings keep working. Do not publish, push or create a remote repository unless the user requests it.
- AI4Scholar bills single-image generation per image and layer tasks by delivered raster count and resolution, up to the confirmed reservation. Never retry billable requests automatically, and keep a result that arrives after the caller stopped waiting.
- Result URLs expire after 24 hours: download bytes immediately and serve only local files to the canvas.
- One canvas per Session. Tools take the Session from `exec.agent.id`; browser routes take it from the query and may reference canvas items and https URLs only, never local paths.
- Use the shared Ai4Scholar host login, falling back to `AI4SCHOLAR_API_KEY` only when no login is present. All authenticated drawing requests go to `https://ai4scholar.net`. Prompt generation and reference edits default to Seedream 5.5 and accept the models supported by the AI4Scholar drawing canvas. Layer splitting and specialized image operations use Seedream.
- Do not bump versions for routine fixes. Distinguish simulated UI checks from real API tests when reporting results.

- Follow [RELEASING.md](RELEASING.md) for versioning, release checks, and publication verification.

## Licensing

- Current AI4Scholar-authored releases use `AGPL-3.0-only`; commercial terms require a separate written agreement. Follow `LICENSING.md` and `COMMERCIAL-LICENSE.md`. Do not describe AGPL as prohibiting commercial use.
- Preserve earlier MIT grants, immutable historical releases, third-party copyright notices and per-asset provenance. Do not blanket-relicense third-party files.
- Keep package license metadata, bilingual README notices, Corresponding Source links and the npm legal-file allowlist consistent. Review dependency notices when runtime or bundled components change.
- A normal external pull request does not automatically grant commercial relicensing rights. Follow `CONTRIBUTING.md` before merging outside contributions.

## Shared account module

- `src/account/` is self-contained AGPL-3.0-only source shared by the three official plugins. Edit the canonical copy in `dsh-ai4scholar`, then run its `scripts/sync-account-module.mjs` and `--check`; each published package builds independently. Keep credentials in the host grant store, route authorization owner-only, and API origins isolated.
