import type { BuilderDocument, BuilderNode, BuilderProps } from '../types.js';
import {
	deleteNode,
	duplicateNode,
	findNode,
	findNodeLocation,
	insertNode,
	moveNode,
	updateNodeProps,
	type CommandResult,
	type NodeLocation
} from './tree.js';
import { oracleProperty, differs, pass } from '@tanstack/oracles';
import * as fc from 'fast-check';

// Residual oracle gaps audited 2026-12-18 (7 mutants in src/lib/core/tree.ts):
// - M147 (L182, insertNode): fallback commandError('destination-not-found') after
//   replaceDestinationChildren returns null. Unreachable: children were already
//   validated non-null via getDestinationChildren, so replaceDestinationChildren
//   cannot return null (root slot returns the document; nested parent exists).
// - M158 (L201, removeAtLocation): branch `if (!children)` is never taken.
//   Unreachable: getDestinationChildren returns null only for parentId===null with
//   slot !== 'root' or a missing parent; a location from findNodeLocation has
//   slot 'root' when parentId is null, and an existing parent otherwise.
// - M160 (L201, removeAtLocation): same fallback `return null` as M158.
// - M178 (L214, deleteNode): fallback commandError after removeAtLocation
//   returns null. Unreachable by the same invariant as M158/M160.
// - M226 (L261, moveNode): branch `if (!removed)` is never taken.
//   Unreachable by the same invariant as M158/M160.
// - M228, M229 (L261, moveNode): same fallback commandError as M226.
// No valid public document/operation history reaches these lines; they are
// defensive returns that cannot trigger after the preceding guards.
const OPERATIONS_LAW = 'tree-operations';
const DEFAULT_DUPLICATE_LAW = 'tree-duplicate-default-ids';
const CROSS_SLOT_MOVE_LAW = 'tree-cross-slot-move';

const leaf = (id: string, text = id): BuilderNode => ({ id, type: 'Text', props: { text } });

const baseDoc = (): BuilderDocument => ({
	version: 1,
	root: [
		{
			id: 'root-a',
			type: 'Section',
			props: { tone: 'light' },
			slots: { content: [leaf('a1'), leaf('a2')] }
		},
		leaf('root-b')
	]
});

type Dest = { parentId: string | null; slot: string; index: number };
type LocationEntry = { parentId: string | null; slot: string; index: number };

type Op =
	| { kind: 'insert'; nodeId: string; childId?: string | null; dest: Dest }
	| { kind: 'updateProps'; id: string; props: BuilderProps }
	| { kind: 'delete'; id: string }
	| { kind: 'duplicate'; id: string; newIds: string[] }
	| { kind: 'move'; id: string; dest: Dest };

interface Plan {
	ops: Op[];
}

const destArb: fc.Arbitrary<Dest> = fc.record({
	parentId: fc.constantFrom<string | null>(null, 'root-a', 'root-b', 'a1', 'missing'),
	slot: fc.constantFrom('root', 'content', 'missing'),
	index: fc.integer({ min: -1, max: 4 })
});

const opArb: fc.Arbitrary<Op> = fc.oneof(
	fc.record(
		{
			kind: fc.constant('insert' as const),
			nodeId: fc.constantFrom('x', 'y', 'z'),
			childId: fc.option(fc.constantFrom('a1', 'a2', 'root-b')),
			dest: destArb
		},
		{ requiredKeys: ['kind', 'nodeId', 'dest'] }
	),
	fc.record(
		{
			kind: fc.constant('insert' as const),
			nodeId: fc.constant('x' as const),
			childId: fc.constantFrom('y', 'z'),
			dest: destArb
		},
		{ requiredKeys: ['kind', 'nodeId', 'childId', 'dest'] }
	),
	fc.record(
		{
			kind: fc.constant('insert' as const),
			nodeId: fc.constantFrom('a1'),
			childId: fc.option(fc.constantFrom('a2', 'root-b', 'x', 'y', 'z')),
			dest: destArb
		},
		{ requiredKeys: ['kind', 'nodeId', 'dest'] }
	),
	fc.record({
		kind: fc.constant('updateProps' as const),
		id: fc.constantFrom('root-a', 'root-b', 'a1', 'a2', 'missing'),
		props: fc.constantFrom<BuilderProps>({ text: 'X' }, { text: 'Y' }, { tone: 'dark' })
	}),
	fc.record({
		kind: fc.constant('delete' as const),
		id: fc.constantFrom('root-a', 'root-b', 'a1', 'a2', 'missing')
	}),
	fc.record({
		kind: fc.constant('duplicate' as const),
		id: fc.constantFrom('root-a', 'root-b', 'a1', 'a2', 'missing'),
		newIds: fc.uniqueArray(fc.constantFrom('c1', 'c2', 'c3', 'a1', 'root-b', 'dup'), {
			minLength: 1,
			maxLength: 4
		})
	}),
	fc.record({
		kind: fc.constant('move' as const),
		id: fc.constantFrom('root-a', 'root-b', 'a1', 'a2', 'missing'),
		dest: destArb
	})
);

const planArb: fc.Arbitrary<Plan> = fc.record({ ops: fc.array(opArb, { maxLength: 6 }) });

// ---- flat/path-indexed independent model ----
//
// Rather than mirroring production's recursive tree walks, the model keeps a flat index:
// node attributes by ID, parent/slot/index by ID, ordered child-ID lists keyed by
// (parentId, slot), and structural paths (e.g. "root.0/content.1") mapped to IDs.
// Cycle checks walk parent pointers upward; document snapshots are rebuilt iteratively
// from the index, and every find/location expectation is read from the same index.

type SlotLayout = 'absent' | 'undefined' | string[];

interface FlatNode {
	type: string;
	props: BuilderProps;
	slots: SlotLayout;
}

interface FlatTree {
	nodes: Map<string, FlatNode>;
	locations: Map<string, LocationEntry>;
	lists: Map<string, string[]>;
	byPath: Map<string, string>;
	malformed?: string;
}

const listKey = (parentId: string | null, slot: string): string =>
	`${parentId ?? '#root'}\u0000${slot}`;

function pathOf(tree: FlatTree, id: string): string {
	const segments: string[] = [];
	const seen = new Set<string>();
	let cursor: string | null = id;
	while (cursor !== null) {
		if (seen.has(cursor)) {
			throw new Error(`pathOf: cycle in parent chain at "${cursor}"`);
		}
		seen.add(cursor);
		const loc = tree.locations.get(cursor);
		if (!loc) {
			throw new Error(`pathOf: missing location for node "${cursor}"`);
		}
		segments.push(loc.parentId === null ? `root.${loc.index}` : `${loc.slot}.${loc.index}`);
		cursor = loc.parentId;
	}
	return segments.reverse().join('/');
}

