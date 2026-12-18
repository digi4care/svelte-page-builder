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

it('decodes versioned id with empty slot field', () => {
	expect(decodeDropId('slot2:x:')).toEqual({ parentId: 'x', slot: '' });
});

it('round-trips empty slot with colon-free parent', () => {
	const id = encodeDropId('parent', '');
	expect(id).toBe('slot:parent:');
	expect(decodeDropId(id)).toEqual({ parentId: 'parent', slot: '' });
});

it('round-trips empty slot with colon-bearing parent', () => {
	const id = encodeDropId('a:b', '');
	expect(id).toBe('slot2:a%3Ab:');
	expect(decodeDropId(id)).toEqual({ parentId: 'a:b', slot: '' });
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
it('decodes slot3 id with empty slot field', () => {
	expect(decodeDropId('slot3:%0061:')).toEqual({ parentId: 'a', slot: '' });
});

it('rejects slot3 id with missing separator', () => {
	expect(decodeDropId('slot3:')).toBeNull();
	expect(decodeDropId('slot3:%0061')).toBeNull();
});

it('rejects slot3 id with empty parent field', () => {
	expect(decodeDropId('slot3::%0061')).toBeNull();
	expect(decodeDropId('slot3::')).toBeNull();
});

it('rejects slot3 id with invalid hex in parent field', () => {
	expect(decodeDropId('slot3:%ZZZZ:%0061')).toBeNull();
});

it('rejects slot3 id with invalid hex in slot field', () => {
	expect(decodeDropId('slot3:%0061:%ZZZZ')).toBeNull();
});

it('rejects slot3 id with extra raw separator', () => {
	expect(decodeDropId('slot3:%0061:%0062:%0063')).toBeNull();
});
it('round-trips legacy slot containing a newline', () => {
	const id = encodeDropId('parent', 'line1\nline2');
	expect(id).toBe('slot:parent:line1\nline2');
	expect(decodeDropId(id)).toEqual({ parentId: 'parent', slot: 'line1\nline2' });
});

it('round-trips legacy slot containing a line separator', () => {
	const slot = 'a\u2028b';
	const id = encodeDropId('parent', slot);
	expect(decodeDropId(id)).toEqual({ parentId: 'parent', slot });
});

it('round-trips colon-parent string containing a newline', () => {
	const parentId = 'a:b';
	const slot = 'line1\nline2';
	const id = encodeDropId(parentId, slot);
	expect(decodeDropId(id)).toEqual({ parentId, slot });
});

it('round-trips colon-bearing parent with lone surrogate without throwing', () => {
	const parentId = 'a:b\uD800';
	const slot = 'c:d\uD800';
	expect(() => encodeDropId(parentId, slot)).not.toThrow();
	const id = encodeDropId(parentId, slot);
	expect(decodeDropId(id)).toEqual({ parentId, slot });
});

it('round-trips colon-bearing slot with lone surrogate without throwing', () => {
	const parentId = 'a:b';
	const slot = 'c:d\uDFFF';
	expect(() => encodeDropId(parentId, slot)).not.toThrow();
	const id = encodeDropId(parentId, slot);
	expect(decodeDropId(id)).toEqual({ parentId, slot });
});

it('preserves root sentinel encoding', () => {
	expect(encodeDropId(null, 'root')).toBe(ROOT_DROP_ID);
	expect(decodeDropId(ROOT_DROP_ID)).toEqual({ parentId: null, slot: 'root' });
});
