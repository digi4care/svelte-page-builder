import { describe, expect, it } from 'vite-plus/test';
import type { BuilderDocument, BuilderNode } from '../types.js';
import {
	deleteNode,
	duplicateNode,
	findNode,
	findNodeLocation,
	insertNode,
	moveNode,
	updateNodeProps
} from './tree.js';

const leaf = (id: string, text = id): BuilderNode => ({ id, type: 'Text', props: { text } });

const document: BuilderDocument = {
	version: 1,
	root: [
		{
			id: 'section',
			type: 'Section',
			props: { tone: 'light' },
			slots: { content: [leaf('first'), leaf('second')] }
		},
		leaf('last')
	]
};

describe('tree queries', () => {
	it('finds nested nodes and their locations', () => {
		expect(findNode(document, 'second')?.props.text).toBe('second');
		expect(findNodeLocation(document, 'second')).toMatchObject({
			parentId: 'section',
			slot: 'content',
			index: 1
		});
	});

	it('returns null for unknown IDs', () => {
		expect(findNode(document, 'missing')).toBeNull();
		expect(findNodeLocation(document, 'missing')).toBeNull();
	});
});

describe('immutable tree commands', () => {
	it('inserts at root without mutating source', () => {
		const result = insertNode(document, leaf('new'), { parentId: null, slot: 'root', index: 1 });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.document.root.map((node) => node.id)).toEqual(['section', 'new', 'last']);
		expect(document.root.map((node) => node.id)).toEqual(['section', 'last']);
	});

	it('inserts into a named slot', () => {
		const result = insertNode(document, leaf('new'), {
			parentId: 'section',
			slot: 'content',
			index: 1
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.document.root[0].slots?.content.map((node) => node.id)).toEqual([
			'first',
			'new',
			'second'
		]);
	});

	it('updates props without mutating source', () => {
		const result = updateNodeProps(document, 'first', { text: 'Changed', size: 2 });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(findNode(result.document, 'first')?.props).toEqual({ text: 'Changed', size: 2 });
		expect(findNode(document, 'first')?.props).toEqual({ text: 'first' });
	});

	it('deletes a subtree', () => {
		const result = deleteNode(document, 'section');
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.document.root.map((node) => node.id)).toEqual(['last']);
		expect(findNode(result.document, 'first')).toBeNull();
	});

	it('duplicates a subtree and regenerates every ID', () => {
		const ids = ['section-copy', 'first-copy', 'second-copy'];
		const result = duplicateNode(document, 'section', () => ids.shift()!);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const copy = result.document.root[1];
		expect(copy.id).toBe('section-copy');
		expect(copy.slots?.content.map((node) => node.id)).toEqual(['first-copy', 'second-copy']);
		expect(result.selectedId).toBe('section-copy');
	});

	it('moves nodes across slots', () => {
		const target: BuilderDocument = {
			...document,
			root: [...document.root, { id: 'target', type: 'Section', props: {}, slots: { content: [] } }]
		};
		const result = moveNode(target, 'first', { parentId: 'target', slot: 'content', index: 0 });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(findNode(result.document, 'section')?.slots?.content.map((node) => node.id)).toEqual([
			'second'
		]);
		expect(findNode(result.document, 'target')?.slots?.content.map((node) => node.id)).toEqual([
			'first'
		]);
	});

	it('adjusts destination index when reordering in the same slot', () => {
		const result = moveNode(document, 'first', { parentId: 'section', slot: 'content', index: 2 });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(findNode(result.document, 'section')?.slots?.content.map((node) => node.id)).toEqual([
			'second',
			'first'
		]);
	});

	it('moves a root node to the last position', () => {
		const threeUp: BuilderDocument = {
			version: 1,
			root: [leaf('a'), leaf('b'), leaf('c')]
		};
		const result = moveNode(threeUp, 'a', { parentId: null, slot: 'root', index: 3 });
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.document.root.map((node) => node.id)).toEqual(['b', 'c', 'a']);
	});

	it('rejects moving a node into its own descendant', () => {
		const result = moveNode(document, 'section', { parentId: 'first', slot: 'content', index: 0 });
		expect(result).toMatchObject({ ok: false, error: { code: 'cycle' } });
	});

	it('rejects duplicate IDs and unknown destinations', () => {
		expect(
			insertNode(document, leaf('first'), { parentId: null, slot: 'root', index: 0 })
		).toMatchObject({
			ok: false,
			error: { code: 'duplicate-id' }
		});
		expect(
			insertNode(document, leaf('new'), { parentId: 'missing', slot: 'content', index: 0 })
		).toMatchObject({
			ok: false,
			error: { code: 'destination-not-found' }
		});
	});
});
