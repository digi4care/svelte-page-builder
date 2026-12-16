import { describe, expect, it, vi } from 'vite-plus/test';
import { createBuilderConfig } from '../core/config.js';
import { createEditor } from './controller.svelte.js';

const config = createBuilderConfig({
	builtins: false,
	components: {
		Text: { label: 'Text', component: (() => {}) as never, defaultProps: { text: '' } }
	}
});

const value = { version: 1 as const, root: [{ id: 'one', type: 'Text', props: { text: 'One' } }] };

describe('editor save lifecycle', () => {
	it('saves draft with document, status, and warnings', async () => {
		const onsave = vi.fn();
		const editor = createEditor({ config, value, onsave });
		await editor.save('draft');
		expect(onsave).toHaveBeenCalledWith({ document: value, status: 'draft', warnings: [] });
	});

	it('blocks publish when unavailable components remain', async () => {
		const onsave = vi.fn();
		const onerror = vi.fn();
		const editor = createEditor({
			config,
			value: { version: 1, root: [{ id: 'x', type: 'Ghost', props: {} }] },
			onsave,
			onerror
		});
		const result = await editor.save('published');
		expect(result).toBe(false);
		expect(onsave).not.toHaveBeenCalled();
		expect(onerror).toHaveBeenCalledWith(
			expect.objectContaining({ code: 'unavailable-components' })
		);
	});

	it('allows publish with warnings when explicitly permitted', async () => {
		const onsave = vi.fn();
		const editor = createEditor({
			config,
			value: { version: 1, root: [{ id: 'x', type: 'Ghost', props: {} }] },
			onsave,
			allowPublishWithWarnings: true
		});
		const result = await editor.save('published');
		expect(result).toBe(true);
		expect(onsave).toHaveBeenCalledWith(
			expect.objectContaining({
				status: 'published',
				warnings: [expect.objectContaining({ type: 'Ghost' })]
			})
		);
	});
});
