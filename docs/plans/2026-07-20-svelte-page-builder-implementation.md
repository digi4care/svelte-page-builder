# Svelte Page Builder Implementation Plan

> **REQUIRED SUB-SKILL:** Use the executing-plans skill to implement this plan task-by-task.

**Goal:** Build extensible Svelte 5 visual page-builder package with prebuilt blocks, custom component/field registration, nested slots, accessible drag-and-drop, history, JSON tools, and public playground.

**Architecture:** Recursive serializable document tree feeds pure core commands. Instance-scoped Svelte controller owns editor state/history. Renderer resolves registered Svelte components recursively; slot-bearing components render public `BuilderSlot`. Editor shell adds DnD and selection chrome around same runtime components. Built-ins use same registry API as consumer components.

**Tech Stack:** Svelte 5.56+, SvelteKit 2.63+, TypeScript 6, Vite 8, `@horuse/svelte-dnd@1.0.1`, Vitest, Testing Library Svelte, Playwright, CSS custom properties.

**Source design:** `docs/plans/2026-07-20-svelte-page-builder-design.md`

**Git note:** Repository has no initial commit. Do not create commits unless user explicitly requests them. Worktree isolation becomes available after initial commit.

---

## Task 1: Test infrastructure and package boundaries

**Files:**

- Modify: `package.json`
- Modify: `vite.config.ts`
- Create: `vitest.setup.ts`
- Create: `playwright.config.ts`
- Create: `tests/smoke/public-api.test.ts`

**Step 1: Add exact dependencies**

Run:

```bash
bun add --exact @horuse/svelte-dnd@1.0.1
bun add --dev --exact vitest@4.1.5 @testing-library/svelte@5.3.1 @testing-library/user-event@14.6.1 jsdom@29.1.0 @playwright/test@1.58.2
```

If registry reports unavailable future versions, query `bun pm view <package> version`, use latest compatible exact version, and keep lockfile pinned.

Add scripts:

```json
{
	"test": "vitest run",
	"test:watch": "vitest",
	"test:e2e": "playwright test",
	"validate": "bun run test && bun run check && bun run lint && bun run prepack"
}
```

Add exports:

```json
{
	"exports": {
		".": {
			"types": "./dist/index.d.ts",
			"svelte": "./dist/index.js",
			"default": "./dist/index.js"
		},
		"./runtime": {
			"types": "./dist/runtime/index.d.ts",
			"svelte": "./dist/runtime/index.js",
			"default": "./dist/runtime/index.js"
		},
		"./styles.css": "./dist/styles.css"
	}
}
```

Keep `sideEffects: ["**/*.css"]`.

**Step 2: Write failing public API smoke test**

```ts
import { describe, expect, it } from 'vitest';
import * as api from '../../src/lib/index.js';
import * as runtime from '../../src/lib/runtime/index.js';

describe('public API', () => {
	it('exposes editor and runtime entry points', () => {
		expect(api).toHaveProperty('PageBuilder');
		expect(api).toHaveProperty('createBuilderConfig');
		expect(runtime).toHaveProperty('PageRenderer');
	});
});
```

**Step 3: Run red**

```bash
bun run test tests/smoke/public-api.test.ts
```

Expected: FAIL because exports do not exist.

**Step 4: Configure tests without implementing exports**

In `vite.config.ts`, add `test.environment = 'jsdom'`, `setupFiles`, `include`, and coverage exclusions. Add `vitest.setup.ts` importing `@testing-library/jest-dom/vitest` only if needed; otherwise leave setup focused on DOM cleanup.

**Step 5: Verify failure remains behavior-specific**

Expected: test runner starts; failure references missing API rather than config.

---

## Task 2: Public types and extensible config registry

**Files:**

- Create: `src/lib/types.ts`
- Create: `src/lib/core/config.ts`
- Create: `src/lib/core/config.test.ts`
- Create: `src/lib/runtime/index.ts`
- Modify: `src/lib/index.ts`

