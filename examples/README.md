# Examples

Two runnable integrations of `svelte-page-builder`. Both consume the published `svelte-page-builder@^0.0.1` package from npm, so there is no need to build the local root package first. Each example is a standalone Bun 1.4.5 project with its own Bun lockfile.

## ssr — SvelteKit (SSR / SSG)

Server-rendered landing page. The document's bound data queries are resolved in `+page.server.ts`, so the HTML ships with real data. Add `export const prerender = true` to make it static (SSG).

```sh
cd examples/ssr
bun install --frozen-lockfile
bun run dev                            # http://localhost:5173
bun run build && node build/index.js   # http://localhost:3000
```

Key files:

- `src/routes/+page.server.ts` — `collectQueryKeys` + `resolveQueries` on the server.
- `src/routes/+page.svelte` — renders `PageRenderer` from `svelte-page-builder/runtime`.
- `src/lib/landing.ts` — shared config + seed document.

## csr — Vite SPA (client-only)

A fully client-side editor. Mounts `PageBuilder` for editing and `PageRenderer` for live preview, and persists saves to `localStorage` as a stand-in backend (the package stays stateless).

```sh
cd examples/csr
bun install --frozen-lockfile
bun run build   # production build
bun run dev     # http://localhost:5173
```

Key files:

- `src/App.svelte` — `PageBuilder` + `PageRenderer`, query resolution in `$effect`, `onsave` → `localStorage`.
- `src/main.ts` — mounts the app and imports `svelte-page-builder/styles.css`.
