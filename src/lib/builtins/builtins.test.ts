import { describe, expect, it } from 'vite-plus/test';
import { createBuilderConfig, mergeBuilderConfig } from '../core/config.js';
import { builtInComponents } from './index.js';

describe('built-in component registry', () => {
	it('ships expected ordinary component definitions', () => {
		expect(Object.keys(builtInComponents)).toEqual([
			'Heading',
			'Text',
			'Button',
			'Image',
			'Section',
			'Columns'
		]);
		expect(builtInComponents.Section.slots).toHaveProperty('content');
		expect(builtInComponents.Columns.slots).toMatchObject({
			column1: {},
			column2: {},
			column3: {}
		});
		for (const definition of Object.values(builtInComponents)) {
			expect(definition.defaultProps).toBeTypeOf('object');
		}
	});

	it('can disable built-ins and extend them with custom blocks', () => {
		const empty = createBuilderConfig({ builtins: false });
		expect(empty.components).toEqual({});
		const config = createBuilderConfig({
			components: {
				Callout: {
					label: 'Callout',
					component: (() => {}) as never,
					defaultProps: { text: 'Note' }
				}
			}
		});
		expect(config.components).toHaveProperty('Heading');
		expect(config.components).toHaveProperty('Callout');
	});

	it('requires explicit built-in replacement', () => {
		const config = createBuilderConfig();
		const replacement = { ...config.components.Button, label: 'Custom button' };
		expect(() => mergeBuilderConfig(config, { components: { Button: replacement } })).toThrow(
			/Button/
		);
		expect(
			mergeBuilderConfig(
				config,
				{ components: { Button: replacement } },
				{ allowOverrides: ['Button'] }
			).components.Button.label
		).toBe('Custom button');
	});
});
