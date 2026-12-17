import type { BuilderDocument, BuilderNode, BuilderProps } from '../types.js';

export interface NodeDestination {
	parentId: string | null;
	slot: string;
	index: number;
}

export interface NodeLocation extends NodeDestination {
	node: BuilderNode;
}

export interface BuilderCommandError {
	code:
		| 'node-not-found'
		| 'destination-not-found'
		| 'duplicate-id'
		| 'cycle'
		| 'invalid-index'
		| 'readonly'
		| 'invalid-document';
	message: string;
}

export type CommandResult =
	| { ok: true; document: BuilderDocument; selectedId?: string }
	| { ok: false; error: BuilderCommandError };

function commandError(code: BuilderCommandError['code'], message: string): CommandResult {
	return { ok: false, error: { code, message } };
}

function visitNodes(nodes: readonly BuilderNode[], visit: (node: BuilderNode) => boolean): boolean {
	for (const node of nodes) {
		if (visit(node)) return true;
		for (const children of Object.values(node.slots ?? {})) {
			if (visitNodes(children, visit)) return true;
		}
	}
	return false;
}

export function findNode(document: BuilderDocument, id: string): BuilderNode | null {
	let match: BuilderNode | null = null;
	visitNodes(document.root, (node) => {
		if (node.id !== id) return false;
		match = node;
		return true;
	});
	return match;
}

function findLocationIn(
	nodes: readonly BuilderNode[],
	id: string,
	parentId: string | null,
	slot: string
): NodeLocation | null {
	for (let index = 0; index < nodes.length; index += 1) {
		const node = nodes[index];
		if (node.id === id) return { node, parentId, slot, index };
		for (const [slotName, children] of Object.entries(node.slots ?? {})) {
			const nested = findLocationIn(children, id, node.id, slotName);
			if (nested) return nested;
		}
	}
	return null;
}

export function findNodeLocation(document: BuilderDocument, id: string): NodeLocation | null {
	return findLocationIn(document.root, id, null, 'root');
}

function nodeContainsId(node: BuilderNode, id: string): boolean {
	if (node.id === id) return true;
	return Object.values(node.slots ?? {}).some((children) =>
		children.some((child) => nodeContainsId(child, id))
	);
}

function collectIds(node: BuilderNode, ids: string[] = []): string[] {
	ids.push(node.id);
	for (const children of Object.values(node.slots ?? {})) {
		for (const child of children) collectIds(child, ids);
	}
	return ids;
}

function mapNode(
	node: BuilderNode,
	id: string,
	update: (node: BuilderNode) => BuilderNode
): [BuilderNode, boolean] {
	if (node.id === id) return [update(node), true];

	for (const [slotName, children] of Object.entries(node.slots ?? {})) {
		for (let index = 0; index < children.length; index += 1) {
			const [nextChild, changed] = mapNode(children[index], id, update);
			if (!changed) continue;
			const nextChildren = [...children];
			nextChildren[index] = nextChild;
			return [
				{
					...node,
					slots: { ...node.slots, [slotName]: nextChildren }
				},
				true
			];
		}
	}

	return [node, false];
}

function updateNode(
	document: BuilderDocument,
	id: string,
	update: (node: BuilderNode) => BuilderNode
): BuilderDocument | null {
	for (let index = 0; index < document.root.length; index += 1) {
		const [nextNode, changed] = mapNode(document.root[index], id, update);
		if (!changed) continue;
		const root = [...document.root];
		root[index] = nextNode;
		return { ...document, root };
	}
	return null;
}

function getDestinationChildren(
	document: BuilderDocument,
	destination: NodeDestination
): readonly BuilderNode[] | null {
	if (destination.parentId === null) return destination.slot === 'root' ? document.root : null;
	const parent = findNode(document, destination.parentId);
	if (!parent) return null;
	return parent.slots?.[destination.slot] ?? [];
}

function replaceDestinationChildren(
	document: BuilderDocument,
	destination: NodeDestination,
	children: BuilderNode[]
): BuilderDocument | null {
	if (destination.parentId === null) {
		return destination.slot === 'root' ? { ...document, root: children } : null;
	}
	return updateNode(document, destination.parentId, (parent) => ({
		...parent,
		slots: { ...parent.slots, [destination.slot]: children }
	}));
}