function collectPreOrder(tree: FlatTree, roots: readonly string[]): string[] {
	const out: string[] = [];
	const visited = new Set<string>();
	const stack = [...roots].reverse();
	while (stack.length > 0) {
		const id = stack.pop()!;
		if (visited.has(id)) continue;
		visited.add(id);
		out.push(id);
		const layout = tree.nodes.get(id)!.slots;
		if (Array.isArray(layout)) {
			for (let s = layout.length - 1; s >= 0; s--) {
				const children = tree.lists.get(listKey(id, layout[s])) ?? [];
				for (let i = children.length - 1; i >= 0; i--) {
					if (!visited.has(children[i])) stack.push(children[i]);
				}
			}
		}
	}
	return out;
}

function orderedIds(tree: FlatTree): string[] {
	return collectPreOrder(tree, tree.lists.get(listKey(null, 'root')) ?? []);
}

function subtreeIds(tree: FlatTree, rootId: string): string[] {
	return tree.nodes.has(rootId) ? collectPreOrder(tree, [rootId]) : [];
}

function refreshPaths(tree: FlatTree): void {
	tree.byPath.clear();
	for (const id of orderedIds(tree)) tree.byPath.set(pathOf(tree, id), id);
}

function flatTreeFrom(doc: BuilderDocument): FlatTree {
	const tree: FlatTree = {
		nodes: new Map(),
		locations: new Map(),
		lists: new Map(),
		byPath: new Map()
	};
	if (!Array.isArray(doc?.root)) {
		tree.malformed = 'document root is not an array';
		return tree;
	}
	tree.lists.set(
		listKey(null, 'root'),
		doc.root.map((n) => n?.id)
	);
	const seenObjects = new Set<BuilderNode>();
	const seenIds = new Set<string>();
	const stack = doc.root
		.map((node, index) => ({ node, parentId: null as string | null, slot: 'root', index }))
		.reverse();
	while (stack.length > 0) {
		const { node, parentId, slot, index } = stack.pop()!;
		if (!node || typeof node.id !== 'string') {
			tree.malformed = `missing or non-string node id "${String(node?.id)}"`;
			return tree;
		}
		if (seenObjects.has(node)) {
			tree.malformed = `cyclic or shared node reference at "${node.id}"`;
			return tree;
		}
		if (seenIds.has(node.id)) {
			tree.malformed = `duplicate node id "${node.id}"`;
			return tree;
		}
		seenObjects.add(node);
		seenIds.add(node.id);
		const hasSlots = Object.prototype.hasOwnProperty.call(node, 'slots');
		tree.nodes.set(node.id, {
			type: node.type,
			props: { ...node.props },
			slots: hasSlots
				? node.slots === undefined
					? 'undefined'
					: Object.keys(node.slots as Record<string, unknown>)
				: 'absent'
		});
		tree.locations.set(node.id, { parentId, slot, index });
		if (node.slots) {
			for (const [slotName, children] of Object.entries(node.slots)) {
				if (!Array.isArray(children)) {
					tree.malformed = `non-array slot "${slotName}" on node "${node.id}"`;
					return tree;
				}
				tree.lists.set(
					listKey(node.id, slotName),
					children.map((c) => c?.id)
				);
				for (let i = children.length - 1; i >= 0; i--) {
					stack.push({ node: children[i], parentId: node.id, slot: slotName, index: i });
				}
			}
		}
	}
	refreshPaths(tree);
	return tree;
}

function snapshotSubtree(tree: FlatTree, rootId: string): FlatTree {
	const sub: FlatTree = {
		nodes: new Map(),
		locations: new Map(),
		lists: new Map(),
		byPath: new Map()
	};
	for (const id of subtreeIds(tree, rootId)) {
		const meta = tree.nodes.get(id)!;
		sub.nodes.set(id, {
			type: meta.type,
			props: { ...meta.props },
			slots: Array.isArray(meta.slots) ? [...meta.slots] : meta.slots
		});
		sub.locations.set(id, { ...tree.locations.get(id)! });
		if (Array.isArray(meta.slots)) {
			for (const slotName of meta.slots) {
				sub.lists.set(listKey(id, slotName), [...(tree.lists.get(listKey(id, slotName)) ?? [])]);
			}
		}
	}
	return sub;
}

function reindexList(tree: FlatTree, parentId: string | null, slot: string): void {
	const ids = tree.lists.get(listKey(parentId, slot)) ?? [];
	for (let i = 0; i < ids.length; i++) tree.locations.get(ids[i])!.index = i;
}

function ensureSlotLayout(tree: FlatTree, parentId: string | null, slot: string): void {
	if (parentId === null) return;
	const meta = tree.nodes.get(parentId)!;
	if (!Array.isArray(meta.slots)) meta.slots = [];
	if (!meta.slots.includes(slot)) meta.slots.push(slot);
}

function materializeNodes(tree: FlatTree): Map<string, BuilderNode> {
	const built = new Map<string, BuilderNode>();
	const ids = orderedIds(tree);
	for (let i = ids.length - 1; i >= 0; i--) {
		const id = ids[i];
		const meta = tree.nodes.get(id)!;
		const base: BuilderNode = { id, type: meta.type, props: { ...meta.props } };
		if (meta.slots === 'absent') {
			built.set(id, base);
		} else if (meta.slots === 'undefined') {
			built.set(id, { ...base, slots: undefined });
		} else {
			const slots: Record<string, BuilderNode[]> = {};
			for (const slotName of meta.slots) {
				slots[slotName] = (tree.lists.get(listKey(id, slotName)) ?? []).map((cid) =>
					built.get(cid)!
				);
			}
			built.set(id, { ...base, slots });
		}
	}
	return built;
}

function materialize(tree: FlatTree, built = materializeNodes(tree)): BuilderDocument {
	return {
		version: 1,
		root: (tree.lists.get(listKey(null, 'root')) ?? []).map((id) => built.get(id)!)
	};
}

function isAncestorOf(tree: FlatTree, ancestorId: string, nodeId: string): boolean {
	let cursor: string | null = nodeId;
	while (cursor !== null) {
		if (cursor === ancestorId) return true;
		cursor = tree.locations.get(cursor)?.parentId ?? null;
	}
	return false;
}

function detachSubtree(tree: FlatTree, id: string): void {
	const loc = tree.locations.get(id)!;
	const siblings = tree.lists.get(listKey(loc.parentId, loc.slot))!;
	siblings.splice(loc.index, 1);
	reindexList(tree, loc.parentId, loc.slot);
	for (const descendantId of subtreeIds(tree, id)) {
		const layout = tree.nodes.get(descendantId)!.slots;
		if (Array.isArray(layout)) {
			for (const slotName of layout) tree.lists.delete(listKey(descendantId, slotName));
		}
		tree.nodes.delete(descendantId);
		tree.locations.delete(descendantId);
	}
}

