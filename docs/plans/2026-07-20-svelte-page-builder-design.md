# Svelte Page Builder — Design

**Date:** 2026-07-20  
**Status:** Approved  
**Repository:** `igun997/svelte-page-builder`

## 1. Goal

Build compact, embeddable visual page-builder package for Svelte 5. Product takes useful concepts from Puck—configuration-driven components, schema-driven fields, serializable data, editor/runtime separation, permissions-ready commands—but uses Svelte-native APIs rather than React compatibility layers.

Package ships useful prebuilt blocks and controls. Host projects can extend registry with custom Svelte components, custom field editors, categories, and controlled overrides without forking package.

## 2. Scope

### MVP includes

- `PageBuilder` visual editor
- `PageRenderer` production renderer
- Typed component registry
- Built-in blocks: Heading, Text, Button, Image, Section, Columns
- Nested named slots
- Built-in fields: text, textarea, number, select, radio, boolean, color
- Custom Svelte field components
- Insert, select, update, reorder, cross-slot move, duplicate, delete
- Undo/redo with bounded history
- Desktop, tablet, mobile canvas widths
- JSON import/export with validation diagnostics
- Searchable, categorized component palette
- Playground consuming package through public exports
- Host-owned change and publish callbacks
- Accessible pointer, touch, and keyboard drag-and-drop

### Deferred

- Iframe canvas
- Rich-text editor
- Async data resolvers
- Collaboration
- Persistence/backend
- Arbitrary responsive style system
- Puck JSON/API compatibility
- Full plugin/override framework

Deferred features must have clean extension seams but no incomplete MVP UI.

## 3. Architecture

```text
src/lib/
  core/          pure document operations, selectors, validation, history
  editor/        Svelte 5 reactive controller and command facade
  fields/        built-in inspector controls and custom-field host
  renderer/      recursive runtime/editor rendering
  dnd/           @horuse/svelte-dnd integration
  components/    PageBuilder, PageRenderer, editor shell pieces
  builtins/      prebuilt block definitions and Svelte components
  styles/        package theme and CSS custom properties
  types.ts
  index.ts
src/routes/
  +page.svelte   playground using only public package exports
```

Core tree code stays framework-independent where practical. Editor state uses Svelte 5 runes. No `$app/*` imports inside `src/lib`; package must work in SvelteKit, plain Vite, Storybook, and component tests.

Editor-only dependencies must not enter production renderer path. Public exports should provide separate editor/runtime entry points if bundle analysis shows root exports prevent tree-shaking.

## 4. Document model

```ts
export interface BuilderNode {
	id: string;
	type: string;
	props: Record<string, unknown>;
	slots?: Record<string, BuilderNode[]>;
}

export interface BuilderDocument {
	version: 1;
	root: BuilderNode[];
}
```

Tree is recursive and fully serializable. Named slots live with owning node, avoiding Puck legacy `zones` indirection. Node IDs are stable and unique across whole document. Duplication regenerates every ID in copied subtree.

Data model contains content only. Selection, viewport, open panels, drag state, and history cursor remain editor UI state and never serialize into document.

## 5. Component registry

```ts
export interface ComponentDefinition<
	Props extends Record<string, unknown> = Record<string, unknown>
> {
	component: Component<Props>;
	label: string;
	category?: string;
	description?: string;
	defaultProps: Props;
	fields?: FieldSchema<Props>;
	slots?: Record<string, SlotDefinition>;
	canDelete?: boolean;
	canDuplicate?: boolean;
	canMove?: boolean;
}

export interface BuilderConfig {
	components: Record<string, ComponentDefinition>;
	categories?: Record<string, CategoryDefinition>;
	fields?: Record<string, CustomFieldDefinition>;
}
```

Package exports `builtInComponents` and `createBuilderConfig`/`mergeBuilderConfig` helpers. Host can choose:

```ts
const config = createBuilderConfig({
	builtins: true,
	components: {
		ProductCard: productCardDefinition
	}
});
```

Or build minimal registry:

```ts
const config = createBuilderConfig({
	builtins: false,
	components: { Hero: heroDefinition }
});
```

Consumer definitions override built-ins only when explicit override option is enabled; accidental key collisions produce diagnostics. Registry validates missing components, invalid field references, unknown allowed-slot types, and malformed defaults.

Built-in components remain ordinary public definitions, not special engine cases. Consumers can copy, wrap, replace, or omit them.

## 6. Slots and rendering

Each component may declare named slots:

```ts
slots: {
  content: { label: 'Content', accepts: ['Heading', 'Text', 'Button'] },
  aside: { label: 'Aside', max: 1 }
}
```

Renderer recursively resolves node definition and passes stored props plus a Svelte-native `builder` render context. Runtime-defined named snippets cannot be synthesized safely, so slot-bearing components receive `builder.Slot`, a public Svelte component bound to current node through instance context. Consumer components render `<builder.Slot name="content" />` or any declared named slot. This preserves normal Svelte composition without React-shaped render functions. Leaf components receive only stored props plus optional `builder` context.

Editor wraps rendered components with selection and drag chrome externally. Saved props never contain editor refs or internal state.

Unknown node types render visible diagnostic blocks in editor. Runtime accepts fallback snippet/component; default runtime behavior emits non-interactive diagnostic in development and nothing unsafe in production.

Each component render is isolated with `<svelte:boundary>` so broken consumer component cannot destroy editor shell or sibling output.

