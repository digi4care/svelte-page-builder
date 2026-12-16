import { describe, expect, it } from 'vite-plus/test';
import { createBuilderConfig } from './config.js';
import { canInsertIntoSlot } from './slot-rules.js';
import { validateDocument } from './validation.js';

const config = createBuilderConfig({
	builtins: false,
	components: {
		Section: {
			label: 'Section',
			component: (() => {}) as never,
			defaultProps: {},
			slots: { content: { accepts: ['Text'], min: 1, max: 2 } }
		},
		Text: { label: 'Text', component: (() => {}) as never, defaultProps: { text: '' } },
		Locked: {
			label: 'Locked',
			component: (() => {}) as never,
			defaultProps: {},
			canDelete: false,
			canMove: false,
			canDuplicate: false
		}
	}
});

describe('slot rules', () => {
	it('accepts registered types allowed by target slot', () => {
		expect(
			canInsertIntoSlot(config, 'Text', { parentType: 'Section', slot: 'content', count: 0 })
		).toEqual({ ok: true });
	});

	it('rejects disallowed types and max slot capacity', () => {
		expect(
			canInsertIntoSlot(config, 'Locked', { parentType: 'Section', slot: 'content', count: 0 })
		).toMatchObject({
			ok: false,
			error: { code: 'type-not-accepted' }
		});
		expect(
			canInsertIntoSlot(config, 'Text', { parentType: 'Section', slot: 'content', count: 2 })
		).toMatchObject({
			ok: false,
			error: { code: 'slot-full' }
		});
	});

	it('rejects unknown slots and components', () => {
		expect(
			canInsertIntoSlot(config, 'Text', { parentType: 'Section', slot: 'aside', count: 0 })
		).toMatchObject({
			ok: false,
			error: { code: 'slot-not-found' }
		});
		expect(
			canInsertIntoSlot(config, 'Missing', { parentType: 'Section', slot: 'content', count: 0 })
		).toMatchObject({
			ok: false,
			error: { code: 'component-not-found' }
		});
	});
});

describe('document validation', () => {
	it('does not throw for malformed unknown input', () => {
		const result = validateDocument({ version: 1, root: 'nope' }, config);
		expect(result.ok).toBe(false);
		expect(result.issues).toContainEqual(
			expect.objectContaining({ code: 'invalid-root', severity: 'error' })
		);
	});

	it('reports duplicate IDs and invalid nested slot children', () => {
		const result = validateDocument(
			{
				version: 1,
				root: [
					{
						id: 'section',
						type: 'Section',
						props: {},
						slots: { content: [{ id: 'same', type: 'Locked', props: {} }] }
					},
					{ id: 'same', type: 'Text', props: { text: 'Duplicate' } }
				]
			},
			config
		);
		expect(result.ok).toBe(false);
		expect(result.issues).toContainEqual(expect.objectContaining({ code: 'duplicate-id' }));
		expect(result.issues).toContainEqual(expect.objectContaining({ code: 'type-not-accepted' }));
	});

	it('warns but preserves unknown component diagnostics', () => {
		const result = validateDocument(
			{ version: 1, root: [{ id: 'x', type: 'Unknown', props: {} }] },
			config
		);
		expect(result.ok).toBe(true);
		expect(result.issues).toContainEqual(
			expect.objectContaining({ code: 'unknown-component', severity: 'warning' })
		);
	});

	it('validates supported documents', () => {
		expect(
			validateDocument(
				{
					version: 1,
					root: [
						{
							id: 'section',
							type: 'Section',
							props: {},
							slots: { content: [{ id: 'text', type: 'Text', props: { text: 'Hello' } }] }
						}
					]
				},
				config
			).ok
		).toBe(true);
	});
});