function attachSubtree(
	tree: FlatTree,
	subtree: FlatTree,
	sourceRootId: string,
	newIds: readonly string[],
	dest: Dest,
	fromDuplicate = false
): void {
	const ids = subtreeIds(subtree, sourceRootId);
	const mapped = new Map<string, string>();
	for (let i = 0; i < ids.length; i++) mapped.set(ids[i], newIds[i] ?? `fallback-${i + 1}`);
	for (const oldId of ids) {
		const id = mapped.get(oldId)!;
		const meta = subtree.nodes.get(oldId)!;
		const oldLoc = subtree.locations.get(oldId)!;
		const isRoot = oldId === sourceRootId;
		const slots: SlotLayout = Array.isArray(meta.slots)
			? [...meta.slots]
			: fromDuplicate
				? 'undefined'
				: meta.slots === 'undefined'
					? 'undefined'
					: 'absent';
		tree.nodes.set(id, { type: meta.type, props: { ...meta.props }, slots });
		tree.locations.set(id, {
			parentId: isRoot ? dest.parentId : mapped.get(oldLoc.parentId!)!,
			slot: isRoot ? dest.slot : oldLoc.slot,
			index: oldLoc.index
		});
		if (Array.isArray(meta.slots)) {
			for (const slotName of meta.slots) {
				const children = subtree.lists.get(listKey(oldId, slotName)) ?? [];
				tree.lists.set(
					listKey(id, slotName),
					children.map((cid) => mapped.get(cid)!)
				);
			}
		}
	}
	ensureSlotLayout(tree, dest.parentId, dest.slot);
	const destListKey = listKey(dest.parentId, dest.slot);
	const destList = tree.lists.get(destListKey) ?? [];
	tree.lists.set(destListKey, destList);
	destList.splice(dest.index, 0, mapped.get(sourceRootId)!);
	reindexList(tree, dest.parentId, dest.slot);
}

function destinationList(tree: FlatTree, dest: Dest): string[] | null {
	if (dest.parentId === null) {
		return dest.slot === 'root' ? (tree.lists.get(listKey(null, 'root')) ?? []) : null;
	}
	if (!tree.nodes.has(dest.parentId)) return null;
	return tree.lists.get(listKey(dest.parentId, dest.slot)) ?? [];
}

function isValidIndex(index: number, length: number): boolean {
	return Number.isInteger(index) && index >= 0 && index <= length;
}

interface CommandOutcome {
	ok: boolean | undefined;
	code?: string;
	messageIsString?: boolean;
	selectedId?: string;
}

interface ModelStep {
	threw: false;
	result: CommandOutcome;
	document: BuilderDocument;
	immutable: true;
	queries: QueryExpectation[];
}

interface QueryExpectation {
	id: string;
	found: boolean;
	node: BuilderNode | null;
	location: LocationEntry | null;
	consistentReference: boolean;
}

const QUERY_PROBES = ['root-a', 'a1', 'a2', 'root-b', 'missing'];
const CROSS_SLOT_PROBES = ['root-a', 'a1', 'a2', 's1', 's2', 'root-b', 'missing'];

function modelQueries(
	tree: FlatTree,
	built: Map<string, BuilderNode>,
	probes: readonly string[] = QUERY_PROBES
): QueryExpectation[] {
	const ids = new Set<string>([...probes, ...orderedIds(tree)]);
	return [...ids].map((id) => {
		const loc = tree.locations.get(id);
		return {
			id,
			found: loc !== undefined,
			node: loc ? (built.get(id) ?? null) : null,
			location: loc ? { ...loc } : null,
			consistentReference: true
		};
	});
}

function modelStep(tree: FlatTree, op: Op): ModelStep {
	const unchanged = (code: string): ModelStep => {
		const built = materializeNodes(tree);
		return {
			threw: false,
			result: { ok: false, code, messageIsString: true },
			document: materialize(tree, built),
			immutable: true,
			queries: modelQueries(tree, built)
		};
	};
	if (op.kind === 'insert') {
		const incomingNode: BuilderNode = op.childId
			? {
					id: op.nodeId,
					type: 'Section',
					props: { tone: 'light' },
					slots: { content: [leaf(op.childId)] }
				}
			: leaf(op.nodeId);
		const incoming = flatTreeFrom({ version: 1, root: [incomingNode] });
		const incomingIds = subtreeIds(incoming, op.nodeId);
		for (const id of incomingIds) {
			if (tree.nodes.has(id)) return unchanged('duplicate-id');
		}
		const destList = destinationList(tree, op.dest);
		if (!destList) return unchanged('destination-not-found');
		if (!isValidIndex(op.dest.index, destList.length)) return unchanged('invalid-index');
		attachSubtree(tree, incoming, op.nodeId, incomingIds, op.dest);
		refreshPaths(tree);
		const built = materializeNodes(tree);
		return {
			threw: false,
			result: { ok: true, selectedId: op.nodeId },
			document: materialize(tree, built),
			immutable: true,
			queries: modelQueries(tree, built)
		};
	}

	if (op.kind === 'updateProps') {
		const meta = tree.nodes.get(op.id);
		if (!meta) return unchanged('node-not-found');
		meta.props = { ...op.props };
	} else if (op.kind === 'delete') {
		if (!tree.locations.has(op.id)) return unchanged('node-not-found');
		detachSubtree(tree, op.id);
		refreshPaths(tree);
		const built = materializeNodes(tree);
		return {
			threw: false,
			result: { ok: true },
			document: materialize(tree, built),
			immutable: true,
			queries: modelQueries(tree, built)
		};
	} else if (op.kind === 'duplicate') {
		const loc = tree.locations.get(op.id);
		if (!loc) return unchanged('node-not-found');
		const ids = subtreeIds(tree, op.id);
		const mapped = ids.map((_, i) => op.newIds[i] ?? `fallback-${i + 1}`);
		if (mapped.some((newId) => tree.nodes.has(newId))) return unchanged('duplicate-id');
		const subtree = snapshotSubtree(tree, op.id);
		attachSubtree(
			tree,
			subtree,
			op.id,
			mapped,
			{
				parentId: loc.parentId,
				slot: loc.slot,
				index: loc.index + 1
			},
			true
		);
		refreshPaths(tree);
		const built = materializeNodes(tree);
		return {
			threw: false,
			result: { ok: true, selectedId: mapped[0] },
			document: materialize(tree, built),
			immutable: true,
			queries: modelQueries(tree, built)
		};
	} else {
		const source = tree.locations.get(op.id);
		if (!source) return unchanged('node-not-found');
		if (op.dest.parentId && isAncestorOf(tree, op.id, op.dest.parentId)) {
			return unchanged('cycle');
		}
		const destList = destinationList(tree, op.dest);
		if (!destList) return unchanged('destination-not-found');
		if (!isValidIndex(op.dest.index, destList.length)) return unchanged('invalid-index');
		const sameList = source.parentId === op.dest.parentId && source.slot === op.dest.slot;
		const adjustedIndex =
			sameList && source.index < op.dest.index ? op.dest.index - 1 : op.dest.index;
		const subtree = snapshotSubtree(tree, op.id);
		detachSubtree(tree, op.id);
		attachSubtree(tree, subtree, op.id, subtreeIds(subtree, op.id), {
			...op.dest,
			index: adjustedIndex
		});
		refreshPaths(tree);
	}

	const built = materializeNodes(tree);
	return {
		threw: false,
		result: { ok: true, selectedId: op.id },
		document: materialize(tree, built),
		immutable: true,
		queries: modelQueries(tree, built)
	};
}

