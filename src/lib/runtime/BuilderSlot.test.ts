import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vite-plus/test';
import { createEditor } from '../editor/controller.svelte.js';
import type { BuilderConfig, BuilderNode } from '../types.js';
import Leaf from './__fixtures__/Leaf.svelte';
import BuilderSlotHarness from './BuilderSlotHarness.svelte';

const config: BuilderConfig = {
	components: {
		Leaf: { label: 'Leaf', component: Leaf, defaultProps: { text: '' } }
	}
};

const leafNode = (id: string): BuilderNode => ({ id, type: 'Leaf', props: { text: id } });

describe('BuilderSlot', () => {
	it('renders slot name and class in view mode', () => {
		const node: BuilderNode = {
			id: 'parent',
			type: 'Container',
			props: {},
			slots: { content: [leafNode('child')] }
		};
		render(BuilderSlotHarness, { node, config, mode: 'render', className: 'slot-class' });
		const el = document.querySelector('[data-builder-slot="content"]');
		expect(el).not.toBeNull();
		expect(el).toHaveClass('slot-class');
		expect(screen.getByText('child')).toBeVisible();
	});

	it('renders edit branch when editor context is available in edit mode', async () => {
		const editor = createEditor({ config, value: { version: 1, root: [] } });
		const node: BuilderNode = {
			id: 'parent',
			type: 'Container',
			props: {},
			slots: { content: [] }
		};
		render(BuilderSlotHarness, {
			node,
			config,
			mode: 'edit',
			editor,
			insertInto: vi.fn<(parentId: string | null, slot: string, type: string) => void>(),
			className: 'edit-class'
		});
		// EditableSlot renders data-builder-slot too
		const el = document.querySelector('[data-builder-slot="content"]');
		expect(el).not.toBeNull();
		expect(el).toHaveClass('edit-class');
		expect(screen.getByText('Empty slot')).toBeVisible();
	});
});
