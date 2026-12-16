import { describe, expect, it } from 'vite-plus/test';
import type { ComponentDefinition, CustomFieldDefinition } from '../types.js';
import { createBuilderConfig, mergeBuilderConfig } from './config.js';

const component = {
	label: 'Callout',
	component: (() => {}) as never,
	defaultProps: { text: 'Hi' }
} satisfies ComponentDefinition;
const field = { component: (() => {}) as never } satisfies CustomFieldDefinition;

describe('builder config', () => {
	it('registers consumer components and custom fields', () => {
		const config = createBuilderConfig({
			builtins: false,
			components: { Callout: component },
			fields: { icon: field }
		});
		expect(config.components.Callout).toBe(component);
		expect(config.fields?.icon).toBe(field);
	});

	it('merges extensions without mutating base config', () => {
		const base = createBuilderConfig({ builtins: false, components: { Callout: component } });
		const Card = { ...component, label: 'Card' };
		const merged = mergeBuilderConfig(base, { components: { Card } });
		expect(merged.components).toEqual({ Callout: component, Card });
		expect(base.components).toEqual({ Callout: component });
	});

	it('rejects accidental component collisions', () => {
		const base = createBuilderConfig({ builtins: false, components: { Callout: component } });
		expect(() => mergeBuilderConfig(base, { components: { Callout: component } })).toThrow(
			/Callout/
		);
	});

	it('allows explicit component overrides', () => {
		const base = createBuilderConfig({ builtins: false, components: { Callout: component } });
		const replacement = { ...component, label: 'Replacement' };
		const merged = mergeBuilderConfig(
			base,
			{ components: { Callout: replacement } },
			{ allowOverrides: ['Callout'] }
		);
		expect(merged.components.Callout).toBe(replacement);
	});
});