function eq(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

function exceptionInfo(error: unknown): { name: string; message: string } {
	return error instanceof Error
		? { name: error.name, message: error.message }
		: { name: 'NonError', message: String(error) };
}

function commandOutcomeOf(res: CommandResult): CommandOutcome {
	if (res.ok === true) {
		return res.selectedId === undefined
			? { ok: res.ok }
			: { ok: res.ok, selectedId: res.selectedId };
	}
	const error: { code?: string; message?: unknown } | undefined = res.error;
	return {
		ok: res.ok,
		code: error?.code,
		messageIsString: typeof error?.message === 'string'
	};
}

function observeDocumentQueries(
	doc: BuilderDocument,
	indexed: FlatTree,
	probes: readonly string[]
): QueryExpectation[] {
	return [...new Set<string>([...probes, ...indexed.nodes.keys()])].map((id) => {
		const node: BuilderNode | null | undefined = findNode(doc, id);
		const loc: NodeLocation | null | undefined = findNodeLocation(doc, id);
		return {
			id,
			found: node !== null,
			node: node as BuilderNode | null,
			location: (loc === null
				? null
				: { parentId: loc?.parentId, slot: loc?.slot, index: loc?.index }) as LocationEntry | null,
			consistentReference: loc === null ? node === null : loc?.node === node
		};
	});
}

function malformedVerdict(
	law: string,
	observations: ReadonlyArray<{ checkpoint: string; value: unknown }>
) {
	const malformedObs = observations
		.filter((o) => o.checkpoint === 'malformed')
		.map((o) => o.value as string);
	if (malformedObs.length === 0) return undefined;
	return differs('malformed', law, malformedObs[0], undefined, 'malformed document produced');
}

function checkModelSteps(
	law: string,
	observations: ReadonlyArray<{ checkpoint: string; value: unknown }>,
	expected: { steps: ModelStep[]; finalIds: string[] }
) {
	const malformed = malformedVerdict(law, observations);
	if (malformed) return malformed;

	const threwObs = observations
		.filter((o) => o.checkpoint === 'threw')
		.map((o) => o.value as false | { name: string; message: string });
	for (let i = 0; i < threwObs.length; i++) {
		const v = differs('threw', law, threwObs[i], expected.steps[i]?.threw, 'threw mismatch');
		if (v) return v;
	}

	const resultObs = observations
		.filter((o) => o.checkpoint === 'result')
		.map((o) => o.value as CommandOutcome | null);
	for (let i = 0; i < expected.steps.length; i++) {
		const v = differs('result', law, resultObs[i], expected.steps[i].result, 'result mismatch');
		if (v) return v;
	}

	const docObs = observations
		.filter((o) => o.checkpoint === 'document')
		.map((o) => o.value as BuilderDocument);
	for (let i = 0; i < expected.steps.length; i++) {
		const v = differs('document', law, docObs[i], expected.steps[i].document, 'document mismatch');
		if (v) return v;
	}

	const immObs = observations
		.filter((o) => o.checkpoint === 'immutable')
		.map((o) => o.value as boolean);
	for (let i = 0; i < expected.steps.length; i++) {
		const v = differs(
			'immutable',
			law,
			immObs[i],
			expected.steps[i].immutable,
			'immutable mismatch'
		);
		if (v) return v;
	}

	const queryObs = observations
		.filter((o) => o.checkpoint === 'queries')
		.map((o) => [...(o.value as QueryExpectation[])].sort((a, b) => a.id.localeCompare(b.id)));
	for (let i = 0; i < expected.steps.length; i++) {
		const v = differs(
			'queries',
			law,
			queryObs[i],
			[...expected.steps[i].queries].sort((a, b) => a.id.localeCompare(b.id)),
			'queries mismatch'
		);
		if (v) return v;
	}

	const finalObs = observations.find((o) => o.checkpoint === 'finalIds')?.value as string[];
	return differs('finalIds', law, finalObs, expected.finalIds, 'finalIds mismatch') ?? pass;
}

const generated = {
	arbitrary: planArb,
	states: [
		'nested-hit',
		'missing-id',
		'duplicate-nested-id',
		'invalid-destination',
		'invalid-index',
		'move-cycle',
		'same-slot-reorder'
	],
	runs: 20,
	fixedSeeds: [1, 2, 3],
	bases: 3,
	constructed: [
		{
			name: 'nested-hit',
			enters: ['nested-hit'],
			build: () => ({
				ops: [
					{
						kind: 'insert' as const,
						nodeId: 'x',
						dest: { parentId: 'root-a', slot: 'content', index: 1 }
					}
				]
			})
		},
		{
			name: 'missing-id',
			enters: ['missing-id'],
			build: () => ({ ops: [{ kind: 'delete' as const, id: 'missing' }] })
		},
		{
			name: 'duplicate-nested-id',
			enters: ['duplicate-nested-id'],
			build: () => ({
				ops: [
					{
						kind: 'insert' as const,
						nodeId: 'a1',
						dest: { parentId: null, slot: 'root', index: 0 }
					},
					{ kind: 'duplicate' as const, id: 'root-b', newIds: ['a1'] }
				]
			})
		},
		{
			name: 'duplicate-descendant-id',
			enters: ['duplicate-nested-id'],
			build: () => ({
				ops: [
					{
						kind: 'insert' as const,
						nodeId: 'x',
						childId: 'y',
						dest: { parentId: null, slot: 'root', index: 2 }
					},
					{
						kind: 'insert' as const,
						nodeId: 'z',
						childId: 'a1',
						dest: { parentId: null, slot: 'root', index: 3 }
					}
				]
			})
		},
		{
			name: 'invalid-destination',
			enters: ['invalid-destination'],
			build: () => ({
				ops: [
					{
						kind: 'insert' as const,
						nodeId: 'x',
						dest: { parentId: 'missing', slot: 'root', index: 0 }
					},
					{ kind: 'move' as const, id: 'a1', dest: { parentId: null, slot: 'content', index: 0 } }
				]
			})
		},
		{
			name: 'invalid-index',
			enters: ['invalid-index'],
			build: () => ({
				ops: [
					{
						kind: 'insert' as const,
						nodeId: 'x',
						dest: { parentId: null, slot: 'root', index: 4 }
					},
					{
						kind: 'move' as const,
						id: 'root-b',
						dest: { parentId: 'root-a', slot: 'content', index: -1 }
					}
				]
			})
		},
		{
			name: 'move-cycle',
			enters: ['move-cycle'],
			build: () => ({
				ops: [
					{
						kind: 'move' as const,
						id: 'root-a',
						dest: { parentId: 'a1', slot: 'content', index: 0 }
					},
					{ kind: 'move' as const, id: 'a1', dest: { parentId: 'a1', slot: 'content', index: 0 } }
				]
			})
		},
		{
			name: 'same-slot-reorder',
			enters: ['same-slot-reorder'],
			build: () => ({
				ops: [
					{
						kind: 'move' as const,
						id: 'a1',
						dest: { parentId: 'root-a', slot: 'content', index: 0 }
					},
					{
						kind: 'move' as const,
						id: 'a1',
						dest: { parentId: 'root-a', slot: 'content', index: 2 }
					},
					{
						kind: 'move' as const,
						id: 'root-b',
						dest: { parentId: 'root-a', slot: 'content', index: 2 }
					},
					{ kind: 'move' as const, id: 'a1', dest: { parentId: null, slot: 'root', index: 2 } }
				]
			})
		}
	]
} as const;

oracleProperty<Plan, { steps: ModelStep[]; finalIds: string[] }, Plan>({
	id: OPERATIONS_LAW,
	law: {
		statement:
			'insert/update/delete/duplicate/move return their documented structured success or typed rejection outcomes without throwing, preserve full document content and sibling order, prevent cycles, keep source inputs unmutated, and agree with the flat/path-indexed model on findNode and findNodeLocation for every node and missing IDs.',
		authority:
			'User-approved Oracle law set; src/lib/core/tree.ts public command/query contract and tree.test.ts regression evidence',
		limits:
			'Mixed generated operation grammar over a fixed small document: insert/update/delete/duplicate/move sequences (length 0–6) freely mix valid and invalid IDs, parentIds (null, existing, nested, missing), slot names (root, content, missing), and integer indices (-1..4); rejected outcomes are expected contract results. Inserted nodes are leaves or two-node subtrees; duplicate uses a deterministic injected ID factory (fallback-k when exhausted) while the default factory is covered by tree-duplicate-default-ids. Props use replace semantics, not merge. The model distinguishes an absent slots property from an explicit slots: undefined for both round-trip and public command behavior. Internal representation, call counts, and performance are excluded. Cross-slot same-parent moves with two non-empty slots are covered by tree-cross-slot-move. Residual gap mutants are unreachable defensive branches in src/lib/core/tree.ts, not public behavior gaps: insertNode destination-not-found after getDestinationChildren (L182); removeAtLocation children-missing guard (L201) and null result (L201); deleteNode node-not-found after removeAtLocation (L214); moveNode removeAtLocation failure (L261) and its node-not-found results (L261). These cannot be reached through validated public command inputs because findNodeLocation/findNode already guarantee the source exists and getDestinationChildren already validates the destination.'
	},
	histories: generated,
	resolve: (plan) => plan,
	model: (plan) => {
		const tree = flatTreeFrom(baseDoc());
		const steps = plan.ops.map((op) => modelStep(tree, op));
		return { steps, finalIds: orderedIds(tree) };
	},
	driver: (plan, observe) => {
		let doc = baseDoc();
		for (const op of plan.ops) {
			const inputDoc = doc;
			const inputSnapshot = structuredClone(doc);
			const moveSource = op.kind === 'move' ? findNodeLocation(doc, op.id) : null;
			let res: CommandResult | undefined;
			let exception: { name: string; message: string } | undefined;
			try {
				switch (op.kind) {
					case 'insert':
						res = insertNode(
							doc,
							op.childId
								? {
										id: op.nodeId,
										type: 'Section',
										props: { tone: 'light' },
										slots: { content: [leaf(op.childId)] }
									}
								: leaf(op.nodeId),
							op.dest
						);
						break;
					case 'updateProps':
						res = updateNodeProps(doc, op.id, op.props);
						break;
					case 'delete':
						res = deleteNode(doc, op.id);
						break;
					case 'duplicate':
						res = duplicateNode(
							doc,
							op.id,
							(() => {
								let i = 0;
								return () => op.newIds[i++] ?? `fallback-${i}`;
							})()
						);
						break;
					case 'move':
						res = moveNode(doc, op.id, op.dest);
						break;
				}
			} catch (error) {
				exception = exceptionInfo(error);
			}

			observe('threw', exception ?? false);
			if (exception || !res) {
				observe('result', null);
			} else {
				const outcome: CommandOutcome = commandOutcomeOf(res);
				observe('result', outcome);
				if (res.ok === true) {
					doc = res.document;
					if (
						op.kind === 'move' &&
						moveSource &&
						moveSource.parentId === op.dest.parentId &&
						moveSource.slot === op.dest.slot
					) {
						observe('reach', 'same-slot-reorder');
					}
				}
				if (outcome.ok === false && outcome.code !== undefined) {
					const reachByCode: Record<string, string> = {
						'duplicate-id': 'duplicate-nested-id',
						'destination-not-found': 'invalid-destination',
						'invalid-index': 'invalid-index',
						cycle: 'move-cycle'
					};
					const state = reachByCode[outcome.code];
					if (state) observe('reach', state);
				}
			}

			observe('immutable', eq(inputSnapshot, inputDoc));
			const indexed = flatTreeFrom(doc);
			if (indexed.malformed !== undefined) {
				observe('malformed', indexed.malformed);
				return;
			}
			observe('document', structuredClone(doc));
			const queries = observeDocumentQueries(doc, indexed, QUERY_PROBES);
			if (queries.some((q) => q.found && q.location !== null && q.location.parentId !== null)) {
				observe('reach', 'nested-hit');
			}
			const missingProbe = queries.find((q) => q.id === 'missing');
			if (missingProbe && !missingProbe.found && missingProbe.location === null) {
				observe('reach', 'missing-id');
			}
			observe('queries', queries);
		}
		observe('finalIds', orderedIds(flatTreeFrom(doc)));
	},
	check: (_plan, observations, expected) => checkModelSteps(OPERATIONS_LAW, observations, expected),
	calibrations: [
		{
			name: 'wrong-result',
			law: OPERATIONS_LAW,
			history: { constructed: 'duplicate-nested-id' },
			difference: 'result',
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'result') return o;
					const v = o.value as CommandOutcome;
					return { ...o, value: { ...v, ok: !v.ok } };
				})
		},
		{
			name: 'wrong-error-code',
			law: OPERATIONS_LAW,
			history: { constructed: 'duplicate-nested-id' },
			difference: 'result',
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'result') return o;
					const v = o.value as CommandOutcome;
					return v.ok ? o : { ...o, value: { ...v, code: 'node-not-found' } };
				})
		},
		{
			name: 'wrong-error-ok-flag',
			law: OPERATIONS_LAW,
			history: { constructed: 'duplicate-nested-id' },
			difference: 'result',
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'result') return o;
					const v = o.value as CommandOutcome;
					return v.ok ? o : { ...o, value: { ...v, ok: true } };
				})
		},
		{
			name: 'missing-error-message',
			law: OPERATIONS_LAW,
			history: { constructed: 'duplicate-nested-id' },
			difference: 'result',
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'result') return o;
					const v = o.value as CommandOutcome;
					return v.ok ? o : { ...o, value: { ...v, messageIsString: false } };
				})
		},
		{
			name: 'undefined-missing-location',
			law: OPERATIONS_LAW,
			history: { constructed: 'nested-hit' },
			difference: 'queries',
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'queries') return o;
					const queries = o.value as QueryExpectation[];
					return {
						...o,
						value: queries.map((q) => (q.id === 'missing' ? { ...q, location: undefined } : q))
					};
				})
		},
		{
			name: 'wrong-nested-location',
			law: OPERATIONS_LAW,
			history: { constructed: 'nested-hit' },
			difference: 'queries',
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'queries') return o;
					const queries = o.value as Array<QueryExpectation & { consistentReference?: boolean }>;
					return {
						...o,
						value: queries.map((q) =>
							q.location && q.location.parentId !== null
								? { ...q, location: { ...q.location, index: q.location.index + 1 } }
								: q
						)
					};
				})
		},
		{
			name: 'wrong-document-order',
			law: OPERATIONS_LAW,
			history: { constructed: 'nested-hit' },
			difference: 'document',
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'document') return o;
					const doc = o.value as BuilderDocument;
					return { ...o, value: { ...doc, root: [...doc.root].reverse() } };
				})
		}
	],
	owns: ['src/lib/core/tree.ts']
});