**Step 1: Write failing config tests**

Cover:

```ts
it('merges custom components with built-ins');
it('can disable all built-ins');
it('rejects accidental component key collisions');
it('allows explicit component overrides');
it('registers custom field types');
```

Desired API:

```ts
const config = createBuilderConfig({
	builtins: false,
	components: { Callout: calloutDefinition },
	fields: { icon: iconFieldDefinition }
});

const extended = mergeBuilderConfig(base, extension, { allowOverrides: ['Button'] });
```

**Step 2: Run red**

```bash
bun run test src/lib/core/config.test.ts
```

Expected: FAIL with missing module/functions.

**Step 3: Define minimal types**

Include:

```ts
export type BuilderProps = Record<string, unknown>;

export interface BuilderNode {
	id: string;
	type: string;
	props: BuilderProps;
	slots?: Record<string, BuilderNode[]>;
}

export interface BuilderDocument {
	version: 1;
	root: BuilderNode[];
}

export interface SlotDefinition {
	label?: string;
	accepts?: string[];
	max?: number;
	min?: number;
}

export interface ComponentDefinition<Props extends BuilderProps = BuilderProps> {
	component: Component<Props & { builder?: BuilderRenderContext }>;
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
```

Add discriminated field types and `CustomFieldDefinition`. Use `Component` from `svelte`, never React-shaped render callbacks.

**Step 4: Implement registry helpers**

Rules:

- `builtins` defaults true.
- `builtInComponents` imported lazily through plain object module, not engine special cases.
- duplicate keys throw `BuilderConfigError` unless listed in `allowOverrides`.
- return frozen top-level registry maps to prevent accidental mutation.
- custom field type collisions follow same override rule.

For this task, use empty temporary `builtInComponents`; Task 8 fills it.

**Step 5: Run green**

```bash
bun run test src/lib/core/config.test.ts
bun run check
```

Expected: tests PASS; type check PASS.

**Step 6: Restore Task 1 smoke test to expected red**

It should now fail only for missing `PageBuilder`/`PageRenderer`.

---

## Task 3: Pure tree queries and immutable commands

**Files:**

- Create: `src/lib/core/tree.ts`
- Create: `src/lib/core/tree.test.ts`
- Modify: `src/lib/index.ts`

**Step 1: Write failing tests in small groups**

Group A—queries:

- find root node by ID
- find nested node and location `{ parentId, slot, index }`
- return null for unknown ID
- detect ID anywhere in subtree

Group B—commands:

- insert at root and named slot
- update props without mutating source
- delete subtree
- duplicate subtree with all IDs regenerated
- reorder within one slot
- move across slots
- reject move into own descendant
- reject unknown source/destination

Use deterministic ID factory in tests:

```ts
const ids = ['copy-1', 'copy-2', 'copy-3'];
const idFactory = () => ids.shift()!;
```

**Step 2: Run red per group**

```bash
bun run test src/lib/core/tree.test.ts
```

Expected: missing functions.

**Step 3: Implement minimal immutable helpers**

Public result shape:

```ts
export type CommandResult =
	| { ok: true; document: BuilderDocument; selectedId?: string }
	| { ok: false; error: BuilderCommandError };
```

Implement recursive structural sharing. Do not mutate input. Regenerate IDs recursively on duplication. Preserve unknown props exactly.

**Step 4: Run green after each command**

```bash
bun run test src/lib/core/tree.test.ts
```

Expected: all command tests PASS.

**Step 5: Refactor shared traversal only after green**

Avoid path abstractions beyond requirements.

---

## Task 4: Slot rules and document validation

**Files:**

- Create: `src/lib/core/validation.ts`
- Create: `src/lib/core/validation.test.ts`
- Create: `src/lib/core/slot-rules.ts`
- Create: `src/lib/core/slot-rules.test.ts`
- Modify: `src/lib/index.ts`

**Step 1: Write failing slot-rule tests**