function isValidIndex(index: number, length: number): boolean {
	return Number.isInteger(index) && index >= 0 && index <= length;
}

export function insertNode(
	document: BuilderDocument,
	node: BuilderNode,
	destination: NodeDestination
): CommandResult {
	for (const id of collectIds(node)) {
		if (findNode(document, id)) {
			return commandError('duplicate-id', `Node ID "${id}" is already present in document.`);
		}
	}

	const children = getDestinationChildren(document, destination);
	if (!children) {
		return commandError('destination-not-found', 'Destination parent or root slot does not exist.');
	}
	if (!isValidIndex(destination.index, children.length)) {
		return commandError('invalid-index', `Destination index ${destination.index} is out of range.`);
	}

	const nextChildren = [...children];
	nextChildren.splice(destination.index, 0, node);
	const nextDocument = replaceDestinationChildren(document, destination, nextChildren);
	return nextDocument
		? { ok: true, document: nextDocument, selectedId: node.id }
		: commandError('destination-not-found', 'Destination parent or root slot does not exist.');
}

export function updateNodeProps(
	document: BuilderDocument,
	id: string,
	props: BuilderProps
): CommandResult {
	const nextDocument = updateNode(document, id, (node) => ({ ...node, props: { ...props } }));
	return nextDocument
		? { ok: true, document: nextDocument, selectedId: id }
		: commandError('node-not-found', `Node "${id}" was not found.`);
}

function removeAtLocation(
	document: BuilderDocument,
	location: NodeLocation
): { document: BuilderDocument; node: BuilderNode } | null {
	const children = getDestinationChildren(document, location);
	if (!children) return null;
	const nextChildren = [...children];
	const [node] = nextChildren.splice(location.index, 1);
	const nextDocument = replaceDestinationChildren(document, location, nextChildren);
	return nextDocument && node ? { document: nextDocument, node } : null;
}

export function deleteNode(document: BuilderDocument, id: string): CommandResult {
	const location = findNodeLocation(document, id);
	if (!location) return commandError('node-not-found', `Node "${id}" was not found.`);
	const removed = removeAtLocation(document, location);
	return removed
		? { ok: true, document: removed.document }
		: commandError('node-not-found', `Node "${id}" was not found.`);
}

function cloneWithNewIds(node: BuilderNode, idFactory: () => string): BuilderNode {
	const id = idFactory();
	const slots = node.slots
		? Object.fromEntries(
				Object.entries(node.slots).map(([name, children]) => [
					name,
					children.map((child) => cloneWithNewIds(child, idFactory))
				])
			)
		: undefined;
	return { ...node, id, props: { ...node.props }, slots };
}

export function duplicateNode(
	document: BuilderDocument,
	id: string,
	idFactory: () => string = () => crypto.randomUUID()
): CommandResult {
	const location = findNodeLocation(document, id);
	if (!location) return commandError('node-not-found', `Node "${id}" was not found.`);
	const copy = cloneWithNewIds(location.node, idFactory);
	return insertNode(document, copy, { ...location, index: location.index + 1 });
}

export function moveNode(
	document: BuilderDocument,
	id: string,
	destination: NodeDestination
): CommandResult {
	const source = findNodeLocation(document, id);
	if (!source) return commandError('node-not-found', `Node "${id}" was not found.`);
	if (destination.parentId && nodeContainsId(source.node, destination.parentId)) {
		return commandError('cycle', `Node "${id}" cannot move into its own subtree.`);
	}

	const destinationChildren = getDestinationChildren(document, destination);
	if (!destinationChildren) {
		return commandError('destination-not-found', 'Destination parent or root slot does not exist.');
	}
	if (!isValidIndex(destination.index, destinationChildren.length)) {
		return commandError('invalid-index', `Destination index ${destination.index} is out of range.`);
	}

	const removed = removeAtLocation(document, source);
	if (!removed) return commandError('node-not-found', `Node "${id}" was not found.`);

	const sameList = source.parentId === destination.parentId && source.slot === destination.slot;
	const adjustedIndex =
		sameList && source.index < destination.index ? destination.index - 1 : destination.index;
	return insertNode(removed.document, removed.node, { ...destination, index: adjustedIndex });
}