// Law 2: default duplicateNode ID factory (no injected idFactory).
interface DefaultDuplicatePlan {
	targetId: 'root-a' | 'a1' | 'root-b';
	copies: number;
}

interface ShapeEntry {
	type: string;
	props: BuilderProps;
	// Positional child references (e.g. "content:0"), never generated UUIDs, so traces stay deterministic.
	children: string[];
}

function subtreeShape(tree: FlatTree, rootId: string): ShapeEntry[] {
	return subtreeIds(tree, rootId).map((id) => {
		const meta = tree.nodes.get(id)!;
		return {
			type: meta.type,
			props: { ...meta.props },
			children: Array.isArray(meta.slots)
				? meta.slots.flatMap((slot) =>
						(tree.lists.get(listKey(id, slot)) ?? []).map((_, index) => `${slot}:${index}`)
					)
				: []
		};
	});
}

const defaultDuplicateHistories = {
	arbitrary: fc.record({
		targetId: fc.constantFrom('root-a' as const, 'a1' as const, 'root-b' as const),
		copies: fc.integer({ min: 1, max: 3 })
	}),
	states: ['default-duplicate'],
	runs: 15,
	fixedSeeds: [1, 2, 3],
	bases: 3,
	constructed: [
		{
			name: 'default-duplicate-subtree',
			enters: ['default-duplicate'],
			build: () => ({ targetId: 'root-a' as const, copies: 2 })
		},
		{
			name: 'default-duplicate-leaf',
			enters: ['default-duplicate'],
			build: () => ({ targetId: 'root-b' as const, copies: 3 })
		}
	]
} as const;

