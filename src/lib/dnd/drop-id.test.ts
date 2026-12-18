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

it('round-trips parent IDs containing colons', () => {
	const id = encodeDropId('section:1', 'content:main');
	expect(id).not.toBe(ROOT_DROP_ID);
	expect(decodeDropId(id)).toEqual({ parentId: 'section:1', slot: 'content:main' });
});
it('rejects malformed versioned marker with empty rest', () => {
	expect(decodeDropId('slot2:')).toBeNull();
});

it('rejects versioned id with empty encoded parent field', () => {
	expect(decodeDropId('slot2::x')).toBeNull();
});

it('rejects versioned id with empty encoded slot field', () => {
	expect(decodeDropId('slot2:x:')).toBeNull();
});

it('rejects versioned id with malformed percent escape in parent field', () => {
	expect(decodeDropId('slot2:%ZZ:content')).toBeNull();
});

it('rejects versioned id with malformed percent escape in slot field', () => {
	expect(decodeDropId('slot2:parent:%ZZ')).toBeNull();
});

it('rejects versioned id with a lone percent sign', () => {
	expect(decodeDropId('slot2:%:content')).toBeNull();
});
