import { expect, it } from 'vite-plus/test';
import { decodeDropId, encodeDropId, ROOT_DROP_ID } from './drop-id.js';

it('encodes root destination', () => {
	expect(encodeDropId(null, 'root')).toBe(ROOT_DROP_ID);
});

it('encodes and decodes nested slot destination', () => {
	const id = encodeDropId('section-1', 'content');
	expect(id).toBe('slot:section-1:content');
	expect(decodeDropId(id)).toEqual({ parentId: 'section-1', slot: 'content' });
});

it('decodes root id to root destination', () => {
	expect(decodeDropId(ROOT_DROP_ID)).toEqual({ parentId: null, slot: 'root' });
});

it('returns null for unrecognized id', () => {
	expect(decodeDropId('nonsense')).toBeNull();
});