## 7. Editor state and commands

`createEditor` returns instance-scoped controller. Context distributes controller through editor subtree. No module-global mutable state.

```ts
interface EditorState {
	document: BuilderDocument;
	selectedId: string | null;
	viewport: 'desktop' | 'tablet' | 'mobile';
	mode: 'edit' | 'preview';
	drag: DragState | null;
}
```

All document mutation flows through commands:

- `insertNode`
- `updateNodeProps`
- `moveNode`
- `duplicateNode`
- `deleteNode`
- `replaceDocument`
- `undo`
- `redo`

Pure tree functions return new snapshots and structured errors. Controller validates destination slot acceptance, max count, cycles, duplicate IDs, and node existence before commit.

`onchange` receives plain `$state.snapshot` data after committed document commands only. Selection, hover, panel, drag-preview, and viewport updates do not fire document changes. `onpublish` receives validated snapshot and remains host-owned; package performs no network request.

## 8. History

History stores bounded immutable document snapshots for MVP. Default limit: 100 entries, configurable. Each user command creates one transaction. Drag preview never records history; completed drop records one move. Field input changes coalesce by field and short debounce window so typing does not create one history item per keystroke.

Undo/redo restores document and repairs selection: preserve selected ID when still present, otherwise select nearest surviving parent or clear selection. New command after undo truncates future history.

## 9. Drag and drop

Use exact dependency `@horuse/svelte-dnd@1.0.1`.

Reasons:

- Svelte 5 native
- nested and multi-container support
- pointer, touch, and keyboard sensors
- WAI-ARIA announcements
- drop previews and auto-scroll
- MIT license

DnD IDs encode node source and slot destination without leaking package internals into saved document. Controller remains final authority for drop validity. Invalid targets reject without document mutation and expose accessible feedback.

Palette supports click-to-insert as keyboard/mobile fallback. Dragging from palette creates node only on successful drop.

## 10. Fields

Built-in discriminated union:

```ts
type Field =
	| TextField
	| TextareaField
	| NumberField
	| SelectField
	| RadioField
	| BooleanField
	| ColorField
	| CustomField;
```

Fields map directly to component props. Inspector receives current value, field metadata, read-only state, validation error, and `onchange` callback. Custom fields reference registered Svelte field components by type, keeping config serializable where desired.

MVP supports scalar fields only. Nested object/array editors deferred until component API stabilizes.

## 11. UI

Desktop shell:

- Left: component search and categorized palette
- Center: responsive canvas and nested drop zones
- Right: selected-node inspector or document panel
- Header: Lucide-icon undo, redo, viewport, JSON tools, preview, publish
- Global accessible toaster: command, import/export, publish success, warning, and error feedback

Narrow screens use switchable palette/inspector drawers. Canvas viewport changes presentation width only; document remains viewport-independent.

Package ships neutral theme using scoped classes and CSS custom properties for colors, typography, spacing, radii, panel widths, focus rings, and canvas background. Editor controls use Lucide Svelte icons, not Unicode or handcrafted SVGs. `Toaster` announces transient status through an accessible live region. Consumer does not need Tailwind. CSS is exported as `svelte-page-builder/styles.css` and marked side-effectful.

## 12. Validation and errors

JSON import parses unknown input into structured diagnostics:

```ts
interface ValidationIssue {
	path: Array<string | number>;
	code: string;
	message: string;
	severity: 'error' | 'warning';
}
```

Import does not mutate active document when errors exist. Warnings can cover unknown props or components while errors cover malformed shape, duplicate IDs, invalid slots, cycles, and unsupported document version.

Consumer callback failures surface in host-facing error callback and editor status; they do not roll back already committed local edits unless host explicitly replaces value.

## 13. Playground

Playground imports package through `src/lib/index.ts`, matching consumer usage. It demonstrates:

- all built-ins
- custom `Callout` component
- custom field control
- nested Section and Columns slots
- cross-slot movement
- field editing
- undo/redo
- viewport modes
- JSON export/import
- runtime preview
- publish callback output

This proves extension behavior, not only built-ins.

## 14. Testing and release checks

- Vitest: tree operations, path lookup, moves, cycle prevention, slot rules, ID regeneration, validation, history limits/coalescing
- Svelte component tests: renderer, boundaries/fallbacks, built-in fields, selection, custom component/field extension
- Playwright: insert from palette, click-to-insert, nested DnD, cross-slot move, reorder, field edit, undo/redo, JSON import, publish
- `svelte-check`
- ESLint
- Prettier
- package build
- `publint`
- packed-package smoke test for root exports, CSS export, editor, and runtime renderer

## 15. Public API summary

Primary exports:

- `PageBuilder`
- `PageRenderer`
- `createEditor`
- `createBuilderConfig`
- `mergeBuilderConfig`
- `builtInComponents`
- pure document operations
- validation helpers
- document, config, field, command, and diagnostic types

Primary props:

```ts
interface PageBuilderProps {
	config: BuilderConfig;
	value: BuilderDocument;
	onchange?: (document: BuilderDocument) => void;
	onpublish?: (document: BuilderDocument) => void | Promise<void>;
	onerror?: (error: BuilderError) => void;
	historyLimit?: number;
	readonly?: boolean;
}
```

Package behavior: useful out of box, extensible by registration, host-controlled persistence, Svelte-native throughout.
