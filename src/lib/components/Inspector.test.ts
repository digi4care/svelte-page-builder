import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vite-plus/test';
import { createBuilderConfig } from '../core/config.js';
import { createEditor } from '../editor/controller.svelte.js';
import Inspector from './Inspector.svelte';

const config = createBuilderConfig({
	builtins: false,
	components: {
		Text: {
			label: 'Text',
			component: (() => {}) as never,
			defaultProps: { text: '' },
			fields: { text: { type: 'text', label: 'Text' } }
		},
		Empty: { label: 'Empty', component: (() => {}) as never, defaultProps: {} }
	}
});

describe('Inspector', () => {
	it('shows placeholder when nothing is selected', () => {
		const editor = createEditor({ config, value: { version: 1, root: [] } });
		render(Inspector, { editor, onduplicate: vi.fn(), ondelete: vi.fn() });
		expect(screen.getByText('Nothing selected')).toBeInTheDocument();
	});

	it('renders selected component label and fields', () => {
		const editor = createEditor({
			config,
			value: { version: 1, root: [{ id: 'one', type: 'Text', props: { text: 'Hi' } }] }
		});
		editor.select('one');
		render(Inspector, { editor, onduplicate: vi.fn(), ondelete: vi.fn() });
		expect(screen.getByRole('heading', { name: 'Text' })).toBeInTheDocument();
		expect(screen.getByLabelText('Text')).toBeInTheDocument();
	});

	it('shows no editable properties message for components without fields', () => {
		const editor = createEditor({
			config,
			value: { version: 1, root: [{ id: 'e', type: 'Empty', props: {} }] }
		});
		editor.select('e');
		render(Inspector, { editor, onduplicate: vi.fn(), ondelete: vi.fn() });
		expect(screen.getByText('This component has no editable properties.')).toBeInTheDocument();
	});

	it('calls duplicate and delete handlers with selected id', async () => {
		const onduplicate = vi.fn();
		const ondelete = vi.fn();
		const editor = createEditor({
			config,
			value: { version: 1, root: [{ id: 'one', type: 'Text', props: { text: 'Hi' } }] }
		});
		editor.select('one');
		render(Inspector, { editor, onduplicate, ondelete });
		await fireEvent.click(screen.getByLabelText('Duplicate Text'));
		await fireEvent.click(screen.getByLabelText('Delete Text'));
		expect(onduplicate).toHaveBeenCalledWith('one');
		expect(ondelete).toHaveBeenCalledWith('one');
	});

	it('hides duplicate and delete actions when readonly', () => {
		const editor = createEditor({
			config,
			value: { version: 1, root: [{ id: 'one', type: 'Text', props: { text: 'Hi' } }] },
			readonly: true
		});
		editor.select('one');
		render(Inspector, { editor, onduplicate: vi.fn(), ondelete: vi.fn() });
		expect(screen.queryByLabelText('Duplicate Text')).toBeNull();
		expect(screen.queryByLabelText('Delete Text')).toBeNull();
	});
});
