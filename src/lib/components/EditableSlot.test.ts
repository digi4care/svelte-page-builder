import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vite-plus/test';
import { createBuilderConfig } from '../core/config.js';
import { createEditor } from '../editor/controller.svelte.js';
import EditableSlotHarness from './EditableSlotHarness.svelte';

const config = createBuilderConfig({
	builtins: false,
	components: {
		Text: { label: 'Text', component: (() => {}) as never, defaultProps: { text: '' } },
		Image: { label: 'Image', component: (() => {}) as never, defaultProps: {} }
	}
});

describe('EditableSlot', () => {
	it('shows empty slot message when no nodes', () => {
		const editor = createEditor({ config, value: { version: 1, root: [] } });
		render(EditableSlotHarness, {
			editor,
			config,
			parentId: 'root',
			nodes: [],
			insertInto: vi.fn()
		});
		expect(screen.getByText('Empty slot')).toBeInTheDocument();
	});

	it('renders child nodes', () => {
		const editor = createEditor({ config, value: { version: 1, root: [] } });
		render(EditableSlotHarness, {
			editor,
			config,
			parentId: 'root',
			nodes: [{ id: 'n1', type: 'Text', props: { text: 'Hi' } }],
			insertInto: vi.fn()
		});
		expect(screen.getByText('Text')).toBeInTheDocument();
	});

	it('toggles add menu on button click', async () => {
		const editor = createEditor({ config, value: { version: 1, root: [] } });
		render(EditableSlotHarness, {
			editor,
			config,
			parentId: 'root',
			nodes: [],
			insertInto: vi.fn()
		});
		const btn = screen.getByLabelText('Add to default');
		await fireEvent.click(btn);
		expect(screen.getByRole('menu')).toBeInTheDocument();
		await fireEvent.click(btn);
		expect(screen.queryByRole('menu')).toBeNull();
	});

	it('calls insertInto with selected type when menu item clicked', async () => {
		const insertInto = vi.fn();
		const editor = createEditor({ config, value: { version: 1, root: [] } });
		render(EditableSlotHarness, {
			editor,
			config,
			parentId: 'root',
			nodes: [],
			insertInto
		});
		await fireEvent.click(screen.getByLabelText('Add to default'));
		await fireEvent.click(screen.getByRole('menuitem', { name: 'Text' }));
		expect(insertInto).toHaveBeenCalledWith('root', 'default', 'Text');
	});

	it('hides add controls when readonly', () => {
		const editor = createEditor({ config, value: { version: 1, root: [] }, readonly: true });
		render(EditableSlotHarness, {
			editor,
			config,
			parentId: 'root',
			nodes: [],
			insertInto: vi.fn()
		});
		expect(screen.queryByLabelText('Add to default')).toBeNull();
	});
});