Cover:

- accepted type allowed
- unlisted type rejected when `accepts` exists
- unknown slot rejected
- `max` enforced
- disabled move/duplicate/delete flags enforced
- root accepts registered types

**Step 2: Run red, implement, run green**

```bash
bun run test src/lib/core/slot-rules.test.ts
```

**Step 3: Write failing document-validation tests**

Cover issue paths and codes for:

- malformed input
- unsupported version
- duplicate ID across distant branches
- unknown component type warning
- undeclared slot error
- invalid child type error
- max/min violations
- non-object props
- valid extensible custom component document

Desired result:

```ts
const result = validateDocument(input, config);
expect(result.ok).toBe(false);
expect(result.issues).toContainEqual({
	path: ['root', 0, 'slots', 'content', 1, 'id'],
	code: 'duplicate-id',
	message: expect.any(String),
	severity: 'error'
});
```

**Step 4: Implement validator**

No schema dependency for MVP. Use explicit type guards so package remains small. Track IDs in `Set`. Validation never throws for untrusted JSON; returns diagnostics.

**Step 5: Run green**

```bash
bun run test src/lib/core/validation.test.ts src/lib/core/slot-rules.test.ts
```

---

## Task 5: History and editor controller

**Files:**

- Create: `src/lib/editor/history.ts`
- Create: `src/lib/editor/history.test.ts`
- Create: `src/lib/editor/controller.svelte.ts`
- Create: `src/lib/editor/controller.test.ts`
- Create: `src/lib/editor/context.ts`
- Modify: `src/lib/index.ts`

**Step 1: Write failing history tests**

Cover:

- initial document not undoable
- commit enables undo
- undo enables redo
- new commit after undo truncates future
- capacity keeps latest N snapshots
- no-op command not recorded
- field update transaction can replace current coalesced entry

**Step 2: Implement `HistoryManager` and run green**

History uses immutable plain snapshots and cursor. No Svelte dependency.

**Step 3: Write failing controller tests**

Cover:

- document command emits one plain snapshot
- selection/viewport do not emit change
- invalid command does not emit
- undo repairs missing selection
- publish validates before callback
- multiple controller instances do not share state

Desired API:

```ts
const editor = createEditor({ config, value, onchange, historyLimit: 100 });
editor.insert({ type: 'Heading', destination: { parentId: null, slot: 'root', index: 0 } });
editor.select('node-1');
editor.undo();
await editor.publish();
```

**Step 4: Implement controller with runes**

Use class fields with `$state`; expose getters and command methods. Snapshot before calling external callbacks. Use `createContext<EditorController>()` in `context.ts`. No module-global mutable editor.

**Step 5: Run green and type check**

```bash
bun run test src/lib/editor
bun run check
```

---

## Task 6: Recursive runtime renderer and public slot contract

**Files:**

- Create: `src/lib/runtime/PageRenderer.svelte`
- Create: `src/lib/runtime/NodeRenderer.svelte`
- Create: `src/lib/runtime/BuilderSlot.svelte`
- Create: `src/lib/runtime/render-context.ts`
- Create: `src/lib/runtime/PageRenderer.test.ts`
- Modify: `src/lib/runtime/index.ts`
- Modify: `src/lib/index.ts`

**Step 1: Write failing renderer tests**

Create test-only Svelte fixtures under `src/lib/runtime/__fixtures__/`:

- `Leaf.svelte` displays prop
- `Container.svelte` renders `<builder.Slot name="content" />`
- `Broken.svelte` throws during render

Cover:

- leaf receives stored props
- container renders nested slot recursively
- unknown type uses fallback
- render error isolated from sibling node
- custom registered component works without engine changes
- editor packages not imported by runtime entry (static import assertion)

**Step 2: Run red**

```bash
bun run test src/lib/runtime/PageRenderer.test.ts
```

**Step 3: Implement render context**

`NodeRenderer` resolves definition and creates node-scoped context containing:

- node
- config
- mode (`render`/`edit`)
- recursive render function/component data

Pass public `builder` object with `Slot: BuilderSlot`, `isEditing`, and node ID. `BuilderSlot` reads nearest node render context and renders declared `node.slots[name] ?? []`.

Use `<svelte:boundary>` around each dynamic component. Use dynamic component variable directly; Svelte 5 components are dynamic by default.

**Step 4: Run Svelte autofixer on each new `.svelte` file**

Use `svelte_svelte-autofixer` until no relevant findings.

**Step 5: Run green**

```bash
bun run test src/lib/runtime/PageRenderer.test.ts
bun run check
```

---

## Task 7: Built-in field inspector and custom field extension

**Files:**

- Create: `src/lib/fields/AutoField.svelte`
- Create: `src/lib/fields/FieldLabel.svelte`
- Create: `src/lib/fields/CustomFieldHost.svelte`
- Create: `src/lib/fields/Inspector.svelte`
- Create: `src/lib/fields/Inspector.test.ts`
- Create: `src/lib/fields/index.ts`
- Modify: `src/lib/index.ts`

**Step 1: Write failing tests**

Cover one behavior each:

- text input updates value
- number input emits number or undefined, never accidental string
- select/radio map typed option value
- boolean checkbox emits boolean
- color input emits color string
- readonly disables control
- custom field component receives value and callback
- inspector updates selected node through controller
- unknown custom field renders diagnostic

**Step 2: Run red**

```bash
bun run test src/lib/fields/Inspector.test.ts
```

**Step 3: Implement minimal field components**

Use semantic labels, IDs, descriptions, validation text, and native controls. Custom field component loaded from `config.fields[field.type]`. Do not add array/object/rich-text controls.

**Step 4: Autofix all Svelte files, then run green**

```bash
bun run test src/lib/fields/Inspector.test.ts
bun run check
```

---

## Task 8: Prebuilt component package

**Files:**

- Create: `src/lib/builtins/Heading.svelte`
- Create: `src/lib/builtins/Text.svelte`
- Create: `src/lib/builtins/Button.svelte`
- Create: `src/lib/builtins/Image.svelte`
- Create: `src/lib/builtins/Section.svelte`
- Create: `src/lib/builtins/Columns.svelte`
- Create: `src/lib/builtins/index.ts`
- Create: `src/lib/builtins/builtins.test.ts`
- Modify: `src/lib/core/config.ts`
- Modify: `src/lib/index.ts`

**Step 1: Write failing registry tests**

Assert:

- six expected built-ins exist
- every default prop matches field shape
- Section declares `content` slot
- Columns declares stable named column slots based on MVP contract
- built-ins can be disabled
- consumer can extend with `Callout`
- consumer can explicitly override `Button`

**Step 2: Run red**

```bash
bun run test src/lib/builtins/builtins.test.ts
```

**Step 3: Implement built-ins as ordinary definitions**

No engine branching by built-in type. Keep styles local and minimal. Buttons in renderer must avoid unsafe navigation in edit mode. Image requires meaningful `alt` field. Heading level constrained to 1–6.

For Columns MVP, use fixed slots `column1`, `column2`, `column3`; `columns` prop controls whether third slot displays. Avoid dynamic arbitrary slot count until document migrations exist.

**Step 4: Autofix and run green**

```bash
bun run test src/lib/builtins
bun run check
```

---

## Task 9: Editable canvas and accessible DnD adapter

**Files:**

- Create: `src/lib/dnd/controller.ts`
- Create: `src/lib/dnd/drop-id.ts`
- Create: `src/lib/dnd/drop-id.test.ts`
- Create: `src/lib/components/Canvas.svelte`
- Create: `src/lib/components/EditableNode.svelte`
- Create: `src/lib/components/EditableSlot.svelte`
- Create: `src/lib/components/Palette.svelte`
- Create: `src/lib/components/Canvas.test.ts`