oracleProperty<
	DefaultDuplicatePlan,
	{
		steps: Array<{
			threw: false;
			resultOk: true;
			immutable: true;
			originalPreserved: true;
			expectedShape: ShapeEntry[];
		}>;
	},
	DefaultDuplicatePlan
>({
	id: DEFAULT_DUPLICATE_LAW,
	law: {
		statement:
			'duplicateNode called without an injected ID factory generates unique IDs for every copied node (distinct from all pre-existing and original IDs), inserts the copy immediately after the original with identical type/props/slot content, preserves the original subtree and its location, and does not mutate the source document.',
		authority:
			'User-approved Oracle law set; src/lib/core/tree.ts duplicateNode default crypto.randomUUID factory contract',
		limits:
			'Duplicates the root section, a nested leaf, or a root leaf 1–3 times from the base document; asserts structural content copy and global ID uniqueness rather than UUID format/entropy. Internal representation, call counts, and performance are excluded.'
	},
	histories: defaultDuplicateHistories,
	resolve: (plan) => plan,
	model: (plan) => {
		const tree = flatTreeFrom(baseDoc());
		const originalIds = subtreeIds(tree, plan.targetId);
		const expectedShape = subtreeShape(tree, plan.targetId);
		const originalLocations = originalIds.map((id) => tree.locations.get(id)!);
		const steps = Array.from({ length: plan.copies }, () => {
			const subtree = snapshotSubtree(tree, plan.targetId);
			const fresh = originalIds.map((_, i) => `fresh-copy-${i}`);
			attachSubtree(
				tree,
				subtree,
				plan.targetId,
				fresh,
				{
					parentId: originalLocations[0].parentId,
					slot: originalLocations[0].slot,
					index: originalLocations[0].index + 1
				},
				true
			);
			refreshPaths(tree);
			return {
				threw: false as const,
				resultOk: true as const,
				immutable: true as const,
				originalPreserved: true as const,
				expectedShape
			};
		});
		return { steps };
	},
	driver: (plan, observe) => {
		let doc = baseDoc();
		for (let i = 0; i < plan.copies; i++) {
			const inputDoc = doc;
			const snapshot = structuredClone(doc);
			const beforeTree = flatTreeFrom(doc);
			const beforeIds = orderedIds(beforeTree);
			const originalIds = subtreeIds(beforeTree, plan.targetId);
			const originalLoc = beforeTree.locations.get(plan.targetId)!;

			let res: CommandResult | undefined;
			let exception: { name: string; message: string } | undefined;
			try {
				res = duplicateNode(doc, plan.targetId);
			} catch (error) {
				exception = exceptionInfo(error);
			}
			observe('threw', exception ?? false);
			if (exception || !res) {
				observe('result', null);
				continue;
			}
			observe('result', {
				ok: res.ok,
				code: res.ok ? undefined : res.error.code,
				selectedIsFresh:
					res.ok && res.selectedId !== undefined && !beforeIds.includes(res.selectedId)
			});
			if (!res.ok) {
				observe('immutable', eq(snapshot, inputDoc));
				continue;
			}

			doc = res.document;
			const afterTree = flatTreeFrom(doc);
			if (afterTree.malformed !== undefined) {
				observe('malformed', afterTree.malformed);
				return;
			}
			const afterIds = orderedIds(afterTree);
			const copyRootId = res.selectedId!;
			const copyIds = subtreeIds(afterTree, copyRootId);
			const originalPreserved =
				eq(afterTree.locations.get(plan.targetId), originalLoc) &&
				originalIds.every((id) => {
					const beforeMeta = beforeTree.nodes.get(id)!;
					const afterMeta = afterTree.nodes.get(id);
					return (
						afterMeta !== undefined &&
						afterMeta.type === beforeMeta.type &&
						eq(afterMeta.props, beforeMeta.props) &&
						eq(afterMeta.slots, beforeMeta.slots)
					);
				});

			observe('idCounts', {
				before: beforeIds.length,
				after: afterIds.length,
				copy: copyIds.length
			});
			observe('uniqueIds', new Set(afterIds).size === afterIds.length);
			observe(
				'freshCopyIds',
				copyIds.every((id) => !beforeIds.includes(id))
			);
			observe('copyShape', subtreeShape(afterTree, copyRootId));
			observe('originalPreserved', originalPreserved);
			observe('immutable', eq(snapshot, inputDoc));
			observe('reach', 'default-duplicate');
		}
	},

	check: (_plan, observations, expected) => {
		const malformed = malformedVerdict(DEFAULT_DUPLICATE_LAW, observations);
		if (malformed) return malformed;

		const threwObs = observations
			.filter((o) => o.checkpoint === 'threw')
			.map((o) => o.value as false | { name: string; message: string });
		for (let i = 0; i < threwObs.length; i++) {
			const v = differs(
				'threw',
				DEFAULT_DUPLICATE_LAW,
				threwObs[i],
				expected.steps[i]?.threw,
				'threw mismatch'
			);
			if (v) return v;
		}

		const resultObs = observations
			.filter((o) => o.checkpoint === 'result')
			.map(
				(o) =>
					o.value as {
						ok: boolean;
						code?: string;
						selectedIsFresh: boolean;
					} | null
			);
		for (let i = 0; i < expected.steps.length; i++) {
			const actual = resultObs[i];
			const v =
				differs(
					'result.ok',
					DEFAULT_DUPLICATE_LAW,
					actual?.ok,
					expected.steps[i].resultOk,
					'result.ok mismatch'
				) ??
				differs(
					'result.code',
					DEFAULT_DUPLICATE_LAW,
					actual?.code,
					undefined,
					'result.code mismatch'
				) ??
				differs(
					'result.selectedIsFresh',
					DEFAULT_DUPLICATE_LAW,
					actual?.selectedIsFresh,
					true,
					'result.selectedIsFresh mismatch'
				);
			if (v) return v;
		}

		const countsObs = observations
			.filter((o) => o.checkpoint === 'idCounts')
			.map((o) => o.value as { before: number; after: number; copy: number });
		const uniqueObs = observations
			.filter((o) => o.checkpoint === 'uniqueIds')
			.map((o) => o.value as boolean);
		const freshObs = observations
			.filter((o) => o.checkpoint === 'freshCopyIds')
			.map((o) => o.value as boolean);
		const copyShapeObs = observations
			.filter((o) => o.checkpoint === 'copyShape')
			.map((o) => o.value as ShapeEntry[]);
		const preservedObs = observations
			.filter((o) => o.checkpoint === 'originalPreserved')
			.map((o) => o.value as boolean);
		const immObs = observations
			.filter((o) => o.checkpoint === 'immutable')
			.map((o) => o.value as boolean);

		for (let i = 0; i < expected.steps.length; i++) {
			const counts = countsObs[i] ?? { before: 0, after: 0, copy: 0 };
			const expectedShape = expected.steps[i].expectedShape;
			const v =
				differs(
					'originalPreserved',
					DEFAULT_DUPLICATE_LAW,
					preservedObs[i],
					expected.steps[i].originalPreserved,
					'originalPreserved mismatch'
				) ??
				differs(
					'immutable',
					DEFAULT_DUPLICATE_LAW,
					immObs[i],
					expected.steps[i].immutable,
					'immutable mismatch'
				) ??
				differs('uniqueIds', DEFAULT_DUPLICATE_LAW, uniqueObs[i], true, 'uniqueIds mismatch') ??
				differs(
					'idCounts.after',
					DEFAULT_DUPLICATE_LAW,
					counts.after,
					counts.before + expectedShape.length,
					'idCounts.after mismatch'
				) ??
				differs(
					'idCounts.copy',
					DEFAULT_DUPLICATE_LAW,
					counts.copy,
					expectedShape.length,
					'idCounts.copy mismatch'
				) ??
				differs(
					'freshCopyIds',
					DEFAULT_DUPLICATE_LAW,
					freshObs[i],
					true,
					'freshCopyIds mismatch'
				) ??
				differs(
					'copyShape',
					DEFAULT_DUPLICATE_LAW,
					copyShapeObs[i],
					expectedShape,
					'copyShape mismatch'
				);
			if (v) return v;
		}
		return pass;
	},
	calibrations: [
		{
			name: 'default-id-collision',
			law: DEFAULT_DUPLICATE_LAW,
			history: { constructed: 'default-duplicate-subtree' },
			difference: 'uniqueIds',
			corrupt: (trace) =>
				trace.map((o) => (o.checkpoint === 'uniqueIds' ? { ...o, value: false } : o))
		},
		{
			name: 'default-duplicate-content-drift',
			law: DEFAULT_DUPLICATE_LAW,
			history: { constructed: 'default-duplicate-subtree' },
			difference: 'copyShape',
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'copyShape') return o;
					const shape = o.value as ShapeEntry[];
					return {
						...o,
						value: shape.map((entry, index) =>
							index === 0 ? { ...entry, children: entry.children.slice(0, -1) } : entry
						)
					};
				})
		},
		{
			name: 'default-duplicate-loses-original',
			law: DEFAULT_DUPLICATE_LAW,
			history: { constructed: 'default-duplicate-subtree' },
			difference: 'originalPreserved',
			corrupt: (trace) =>
				trace.map((o) => (o.checkpoint === 'originalPreserved' ? { ...o, value: false } : o))
		}
	],
	owns: ['src/lib/core/tree.ts']
});

