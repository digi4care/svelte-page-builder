import { expect, it } from 'vite-plus/test';
import { SPACING_KEYS, spacingFields, spacingStyle } from './spacing.js';

it('builds style string from reserved spacing props', () => {
	expect(spacingStyle({ margin: '1rem', padding: '8px 12px', gap: '4px' })).toBe(
		'margin:1rem;padding:8px 12px;gap:4px'
	);
});

it('ignores empty or non-string spacing values', () => {
	expect(spacingStyle({ margin: '', padding: 10, gap: undefined })).toBe('');
});

it('returns empty string when no spacing props present', () => {
	expect(spacingStyle({ text: 'hello' })).toBe('');
});

it('exposes reserved keys and inspector fields', () => {
	expect(SPACING_KEYS).toEqual(['margin', 'padding', 'gap']);
	expect(spacingFields.margin.type).toBe('text');
});