**Step 1: Write failing pure DnD ID tests**

Use structured encoded IDs and parsers. Cover special characters and malformed IDs. Do not rely on splitting unescaped `:` strings.

**Step 2: Implement ID codec and run green**

Use JSON-safe/base64url or URI-component fields. Keep saved document free from DnD IDs.

**Step 3: Write failing canvas component tests**

Cover:

- click selects node
- Delete removes selected deletable node
- click palette item inserts into selected compatible slot/root
- invalid component disabled for target slot
- selected component receives edit mode
- empty slot has accessible insertion target
- keyboard-visible drag instructions exist

**Step 4: Integrate `@horuse/svelte-dnd`**

Use `DndProvider`, `DndDroppable`, `DndDraggable`, `DndController`, `sortable`. Register one controller per `PageBuilder`. DnD callbacks translate source/target into controller commands. Core slot rules approve final operation.

Palette click-to-insert must work independently from drag. Palette drag creates node only after valid drop.

**Step 5: Autofix, test, check**

```bash
bun run test src/lib/dnd src/lib/components/Canvas.test.ts
bun run check
```

---

## Task 10: Editor shell and public `PageBuilder`

**Files:**

- Create: `src/lib/components/PageBuilder.svelte`
- Create: `src/lib/components/Toolbar.svelte`
- Create: `src/lib/components/Toaster.svelte`
- Create: `src/lib/components/JsonDialog.svelte`
- Create: `src/lib/components/PageBuilder.test.ts`
- Create: `src/lib/styles.css`
- Modify: `src/lib/index.ts`
- Modify: `package.json`

**Step 1: Write failing shell tests**

Cover:

- palette, canvas, inspector render
- viewport buttons change canvas width without document callback
- undo/redo button state follows history
- preview hides editor chrome
- valid JSON import replaces document once
- invalid JSON import keeps document and shows issues
- publish calls host with plain validated snapshot
- readonly blocks mutations
- custom component appears in palette
- custom field appears in inspector

**Step 2: Run red**

```bash
bun run test src/lib/components/PageBuilder.test.ts
```

**Step 3: Implement shell**

Props match approved design. Use controller context. Toolbar actions use `lucide-svelte` icons, with accessible labels/tooltips. Desktop three-panel layout; CSS media query converts side panels into tabbed/drawer surfaces. `Toaster` owns accessible live-region command/import/export/publish feedback. Keep package styles class-scoped under `.spb` and customizable via `--spb-*` properties.

JSON export uses `JSON.stringify(document, null, 2)`. Import parses then validates before `replaceDocument`.

**Step 4: Export CSS**

Ensure `svelte-package` copies `src/lib/styles.css` to `dist/styles.css`. Verify package export points there.

**Step 5: Autofix and run green**

```bash
bun run test src/lib/components/PageBuilder.test.ts
bun run check
```

Task 1 public API smoke test should now pass.

---

## Task 11: Extensibility-focused playground

**Files:**

- Create: `src/routes/playground/Callout.svelte`
- Create: `src/routes/playground/IconField.svelte`
- Create: `src/routes/playground/config.ts`
- Modify: `src/routes/+page.svelte`
- Modify: `src/routes/layout.css`
- Create: `src/routes/+page.test.ts`

**Step 1: Write failing playground smoke test**

Assert visible:

- builder title
- built-in Heading palette item
- custom Callout palette item
- publish output region
- runtime preview toggle

**Step 2: Build extension config using public exports only**

```ts
const config = createBuilderConfig({
	builtins: true,
	components: { Callout: calloutDefinition },
	fields: { icon: { component: IconField } }
});
```

Do not import private `src/lib/**` paths from playground. Import from `$lib` barrel, equivalent to package root.

**Step 3: Seed nested document**

Include Section, Columns, text/button/image, custom Callout, and custom field value. Display last published JSON in playground outside editor.

**Step 4: Autofix and validate**

