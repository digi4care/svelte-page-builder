import { vi } from 'vite-plus/test';
import { createBuilderConfig } from '../core/config.js';
import { createEditor } from './controller.svelte.js';
import { oracleProperty, differs, pass } from '@tanstack/oracles';
import * as fc from 'fast-check';
import type { BuilderDocument, BuilderNode } from '../types.js';

const config = createBuilderConfig({
	builtins: false,
	components: {
		Text: { label: 'Text', component: (() => {}) as never, defaultProps: { text: '' } }
	}
});

const value = { version: 1 as const, root: [{ id: 'one', type: 'Text', props: { text: 'One' } }] };

type Viewport = 'desktop' | 'tablet' | 'mobile';
type Mode = 'edit' | 'preview';
type Op =
	| { kind: 'select'; id: string | null }
	| { kind: 'viewport'; viewport: Viewport }
	| { kind: 'mode'; mode: Mode }
	| { kind: 'insert' }
	| { kind: 'update' }
	| { kind: 'delete'; id: string }
	| { kind: 'undo' }
	| { kind: 'redo' };

const viewports: Viewport[] = ['desktop', 'tablet', 'mobile'];
const modes: Mode[] = ['edit', 'preview'];

const opArb: fc.Arbitrary<Op> = fc.oneof(
	fc.record({ kind: fc.constant('select' as const), id: fc.constantFrom('one', 'two', null) }),
	fc.record({ kind: fc.constant('viewport' as const), viewport: fc.constantFrom(...viewports) }),
	fc.record({ kind: fc.constant('mode' as const), mode: fc.constantFrom(...modes) }),
	fc.record({ kind: fc.constant('insert' as const) }),
	fc.record({ kind: fc.constant('update' as const) }),
	fc.record({ kind: fc.constant('delete' as const), id: fc.constantFrom('one', 'two') }),
	fc.record({ kind: fc.constant('undo' as const) }),
	fc.record({ kind: fc.constant('redo' as const) })
);

const planArb = fc.record({ ops: fc.array(opArb, { maxLength: 10 }) });

const generated = {
	arbitrary: planArb,
	runs: 10,
	fixedSeeds: [1, 2, 3],
	bases: 3,
	constructed: [
		{
			name: 'view-mode-and-commands',
			enters: [],
			build: () => ({
				ops: [
					{ kind: 'select' as const, id: 'one' },
					{ kind: 'viewport' as const, viewport: 'tablet' as const },
					{ kind: 'viewport' as const, viewport: 'mobile' as const },
					{ kind: 'mode' as const, mode: 'preview' as const },
					{ kind: 'insert' as const },
					{ kind: 'update' as const },
					{ kind: 'select' as const, id: 'two' },
					{ kind: 'delete' as const, id: 'two' },
					{ kind: 'undo' as const },
					{ kind: 'redo' as const }
				]
			})
		}
	]
} as const;

// --- Independent simple model (no production tree/history imports) ---

function clone<T>(x: T): T {
	return JSON.parse(JSON.stringify(x));
}

function findNodeId(doc: BuilderDocument, id: string): boolean {
	let found = false;
	const visit = (nodes: BuilderNode[]): void => {
		for (const node of nodes) {
			if (found) return;
			if (node.id === id) {
				found = true;
				return;
			}
			if (node.slots) {
				for (const children of Object.values(node.slots)) {
					visit(children);
					if (found) return;
				}
			}
		}
	};
	visit(doc.root);
	return found;
}

function tryInsert(doc: BuilderDocument): BuilderDocument | null {
	if (findNodeId(doc, 'two')) return null;
	if (doc.root.length < 1) return null;
	const node = { id: 'two', type: 'Text', props: { text: 'Two' } };
	const root = [...doc.root];
	root.splice(1, 0, node);
	return { ...doc, root };
}

