import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vite-plus/test';
import PageBuilder from './PageBuilder.svelte';

const config = {
	components: {
		Text: {
			label: 'Text',
			component: (() => {}) as never,
			defaultProps: { text: 'New text' },
			fields: { text: { type: 'text' as const, label: 'Text' } }
		},
		Callout: { label: 'Callout', component: (() => {}) as never, defaultProps: { text: 'Note' } }
	}
};

describe('PageBuilder', () => {
	it('renders palette including consumer extensions', () => {
		render(PageBuilder, { config, value: { version: 1, root: [] } });
		expect(screen.getByRole('button', { name: 'Add Text' })).toBeVisible();
		expect(screen.getByRole('button', { name: 'Add Callout' })).toBeVisible();
	});

	it('inserts palette component and emits document change', async () => {
		const onchange = vi.fn();
		render(PageBuilder, { config, value: { version: 1, root: [] }, onchange });
		await fireEvent.click(screen.getByRole('button', { name: 'Add Text' }));
		expect(onchange).toHaveBeenCalledWith({
			version: 1,
			root: [expect.objectContaining({ type: 'Text', props: { text: 'New text' } })]
		});
	});

	it('saves draft through onsave with document, status, and warnings', async () => {
		const onsave = vi.fn();
		render(PageBuilder, { config, value: { version: 1, root: [] }, onsave });
		await fireEvent.click(screen.getByRole('button', { name: 'Add Text' }));
		await fireEvent.click(screen.getByRole('button', { name: /Save draft/ }));
		expect(onsave).toHaveBeenCalledWith(expect.objectContaining({ status: 'draft', warnings: [] }));
	});

	it('uses labelled Lucide toolbar controls and toast live region', () => {
		render(PageBuilder, { config, value: { version: 1, root: [] } });
		expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
		expect(screen.getByRole('status')).toBeInTheDocument();
	});
});
