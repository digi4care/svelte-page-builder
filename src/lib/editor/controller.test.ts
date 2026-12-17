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

describe('editor controller', () => {
	it('emits plain document snapshot after committed command only', () => {
		const onchange = vi.fn();
		const editor = createEditor({ config, value, onchange });
		editor.select('one');
		editor.setViewport('mobile');
		expect(onchange).not.toHaveBeenCalled();
		editor.updateProps('one', { text: 'Changed' });
		expect(onchange).toHaveBeenCalledTimes(1);
		expect(onchange.mock.calls[0][0]).toEqual({
			version: 1,
			root: [{ id: 'one', type: 'Text', props: { text: 'Changed' } }]
		});
	});

	it('does not emit changes for invalid commands', () => {
		const onchange = vi.fn();
		const editor = createEditor({ config, value, onchange });
		expect(editor.delete('missing')).toMatchObject({ ok: false });
		expect(onchange).not.toHaveBeenCalled();
	});

	it('repairs selection when undo removes selected node', () => {
		const editor = createEditor({ config, value });
		editor.insert(
			{ id: 'two', type: 'Text', props: { text: 'Two' } },
			{ parentId: null, slot: 'root', index: 1 }
		);
		editor.select('two');
		editor.undo();
		expect(editor.selectedId).toBeNull();
	});

	it('validates before publishing', async () => {
		const onpublish = vi.fn();
		const editor = createEditor({ config, value, onpublish });
		await editor.publish();
		expect(onpublish).toHaveBeenCalledWith(value);
	});

	it('does not share state between editor instances', () => {
		const one = createEditor({ config, value });
		const two = createEditor({ config, value });
		one.updateProps('one', { text: 'Changed' });
		expect(two.document).toEqual(value);
	});
});