function tryUpdate(doc: BuilderDocument): BuilderDocument | null {
	if (!findNodeId(doc, 'one')) return null;
	const mapNodes = (nodes: BuilderNode[]): { nodes: BuilderNode[]; changed: boolean } => {
		let changed = false;
		const out = nodes.map((node) => {
			if (node.id === 'one') {
				changed = true;
				return { ...node, props: { text: 'Changed' } };
			}
			if (node.slots) {
				const newSlots: Record<string, BuilderNode[]> = {};
				let slotChanged = false;
				for (const [slotName, children] of Object.entries(node.slots)) {
					const r = mapNodes(children);
					if (r.changed) {
						slotChanged = true;
						changed = true;
						newSlots[slotName] = r.nodes;
					} else {
						newSlots[slotName] = children;
					}
				}
				return slotChanged ? { ...node, slots: newSlots } : node;
			}
			return node;
		});
		return { nodes: out, changed };
	};
	const r = mapNodes(doc.root);
	if (!r.changed) return null;
	return { ...doc, root: r.nodes };
}

function removeById(nodes: BuilderNode[], id: string): { nodes: BuilderNode[]; changed: boolean } {
	const idx = nodes.findIndex((n) => n.id === id);
	if (idx !== -1) {
		const next = [...nodes];
		next.splice(idx, 1);
		return { nodes: next, changed: true };
	}
	let changed = false;
	const next = nodes.map((node) => {
		if (!node.slots) return node;
		const newSlots: Record<string, BuilderNode[]> = {};
		let slotChanged = false;
		for (const [slotName, children] of Object.entries(node.slots)) {
			const r = removeById(children, id);
			if (r.changed) {
				slotChanged = true;
				changed = true;
				newSlots[slotName] = r.nodes;
			} else {
				newSlots[slotName] = children;
			}
		}
		return slotChanged ? { ...node, slots: newSlots } : node;
	});
	if (!changed) return { nodes, changed: false };
	return { nodes: next, changed: true };
}

function tryDelete(doc: BuilderDocument, id: string): BuilderDocument | null {
	if (!findNodeId(doc, id)) return null;
	const r = removeById(doc.root, id);
	if (!r.changed) return null;
	return { ...doc, root: r.nodes };
}

interface ModelState {
	document: BuilderDocument;
	selectedId: string | null;
	viewport: Viewport;
	mode: Mode;
	entries: BuilderDocument[];
	cursor: number;
	onchangeCount: number;
}

function initialState(): ModelState {
	const doc = clone(value);
	return {
		document: doc,
		selectedId: null,
		viewport: 'desktop',
		mode: 'edit',
		entries: [clone(doc)],
		cursor: 0,
		onchangeCount: 0
	};
}

function commit(state: ModelState, newDoc: BuilderDocument): void {
	if (JSON.stringify(state.entries[state.cursor]) === JSON.stringify(newDoc)) {
		// no-op commit: no history change, no onchange
		return;
	}
	const next = [...state.entries.slice(0, state.cursor + 1), clone(newDoc)];
	if (next.length > 100) next.splice(0, next.length - 100);
	state.entries = next;
	state.cursor = next.length - 1;
	state.onchangeCount += 1;
}

function repairSelection(state: ModelState): void {
	if (state.selectedId && !findNodeId(state.document, state.selectedId)) {
		state.selectedId = null;
	}
}

function applyOp(state: ModelState, op: Op): ModelState {
	const s: ModelState = {
		document: clone(state.document),
		selectedId: state.selectedId,
		viewport: state.viewport,
		mode: state.mode,
		entries: state.entries.map(clone),
		cursor: state.cursor,
		onchangeCount: state.onchangeCount
	};
	switch (op.kind) {
		case 'select':
			s.selectedId = op.id && findNodeId(s.document, op.id) ? op.id : null;
			break;
		case 'viewport':
			s.viewport = op.viewport;
			break;
		case 'mode':
			s.mode = op.mode;
			break;
		case 'insert': {
			const newDoc = tryInsert(s.document);
			if (!newDoc) break;
			commit(s, newDoc);
			s.document = clone(newDoc);
			s.selectedId = 'two';
			repairSelection(s);
			break;
		}
		case 'update': {
			const newDoc = tryUpdate(s.document);
			if (!newDoc) break;
			commit(s, newDoc);
			s.document = clone(newDoc);
			s.selectedId = 'one';
			repairSelection(s);
			break;
		}
		case 'delete': {
			const newDoc = tryDelete(s.document, op.id);
			if (!newDoc) break;
			commit(s, newDoc);
			s.document = clone(newDoc);
			repairSelection(s);
			break;
		}
		case 'undo': {
			if (s.cursor > 0) {
				s.cursor -= 1;
				s.document = clone(s.entries[s.cursor]);
				repairSelection(s);
				s.onchangeCount += 1;
			}
			break;
		}
		case 'redo': {
			if (s.cursor < s.entries.length - 1) {
				s.cursor += 1;
				s.document = clone(s.entries[s.cursor]);
				repairSelection(s);
				s.onchangeCount += 1;
			}
			break;
		}
	}
	return s;
}

