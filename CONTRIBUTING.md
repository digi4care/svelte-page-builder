# Contributing to svelte-page-builder

Thanks for contributing! This guide covers local setup, the checks used in CI, and how to prepare a pull request.

## Prerequisites

- **Bun** — this repository standardizes on Bun (`bun@1.4.5` in `package.json`). Keep `bun.lock` in sync by using the frozen lockfile when installing.
- **Node.js** — `>=22.22.1` (or `>=24.11`) is required for the Vite+ `vp staged` pre-commit hook, along with Git `>=2.32`. The published package does not declare a Node `engines` floor; CI test and publish jobs pin Node `22.22.1` with Bun.
- **Docker** — a running Docker daemon is required to run the Playwright end-to-end suite via Testcontainers (see [End-to-end tests](#end-to-end-tests)). Chromium runs inside the container, so no browser needs to be installed on the host.

## Getting started

1. Create a topic branch from the latest `main`.
2. Install dependencies:
   ```sh
   bun install --frozen-lockfile
   ```
   This also runs the `prepare` script (`vp config && svelte-kit sync`) to configure Vite+ hooks and generate SvelteKit types.
3. Start the SvelteKit playground at `http://localhost:5173`:
   ```sh
   bun run dev
   ```

If setup or tool behavior looks wrong, run `vp env doctor` and include its output when asking for help.

## Project layout

Library source lives in `src/lib/` and is built into `dist/`:

- `src/lib/core/` — config creation/merging, document validation, tree commands, slot rules, and spacing.
- `src/lib/editor/` — `EditorController`, undo/redo history, and save payloads.
- `src/lib/components/` — Studio editor UI (`PageBuilder`, `Palette`, `Inspector`).
- `src/lib/fields/` — built-in field types and custom field rendering.
- `src/lib/builtins/` — built-in blocks (`Section`, `Text`, `Heading`, `Button`, `Image`, `Columns`).
- `src/lib/runtime/` — SSR-safe `PageRenderer` and rendering context (`svelte-page-builder/runtime`).
- `src/lib/dnd/` — drag-and-drop integration (`@horuse/svelte-dnd`).
- `src/routes/` — SvelteKit playground app used for development and E2E tests.
- `tests/e2e/` — Playwright end-to-end tests (`editor.spec.ts`).
- `tests/smoke/` and `tests/package-smoke/` — public API and packed-tarball smoke checks.
- `examples/` — runnable SvelteKit SSR and Vite CSR integrations that use the published `svelte-page-builder@^0.0.1` package.

### Architectural guardrails

- **Keep the package stateless.** Persistence, auth, upload transport, and draft/published versioning belong to the host application via `onsave` and `upload`.
- **Keep `/runtime` isomorphic.** `svelte-page-builder/runtime` must not import browser-only APIs or editor/DnD code; published pages render under SSR, SSG, and CSR.
- **Validate tree changes through core commands.** Drag-and-drop must respect slot rules (`accepts`) and must not push history entries for drag previews.

## Code style

Formatting and linting are configured in `vite.config.ts` and run through Vite+ (`vp`):

- Tabs for indentation, single quotes, no trailing commas, print width `100`.
- Tailwind CSS classes are sorted automatically against `src/routes/layout.css`.
- Linting uses Oxlint with TypeScript, Unicorn, Vitest, and Svelte plugins.
- Import test APIs from `vite-plus/test`, not from `vitest` directly.
- Prefer Svelte 5 runes (`$state`, `$props`, `$derived`) and snippets in components.

## Checks and tests

| Command              | What it runs                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `bun run check`      | `svelte-kit sync` + `svelte-check` type checking                                              |
| `bun run test`       | Unit + SSR tests via Vitest (`browser` project in `jsdom`, `ssr` project in Node)             |
| `bun run test:e2e`   | Playwright E2E tests in a Docker container via Testcontainers (`scripts/run-e2e.ts`)          |
| `bun run test:watch` | Unit/SSR tests in watch mode                                                                  |
| `bun run lint`       | Format check (`vp fmt --check .`) and lint (`vp lint .`)                                      |
| `bun run format`     | Format files in place (`vp fmt .`)                                                            |
| `bun run prepack`    | Build `dist/` with `svelte-package` and verify package entry points with `publint --pack bun` |
| `bun run validate`   | `test` + `check` + `lint` + `prepack`                                                         |

Unit and SSR test files live alongside the source in `src/lib/`:

- `*.test.ts` runs in the `browser` project (`jsdom` + Testing Library).
- `*.ssr.test.ts` runs in the `ssr` project (`node` environment).

To verify the contents of the packed npm tarball, run `bun run prepack` followed by `node tests/package-smoke/smoke.mjs`.

### Pre-commit hook

Commits run `.vite-hooks/pre-commit`, which invokes `vp staged`:

- Every staged file is checked and auto-fixed with `vp check --fix`.
- Staged JS/TS/Svelte files are checked for dead code and unused exports with Fallow (`bunx --no-install fallow dead-code --unused-exports --fail-on-issues`, passing each staged file via `--file`).

Run `bun run validate` before opening a pull request to catch issues before CI does.

## End-to-end tests

Install dependencies (`bun install --frozen-lockfile`), make sure Docker is running, and run from the repository root:

```sh
bun run test:e2e
```

This command runs `scripts/run-e2e.ts`, which uses Testcontainers to build (and cache in Docker) the image from `Dockerfile.e2e` and starts a container. The image is based on the pinned Playwright image (`mcr.microsoft.com/playwright:v1.66.0-noble`, matching `@playwright/test` `1.66.0`) with Bun `1.4.5` and dependencies installed via `bun install --frozen-lockfile`.

Inside the container, Playwright builds the app, serves it with `vite preview` on port `4173`, and runs the Chromium tests against it — no host Chromium installation or host/container port mapping is needed. The runner streams Playwright's output, returns its exit code, and stops and removes the container afterward; Docker keeps the built image cached for subsequent runs.

CI (`.github/workflows/test.yml`) runs this same `bun run test:e2e` command on Ubuntu with Node `22.22.1` and Bun `1.4.5`.

## Continuous integration

`.github/workflows/test.yml` runs on every pull request targeting `main` and on pushes to `main`:

1. `bun install --frozen-lockfile` (Node `22.22.1` + Bun)
2. `bun run check`
3. `bun run test`
4. `bun run prepack`
5. `bun run test:e2e` (Playwright in Docker via Testcontainers)

## Submitting a pull request

- Keep each pull request focused on one bug fix or feature.
- Add or update tests for behavior changes (`*.test.ts`, `*.ssr.test.ts`, and `tests/e2e/`).
- Update `README.md` or `examples/` when public APIs or usage change.
- Write clear, descriptive commit messages; no commit-message convention is currently enforced.
- Describe what changed and why, and note any checks you could not run locally.
- Leave package version bumps and release tags to the maintainers.