// Law 3: moving between two slots of the same parent when both sibling lists are non-empty.
interface CrossSlotMove {
	id: 'a1' | 'a2' | 's1' | 's2' | 'x' | 'missing';
	to: 'content' | 'aside';
	index: number;
}

interface CrossSlotPlan {
	insertExtra: boolean;
	moves: CrossSlotMove[];
}

const crossSlotBaseDoc = (): BuilderDocument => ({
	version: 1,
	root: [
		{
			id: 'root-a',
			type: 'Section',
			props: { tone: 'light' },
			slots: {
				content: [leaf('a1'), leaf('a2')],
				aside: [leaf('s1'), leaf('s2')]
			}
		},
		leaf('root-b')
	]
});

function crossSlotModelStep(tree: FlatTree, move: CrossSlotMove): ModelStep {
	const unchanged = (code: string): ModelStep => {
		const built = materializeNodes(tree);
		return {
			threw: false,
			result: { ok: false, code, messageIsString: true },
			document: materialize(tree, built),
			immutable: true,
			queries: modelQueries(tree, built, CROSS_SLOT_PROBES)
		};
	};

	const source = tree.locations.get(move.id);
	if (!source) return unchanged('node-not-found');
	const destList = destinationList(tree, {
		parentId: 'root-a',
		slot: move.to,
		index: move.index
	});
	if (!destList) return unchanged('destination-not-found');
	if (!isValidIndex(move.index, destList.length)) return unchanged('invalid-index');

	// Sibling lists in the flat model: only a same-list forward move shifts the target left by one.
	const sameList = source.parentId === 'root-a' && source.slot === move.to;
	const targetIndex = sameList && source.index < move.index ? move.index - 1 : move.index;
	const subtree = snapshotSubtree(tree, move.id);
	detachSubtree(tree, move.id);
	attachSubtree(tree, subtree, move.id, [move.id], {
		parentId: 'root-a',
		slot: move.to,
		index: targetIndex
	});
	refreshPaths(tree);
	const built = materializeNodes(tree);
	return {
		threw: false,
		result: { ok: true, selectedId: move.id },
		document: materialize(tree, built),
		immutable: true,
		queries: modelQueries(tree, built, CROSS_SLOT_PROBES)
	};
}