function toObs(s: ModelState) {
	return {
		document: clone(s.document),
		selectedId: s.selectedId,
		viewport: s.viewport,
		mode: s.mode,
		canUndo: s.cursor > 0,
		canRedo: s.cursor < s.entries.length - 1,
		onchangeCount: s.onchangeCount
	};
}

// Law 1: full state transitions match an independent simple model.
oracleProperty<
	{ ops: Op[] },
	Array<{
		document: unknown;
		selectedId: string | null;
		viewport: Viewport;
		mode: Mode;
		canUndo: boolean;
		canRedo: boolean;
		onchangeCount: number;
	}>,
	{ ops: Op[] }
>({
	id: 'editor-state-transitions',
	law: {
		statement:
			'Controller document, selection, viewport, mode, undo/redo availability, and onchange count match an independent model for generated operation histories.',
		authority:
			'User-approved editor state-transition law set; controller.test.ts is regression evidence only',
		limits:
			'Generated operation histories over a fixed initial document; excludes publish warning-gate and onchange-on-no-op semantics.'
	},
	histories: generated,
	resolve: (plan) => plan,
	model: (plan) => {
		const expected: Array<{
			document: unknown;
			selectedId: string | null;
			viewport: Viewport;
			mode: Mode;
			canUndo: boolean;
			canRedo: boolean;
			onchangeCount: number;
		}> = [];
		let s = initialState();
		expected.push(toObs(s));
		for (const op of plan.ops) {
			s = applyOp(s, op);
			expected.push(toObs(s));
		}
		return expected;
	},
	driver: (plan, observe) => {
		const onchange = vi.fn<(document: BuilderDocument) => void>();
		const editor = createEditor({ config, value, onchange });
		observe('state', {
			document: clone(editor.document),
			selectedId: editor.selectedId,
			viewport: editor.viewport,
			mode: editor.mode,
			canUndo: editor.canUndo,
			canRedo: editor.canRedo,
			onchangeCount: onchange.mock.calls.length
		});
		for (const op of plan.ops) {
			switch (op.kind) {
				case 'select':
					editor.select(op.id);
					break;
				case 'viewport':
					editor.setViewport(op.viewport);
					break;
				case 'mode':
					editor.setMode(op.mode);
					break;
				case 'insert':
					editor.insert(
						{ id: 'two', type: 'Text', props: { text: 'Two' } },
						{ parentId: null, slot: 'root', index: 1 }
					);
					break;
				case 'update':
					editor.updateProps('one', { text: 'Changed' });
					break;
				case 'delete':
					editor.delete(op.id);
					break;
				case 'undo':
					editor.undo();
					break;
				case 'redo':
					editor.redo();
					break;
			}
			observe('state', {
				document: clone(editor.document),
				selectedId: editor.selectedId,
				viewport: editor.viewport,
				mode: editor.mode,
				canUndo: editor.canUndo,
				canRedo: editor.canRedo,
				onchangeCount: onchange.mock.calls.length
			});
		}
	},
	check: (_plan, observations, expected) => {
		const observed = observations
			.filter((o) => o.checkpoint === 'state')
			.map(
				(o) =>
					o.value as {
						document: unknown;
						selectedId: string | null;
						viewport: Viewport;
						mode: Mode;
						canUndo: boolean;
						canRedo: boolean;
						onchangeCount: number;
					}
			);
		for (let i = 0; i < expected.length; i++) {
			const v =
				differs(
					'document',
					'editor-state-transitions',
					observed[i]?.document,
					expected[i].document
				) ??
				differs(
					'selectedId',
					'editor-state-transitions',
					observed[i]?.selectedId,
					expected[i].selectedId
				) ??
				differs(
					'viewport',
					'editor-state-transitions',
					observed[i]?.viewport,
					expected[i].viewport,
					'viewport: the observed value differs from the owed value'
				) ??
				differs(
					'mode',
					'editor-state-transitions',
					observed[i]?.mode,
					expected[i].mode,
					'mode: the observed value differs from the owed value'
				) ??
				differs('canUndo', 'editor-state-transitions', observed[i]?.canUndo, expected[i].canUndo) ??
				differs('canRedo', 'editor-state-transitions', observed[i]?.canRedo, expected[i].canRedo) ??
				differs(
					'onchangeCount',
					'editor-state-transitions',
					observed[i]?.onchangeCount,
					expected[i].onchangeCount
				);
			if (v) return v;
		}
		return pass;
	},
	calibrations: [
		{
			name: 'stale-viewport',
			law: 'editor-state-transitions',
			corrupt: (trace) => {
				if (!trace.some((o) => o.checkpoint === 'state')) return undefined;
				return trace.map((o) => ({
					checkpoint: o.checkpoint,
					value:
						o.checkpoint === 'state'
							? { ...(o.value as { viewport: Viewport }), viewport: 'desktop' as const }
							: o.value
				}));
			},
			history: { constructed: 'view-mode-and-commands' },
			difference: 'viewport'
		},
		{
			name: 'stale-mode',
			law: 'editor-state-transitions',
			corrupt: (trace) => {
				if (!trace.some((o) => o.checkpoint === 'state')) return undefined;
				return trace.map((o) => ({
					checkpoint: o.checkpoint,
					value:
						o.checkpoint === 'state'
							? { ...(o.value as { mode: Mode }), mode: 'edit' as const }
							: o.value
				}));
			},
			history: { constructed: 'view-mode-and-commands' },
			difference: 'mode'
		}
	],
	owns: ['src/lib/editor/controller.svelte.ts']
});

