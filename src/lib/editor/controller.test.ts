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

describe('editor controller core operations', () => {
	const config = createBuilderConfig({
		builtins: false,
		components: {
			Text: { label: 'Text', component: (() => {}) as never, defaultProps: { text: '' } }
		}
	});
	const value = {
		version: 1 as const,
		root: [{ id: 'one', type: 'Text', props: { text: 'One' } }]
	};

	it('inserts a node, selects it, and emits the changed document', () => {
		const onchange = vi.fn();
		const editor = createEditor({ config, value, onchange });
		const result = editor.insert(
			{ id: 'two', type: 'Text', props: { text: 'Two' } },
			{ parentId: null, slot: 'root', index: 1 }
		);
		expect(result).toMatchObject({ ok: true, selectedId: 'two' });
		expect(editor.selectedId).toBe('two');
		expect(editor.document).toEqual({
			version: 1,
			root: [
				{ id: 'one', type: 'Text', props: { text: 'One' } },
				{ id: 'two', type: 'Text', props: { text: 'Two' } }
			]
		});
		expect(onchange).toHaveBeenCalledTimes(1);
	});

	it('updates props and reports the changed node in the snapshot', () => {
		const editor = createEditor({ config, value });
		const result = editor.updateProps('one', { text: 'Changed', size: 2 });
		expect(result).toMatchObject({ ok: true, selectedId: 'one' });
		expect(editor.document.root[0].props).toEqual({ text: 'Changed', size: 2 });
	});

	it('deletes a selected node and clears selection', () => {
		const onchange = vi.fn();
		const editor = createEditor({ config, value, onchange });
		editor.select('one');
		expect(editor.delete('one')).toMatchObject({ ok: true });
		expect(editor.document.root).toEqual([]);
		expect(editor.selectedId).toBeNull();
		expect(onchange).toHaveBeenCalled();
	});

	it('duplicates a node with regenerated IDs', () => {
		const editor = createEditor({ config, value });
		const result = editor.duplicate('one', () => 'one-copy');
		expect(result).toMatchObject({ ok: true, selectedId: 'one-copy' });
		expect(editor.document.root.map((node) => node.id)).toEqual(['one', 'one-copy']);
		expect(editor.document.root[1].props).toEqual({ text: 'One' });
	});

	it('moves a node across positions and repairs selection', () => {
		const twoValue = {
			version: 1 as const,
			root: [
				{ id: 'one', type: 'Text' as const, props: { text: 'One' } },
				{ id: 'two', type: 'Text' as const, props: { text: 'Two' } }
			]
		};
		const editor = createEditor({ config, value: twoValue });
		editor.select('one');
		const result = editor.move('one', { parentId: null, slot: 'root', index: 2 });
		expect(result).toMatchObject({ ok: true });
		expect(editor.document.root.map((node) => node.id)).toEqual(['two', 'one']);
		expect(editor.selectedId).toBe('one');
	});

	it('tracks undo and redo availability and restores snapshots', () => {
		const editor = createEditor({ config, value });
		expect(editor.canUndo).toBe(false);
		expect(editor.canRedo).toBe(false);
		editor.updateProps('one', { text: 'Changed' });
		expect(editor.canUndo).toBe(true);
		const undone = editor.undo();
		expect(undone).toEqual(value);
		expect(editor.document).toEqual(value);
		expect(editor.canRedo).toBe(true);
		const redone = editor.redo();
		expect(redone?.root[0].props.text).toBe('Changed');
	});

	it('repairs selection after undo removes the selected node', () => {
		const editor = createEditor({ config, value });
		editor.insert(
			{ id: 'two', type: 'Text', props: { text: 'Two' } },
			{ parentId: null, slot: 'root', index: 1 }
		);
		editor.select('two');
		editor.undo();
		expect(editor.selectedId).toBeNull();
	});

	it('rejects commands in readonly mode', () => {
		const onchange = vi.fn();
		const editor = createEditor({ config, value, onchange, readonly: true });
		expect(
			editor.insert(
				{ id: 'two', type: 'Text', props: { text: 'Two' } },
				{ parentId: null, slot: 'root', index: 1 }
			)
		).toMatchObject({ ok: false, error: { code: 'readonly' } });
		expect(editor.updateProps('one', { text: 'Changed' })).toMatchObject({
			ok: false,
			error: { code: 'readonly' }
		});
		expect(editor.delete('one')).toMatchObject({ ok: false, error: { code: 'readonly' } });
		expect(editor.undo()).toBeNull();
		expect(editor.redo()).toBeNull();
		expect(onchange).not.toHaveBeenCalled();
	});

	it('replaces a valid document and emits change', () => {
		const onchange = vi.fn();
		const editor = createEditor({ config, value, onchange });
		const next = {
			version: 1 as const,
			root: [{ id: 'replaced', type: 'Text' as const, props: { text: 'R' } }]
		};
		expect(editor.replace(next)).toBe(true);
		expect(editor.document).toEqual(next);
		expect(onchange).toHaveBeenCalledWith(next);
	});

	it('rejects invalid replacement and reports an error', () => {
		const onerror = vi.fn();
		const editor = createEditor({ config, value, onerror });
		// Ghost is unknown component but not validation error by default (warning only), so use malformed root
		const malformed = { version: 1 as const, root: 'nope' as unknown as never };
		expect(editor.replace(malformed)).toBe(false);
		expect(onerror).toHaveBeenCalledWith(expect.objectContaining({ code: 'invalid-document' }));
	});

	it('publishes through onpublish and reports publish failures', async () => {
		const onpublish = vi.fn().mockResolvedValue(undefined);
		const editor = createEditor({ config, value, onpublish });
		expect(await editor.publish()).toBe(true);
		expect(onpublish).toHaveBeenCalledWith(value);

		const failing = vi.fn().mockRejectedValue(new Error('boom'));
		const onerror = vi.fn();
		const editor2 = createEditor({ config, value, onpublish: failing, onerror });
		expect(await editor2.publish()).toBe(false);
		expect(onerror).toHaveBeenCalledWith(
			expect.objectContaining({ code: 'publish-failed', message: 'boom' })
		);
	});

	it('manages selection, viewport, and mode state', () => {
		const editor = createEditor({ config, value });
		editor.select('one');
		expect(editor.selectedId).toBe('one');
		editor.select('missing');
		expect(editor.selectedId).toBeNull();
		editor.setViewport('mobile');
		editor.setMode('preview');
		expect(editor.viewport).toBe('mobile');
		expect(editor.mode).toBe('preview');
	});
});