const crossSlotMoveArb = fc.record({
	id: fc.constantFrom('a1', 'a2', 's1', 's2', 'x', 'missing'),
	to: fc.constantFrom('content' as const, 'aside' as const),
	index: fc.integer({ min: -1, max: 3 })
});

oracleProperty<CrossSlotPlan, { steps: ModelStep[]; finalIds: string[] }, CrossSlotPlan>({
	id: CROSS_SLOT_MOVE_LAW,
	law: {
		statement:
			'moveNode between two distinct slots of the same parent with non-empty sibling lists inserts at the exact requested destination index without shifting for source removal, while same-list forward moves still shift left by one and rejections return structured command errors.',
		authority:
			'User-approved Oracle law set; src/lib/core/tree.ts moveNode contract and tree.test.ts regression evidence',
		limits:
			'Two-slot Section fixture (root-a: content=[a1,a2], aside=[s1,s2]) with optional inserted leaf x and sequences of 1–4 moves (including same-slot controls, missing IDs, and invalid indices); generated UUIDs, internal representations, and performance are excluded.'
	},
	histories: {
		arbitrary: fc.record({
			insertExtra: fc.boolean(),
			moves: fc.array(crossSlotMoveArb, { minLength: 1, maxLength: 4 })
		}),
		states: ['forward-append', 'backward-prepend', 'same-slot-control', 'cross-slot-rejected'],
		runs: 12,
		fixedSeeds: [1, 2, 3],
		bases: 2,
		constructed: [
			{
				name: 'forward-cross-slot-append',
				enters: ['forward-append'],
				build: () => ({
					insertExtra: false,
					moves: [{ id: 'a1' as const, to: 'aside' as const, index: 2 }]
				})
			},
			{
				name: 'backward-cross-slot-prepend',
				enters: ['backward-prepend'],
				build: () => ({
					insertExtra: false,
					moves: [
						{ id: 'a1' as const, to: 'aside' as const, index: 2 },
						{ id: 's1' as const, to: 'content' as const, index: 1 }
					]
				})
			},
			{
				name: 'same-slot-control',
				enters: ['same-slot-control'],
				build: () => ({
					insertExtra: false,
					moves: [{ id: 'a1' as const, to: 'content' as const, index: 2 }]
				})
			},
			{
				name: 'cross-slot-rejected',
				enters: ['cross-slot-rejected'],
				build: () => ({
					insertExtra: false,
					moves: [
						{ id: 'a1' as const, to: 'aside' as const, index: 3 },
						{ id: 'missing' as const, to: 'aside' as const, index: 0 }
					]
				})
			}
		]
	},
	resolve: (plan) => plan,
	model: (plan) => {
		const tree = flatTreeFrom(crossSlotBaseDoc());
		const steps: ModelStep[] = [];
		if (plan.insertExtra) {
			const dest = { parentId: 'root-a', slot: 'content', index: 1 };
			attachSubtree(tree, flatTreeFrom({ version: 1, root: [leaf('x')] }), 'x', ['x'], dest);
			refreshPaths(tree);
			const built = materializeNodes(tree);
			steps.push({
				threw: false,
				result: { ok: true, selectedId: 'x' },
				document: materialize(tree, built),
				immutable: true,
				queries: modelQueries(tree, built, CROSS_SLOT_PROBES)
			});
		}
		for (const move of plan.moves) steps.push(crossSlotModelStep(tree, move));
		return { steps, finalIds: orderedIds(tree) };
	},
	driver: (plan, observe) => {
		let doc = crossSlotBaseDoc();
		const runStep = (op: 'insert' | 'move', move: CrossSlotMove) => {
			const inputDoc = doc;
			const inputSnapshot = structuredClone(doc);
			const beforeLoc = op === 'move' ? findNodeLocation(doc, move.id) : null;
			const res: CommandResult =
				op === 'insert'
					? insertNode(doc, leaf('x'), { parentId: 'root-a', slot: 'content', index: 1 })
					: moveNode(doc, move.id, { parentId: 'root-a', slot: move.to, index: move.index });
			if (res.ok === true) doc = res.document;
			observe('threw', false);
			observe('result', commandOutcomeOf(res));
			observe('immutable', eq(inputSnapshot, inputDoc));
			const indexed = flatTreeFrom(doc);
			if (indexed.malformed !== undefined) {
				observe('malformed', indexed.malformed);
				return;
			}
			observe('document', structuredClone(doc));
			const queries = observeDocumentQueries(doc, indexed, CROSS_SLOT_PROBES);
			if (res.ok === false) {
				observe('reach', 'cross-slot-rejected');
			} else if (op === 'move' && beforeLoc) {
				if (beforeLoc.slot === move.to) {
					observe('reach', 'same-slot-control');
				} else if (beforeLoc.index === 0 && move.index >= 2) {
					observe('reach', 'forward-append');
				} else if (move.index <= 1) {
					observe('reach', 'backward-prepend');
				}
			}
			observe('queries', queries);
		};
		if (plan.insertExtra) {
			runStep('insert', { id: 'x', to: 'content', index: 1 });
		}
		for (const move of plan.moves) runStep('move', move);
		observe('finalIds', orderedIds(flatTreeFrom(doc)));
	},
	check: (_plan, observations, expected) =>
		checkModelSteps(CROSS_SLOT_MOVE_LAW, observations, expected),
	calibrations: [
		{
			name: 'wrong-cross-slot-position',
			law: CROSS_SLOT_MOVE_LAW,
			history: { constructed: 'forward-cross-slot-append' },
			difference: 'document',
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'document') return o;
					const doc = o.value as BuilderDocument;
					const rootA = doc.root[0];
					if (!rootA.slots?.aside) return o;
					const aside = [...rootA.slots.aside].reverse();
					return {
						...o,
						value: {
							...doc,
							root: [{ ...rootA, slots: { ...rootA.slots, aside } }, ...doc.root.slice(1)]
						}
					};
				})
		},
		{
			name: 'wrong-cross-slot-query-index',
			law: CROSS_SLOT_MOVE_LAW,
			history: { constructed: 'forward-cross-slot-append' },
			difference: 'queries',
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'queries') return o;
					const queries = o.value as QueryExpectation[];
					return {
						...o,
						value: queries.map((q) =>
							q.id === 'a1' && q.location
								? { ...q, location: { ...q.location, index: q.location.index - 1 } }
								: q
						)
					};
				})
		},
		{
			name: 'wrong-cross-slot-rejection',
			law: CROSS_SLOT_MOVE_LAW,
			history: { constructed: 'cross-slot-rejected' },
			difference: 'result',
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'result') return o;
					const v = o.value as CommandOutcome;
					return v.ok ? o : { ...o, value: { ok: true } };
				})
		}
	],
	owns: ['src/lib/core/tree.ts']
});