// Law 2: readonly editors never commit document changes or emit onchange.
oracleProperty<{ ops: Op[] }, { changes: number; documentChanged: boolean }, { ops: Op[] }>({
	id: 'editor-readonly-no-commits',
	law: {
		statement:
			'A readonly editor never changes its document or emits onchange for command operations.',
		authority:
			'User-approved editor state-transition law set; controller.test.ts is regression evidence only',
		limits: 'Generated operation histories; readonly flag fixed true.'
	},
	histories: generated,
	resolve: (plan) => plan,
	model: () => ({ changes: 0, documentChanged: false }),
	driver: (plan, observe) => {
		const onchange = vi.fn<(document: BuilderDocument) => void>();
		const editor = createEditor({ config, value, readonly: true, onchange });
		const before = editor.document;
		for (const op of plan.ops) {
			switch (op.kind) {
				case 'insert':
					editor.insert(
						{ id: 'two', type: 'Text', props: { text: 'Two' } },
						{ parentId: null, slot: 'root', index: 1 }
					);
					break;
				case 'update':
					editor.updateProps('one', { text: 'Changed' });
					break;
				case 'delete':
					editor.delete(op.id);
					break;
				case 'undo':
					editor.undo();
					break;
				case 'redo':
					editor.redo();
					break;
				default:
					break;
			}
		}
		observe('changes', onchange.mock.calls.length);
		observe('documentChanged', JSON.stringify(editor.document) !== JSON.stringify(before));
	},
	check: (_plan, observations, _expected) => {
		const changes = observations.find((o) => o.checkpoint === 'changes')?.value as number;
		const documentChanged = observations.find((o) => o.checkpoint === 'documentChanged')
			?.value as boolean;
		const v =
			differs(
				'changes',
				'editor-readonly-no-commits',
				changes,
				0,
				'changes: the observed value differs from the owed value'
			) ??
			differs(
				'documentChanged',
				'editor-readonly-no-commits',
				documentChanged,
				false,
				'documentChanged: the observed value differs from the owed value'
			);
		if (v) return v;
		return pass;
	},
	calibrations: [
		{
			name: 'readonly-emitted-change',
			law: 'editor-readonly-no-commits',
			corrupt: (trace) => {
				if (!trace.some((o) => o.checkpoint === 'changes')) return undefined;
				return trace.map((o) => ({
					checkpoint: o.checkpoint,
					value: o.checkpoint === 'changes' ? 1 : o.value
				}));
			},
			history: { constructed: 'view-mode-and-commands' },
			difference: 'changes'
		}
	],
	owns: ['src/lib/editor/controller.svelte.ts']
});
