# svelte-page-builder

A Svelte 5 page builder. Compose pages from prebuilt or custom components in a drag-and-drop Studio editor, then render the resulting document anywhere — SSR, SSG, or CSR.

- **Svelte-native** — runes, snippets, and context, not a React port.
- **Extensible** — ship the built-ins, register your own components and custom fields.
- **Stateless** — the package prepares a validated document; your app owns persistence, auth, upload transport, and versioning.
- **Isomorphic runtime** — the renderer uses no browser-only APIs, so published pages work under SSR/SSG/CSR. The editor is client-only.

## Install

```sh
npm install svelte-page-builder   # peer dep: svelte@^5
```

Import the stylesheet once in your app (the editor and runtime both need it):

```ts
import 'svelte-page-builder/styles.css';
```

Drag-and-drop uses [`@horuse/svelte-dnd`](https://www.npmjs.com/package/@horuse/svelte-dnd); icons use `lucide-svelte`. Both are bundled as dependencies.

## Two entry points

| Import                        | Use for                                   | Environment                    |
| ----------------------------- | ----------------------------------------- | ------------------------------ |
| `svelte-page-builder`         | The Studio editor + config/types/commands | Client (editor is interactive) |
| `svelte-page-builder/runtime` | Rendering a saved document                | SSR / SSG / CSR                |

Import the editor only in client code. Import `/runtime` on the server to render published pages without pulling in editor/DnD code.

## Quick start

### 1. Create a config

```ts
import { createBuilderConfig, builtInComponents } from 'svelte-page-builder';
import Callout from './Callout.svelte';

export const config = createBuilderConfig({
	components: {
		...builtInComponents,
		Callout: {
			label: 'Callout',
			category: 'Content',
			component: Callout,
			defaultProps: { title: 'Heads up', body: '' },
			fields: {
				title: { type: 'text', label: 'Title' },
				body: { type: 'textarea', label: 'Body' }
			}
		}
	}
});
```

### 2. Mount the editor

```svelte
<script lang="ts">
	import { PageBuilder, type SavePayload } from 'svelte-page-builder';
	import { config } from './config';

	let document = $state({ version: 1 as const, root: [] });

	async function onsave(payload: SavePayload) {
		// payload.document — validated BuilderDocument
		// payload.status   — 'draft' | 'published'
		// payload.warnings — ComponentWarning[]
		await fetch('/api/pages', {
			method: 'POST',
			body: JSON.stringify(payload)
		});
	}

	async function upload(file: File) {
		const body = new FormData();
		body.set('file', file);
		const res = await fetch('/api/upload', { method: 'POST', body });
		const { url } = await res.json();
		return { url, alt: file.name };
	}
</script>

<PageBuilder {config} bind:document title="Home page" {onsave} {upload} />
```

### 3. Render the saved document

```svelte
<script lang="ts">
	import { PageRenderer } from 'svelte-page-builder/runtime';
	import { config } from './config';

	let { document } = $props();
</script>

<PageRenderer {config} {document} />
```

`PageRenderer` renders server-side. In SvelteKit, load the document in `+page.server.ts` and pass it to a page that renders `PageRenderer` — the markup is produced during SSR/prerender.

## Custom components

Any Svelte component can be a block. Register it with a definition:

```ts
{
	label: 'Pricing card',
	category: 'Content',        // groups it in the palette
	component: PricingCard,
	defaultProps: { plan: 'Pro', price: 29 },
	fields: {
		plan: { type: 'text', label: 'Plan' },
		price: { type: 'number', label: 'Price' }
	},
	slots: { features: { label: 'Features' } } // optional named slots
}
```

Components receive their props plus a `builder` context. Render named slots with `builder.Slot`:

```svelte
<script lang="ts">
	import type { BuilderRenderContext } from 'svelte-page-builder';
	let { plan, price, builder }: { plan: string; price: number; builder?: BuilderRenderContext } =
		$props();
	const Slot = $derived(builder?.Slot);
</script>

<article class="card">
	<h3>{plan}</h3>
	<p>${price}/mo</p>
	{#if Slot}<Slot name="features" />{/if}
</article>
```

Slots accept nested components in the editor. Restrict what a slot accepts with `slots: { features: { accepts: ['Text', 'Button'] } }`.

## Custom fields

Built-in field types: `text`, `textarea`, `number`, `boolean`, `select`, `radio`, `color`, `image`. Add your own with a `custom:` type and a field component:

```ts
export const config = createBuilderConfig({
	fields: {
		'custom:icon': IconField // a Svelte component
	},
	components: {
		Badge: {
			label: 'Badge',
			component: Badge,
			defaultProps: { icon: 'star' },
			fields: { icon: { type: 'custom:icon', label: 'Icon' } }
		}
	}
});
```

A custom field component receives `{ id, value, onchange, readOnly }` and calls `onchange(next)` to update the prop.

## Layout & spacing

Every block exposes `margin`, `padding`, and `gap` in the inspector. These reserved props are applied as inline styles by the renderer, so they work identically in the editor and in the published page.

## Merging configs

Compose configs (e.g. a base plus feature packs) with `mergeBuilderConfig`. Component/field key collisions throw unless you opt in:

```ts
import { mergeBuilderConfig } from 'svelte-page-builder';

const config = mergeBuilderConfig(base, extra, { allowOverrides: true });
```

## Save & publish

`onsave` is the single save mechanism.

- **Save draft** → `onsave({ document, status: 'draft', warnings })`.
- **Publish** → `onsave({ document, status: 'published', warnings })`.

Publish is **blocked** when the document references components missing from the config (`warnings` with `code: 'unavailable-components'`). Override with `allowPublishWithWarnings`:

```svelte
<PageBuilder {config} bind:document {onsave} allowPublishWithWarnings />
```

Draft/published status lives in your storage and in the `SavePayload` — never inside the `BuilderDocument` JSON. That keeps the document a pure content tree.

You can also scan or validate a document yourself:

```ts
import { scanComponents, validateDocument } from 'svelte-page-builder';

const warnings = scanComponents(document, config);
const result = validateDocument(document, config);
```

## Upload

`upload?: (file: File) => Promise<{ url: string; alt?: string }>` is threaded to every `image` field. The package never persists files itself — your handler owns the transport and returns a URL. While uploading, the field shows progress; on failure it surfaces the error and keeps the previous value.

## Drag and drop

- Reorder blocks at the root and inside any declared slot.
- Insert from the palette into the root or a slot's **+ Add block** menu.
- Move blocks across slots.

All drops are re-validated by the core tree commands — the drag layer never bypasses slot rules, and drag previews never record history.

## Editing programmatically

The editor state is an `EditorController` (from `createEditor`). Tree commands are also exported as pure functions for headless use:

```ts
import {
	insertNode,
	moveNode,
	deleteNode,
	updateNodeProps,
	duplicateNode
} from 'svelte-page-builder';
```

Each returns a `CommandResult` with either the next document or a `BuilderCommandError`.

## Document shape

```ts
interface BuilderDocument {
	version: 1;
	root: BuilderNode[];
}

interface BuilderNode {
	id: string;
	type: string; // a registered component key
	props: Record<string, unknown>; // includes reserved margin/padding/gap
	slots?: Record<string, BuilderNode[]>;
}
```

## Development

```sh
bun install
bun run dev          # playground at http://localhost:5173
bun run test         # unit + SSR (vitest projects: browser, ssr)
bun run test:e2e     # Playwright
bun run check        # svelte-check
bun run prepack      # svelte-package + publint
```

## License

MIT