```bash
bun run test src/routes/+page.test.ts
bun run check
bun run dev
```

Smoke browser manually at root route; verify no console errors.

---

## Task 12: End-to-end tests

**Files:**

- Create: `tests/e2e/editor.spec.ts`
- Modify: `playwright.config.ts`

**Step 1: Write failing Playwright tests**

Scenarios:

1. click-to-insert Heading, edit text, undo, redo
2. drag/reorder root nodes
3. move node into Section slot
4. insert custom Callout and edit custom icon field
5. switch mobile viewport without changing JSON
6. invalid JSON shows diagnostic and preserves canvas
7. publish sends current snapshot
8. preview renders page without editor chrome

Prefer accessible roles/labels over CSS selectors. Add stable `data-testid` only where semantic queries cannot identify DnD geometry.

**Step 2: Run red**

```bash
bunx playwright install chromium
bun run test:e2e
```

Expected: initial failures identify missing behavior/selectors.

**Step 3: Fix smallest behavior gaps**

Any discovered bug gets targeted unit/component regression test first, then implementation fix.

**Step 4: Run green**

```bash
bun run test:e2e
```

Expected: all Chromium scenarios PASS.

---

## Task 13: Package smoke, documentation, and release readiness

**Files:**

- Modify: `README.md`
- Create: `LICENSE`
- Create: `tests/package-smoke/package.json`
- Create: `tests/package-smoke/App.svelte`
- Create: `tests/package-smoke/smoke.mjs`
- Modify: `package.json`

**Step 1: Write package smoke script before packaging fixes**

Script must:

- run `bun pm pack` or `npm pack`
- install tarball into temporary fixture
- import root API
- import `svelte-page-builder/runtime`
- resolve `svelte-page-builder/styles.css`
- compile minimal custom component config
- assert editor runtime does not load from runtime-only bundle path

**Step 2: Run smoke and observe red**

```bash
bun run prepack
bun tests/package-smoke/smoke.mjs
```

Expected: FAIL until metadata/export gaps fixed.

**Step 3: Complete package metadata**

Add:

- description
- MIT license
- repository URL `git+ssh://git@github.com/igun997/svelte-page-builder.git`
- homepage/bugs URLs
- useful keywords
- public publish config if intended

README sections:

- install
- import CSS
- quick start
- built-ins
- extending with custom component
- custom field registration
- deliberate built-in override
- document format
- host persistence callbacks
- runtime-only import
- accessibility and browser support

**Step 4: Run package smoke green**

```bash
bun run prepack
bun tests/package-smoke/smoke.mjs
```

Expected: PASS.

---

## Task 14: Final verification

**Files:** No planned source changes; fix only evidence-backed failures with regression tests.

**Step 1: Run focused tests**

```bash
bun run test
```

Expected: all Vitest tests PASS, no warnings.

**Step 2: Run static validation**

```bash
bun run check
bun run lint
```

Expected: zero Svelte/TypeScript/ESLint/Prettier failures.

**Step 3: Run package validation**

```bash
bun run prepack
bun tests/package-smoke/smoke.mjs
```

Expected: `svelte-package` and `publint` PASS; packed consumer smoke PASS.

**Step 4: Run browser validation**

```bash
bun run test:e2e
```

Expected: all Playwright tests PASS.

**Step 5: Analyze changed-file impact**

Run `code_intelligence_analyze_changes` over changed public API, type, renderer, and package files. Verify exact concerns against source/tests before changing code.

**Step 6: Review against approved design**

Confirm:

- built-ins work without config boilerplate
- external projects can add components and fields
- explicit overrides work; accidental collisions fail
- runtime path excludes editor/DnD behavior
- document snapshots remain serializable
- no `$app/*` dependency in `src/lib`
- no Puck/React-shaped API leakage
- no deferred feature shipped half-built

**Step 7: Report evidence**

Report commands and pass counts. Do not claim completion from stale or partial output.
