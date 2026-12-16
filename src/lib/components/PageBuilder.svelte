<script lang="ts">
	import {
		DndController,
		DndDraggable,
		DndDroppable,
		DndProvider,
		sortable
	} from '@horuse/svelte-dnd';
	import Eye from '@lucide/svelte/icons/eye';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Redo2 from '@lucide/svelte/icons/redo-2';
	import Save from '@lucide/svelte/icons/save';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import UploadCloud from '@lucide/svelte/icons/upload-cloud';
	import Monitor from '@lucide/svelte/icons/monitor';
	import Tablet from '@lucide/svelte/icons/tablet';
	import Smartphone from '@lucide/svelte/icons/smartphone';
	import type {
		BuilderConfig,
		BuilderDocument,
		BuilderNode,
		QueryData,
		UploadProvider
	} from '../types.js';
	import {
		createEditor,
		type BuilderViewport,
		type EditorController,
		type SavePayload
	} from '../editor/controller.svelte.js';
	import { setEditorContext } from '../editor/context.js';
	import { setQueryData } from '../runtime/query-context.js';
	import { decodeDropId } from '../dnd/drop-id.js';
	import { findNode } from '../core/tree.js';
	import EditableNode from './EditableNode.svelte';
	import Inspector from './Inspector.svelte';
	import NodeRenderer from '../runtime/NodeRenderer.svelte';
	import Palette from './Palette.svelte';
	import Toaster, { type Toast } from './Toaster.svelte';

	interface Props {
		config: BuilderConfig;
		value: BuilderDocument;
		data?: QueryData;
		onchange?: (document: BuilderDocument) => void;
		onsave?: (payload: SavePayload) => void | Promise<void>;
		onerror?: (error: { code: string; message: string }) => void;
		upload?: UploadProvider;
		historyLimit?: number;
		readonly?: boolean;
		allowPublishWithWarnings?: boolean;
		title?: string;
		class?: string;
	}

	let {
		config,
		value,
		data = {},
		onchange,
		onsave,
		onerror,
		upload,
		historyLimit,
		readonly = false,
		allowPublishWithWarnings = false,
		title = 'Page Builder',
		class: className
	}: Props = $props();

	setQueryData(() => data);

	let editor = $state.raw<EditorController | null>(null);
	let toasts = $state<Toast[]>([]);
	let saving = $state(false);
	const dnd = new DndController();
	const viewportWidths: Record<BuilderViewport, string> = {
		desktop: '100%',
		tablet: '768px',
		mobile: '390px'
	};

	dnd.onDrop(({ item, source, target }) => {
		if (!editor) return;
		const dest = decodeDropId(target.id);
		const src = decodeDropId(source.id);
		if (!dest) return;
		// DnD reports target.position as the gap index measured among the other
		// items (dragged item excluded). moveNode expects a full-array (pre-removal)
		// index, so for a same-container move downward we shift the index by one to
		// account for the dragged item still occupying its origin slot.
		const sameList = !!src && src.parentId === dest.parentId && src.slot === dest.slot;
		const index =
			sameList && target.position > source.position ? target.position + 1 : target.position;
		const result = editor.move(item.id, { parentId: dest.parentId, slot: dest.slot, index });
		if (result.ok) notify('Component moved.', 'success');
	});

	function notify(message: string, kind: Toast['kind'] = 'info'): void {
		const id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
		toasts = [...toasts, { id, message, kind }].slice(-3);
	}

	$effect.pre(() => {
		if (editor) return;
		editor = createEditor({
			config,
			value,
			historyLimit,
			readonly,
			allowPublishWithWarnings,
			onchange: (document) => onchange?.(document),
			onsave: (payload) => onsave?.(payload),
			onerror: (error) => {
				onerror?.(error);
				notify(error.message, 'error');
			}
		});
	});

	function newId(type: string): string {
		return crypto.randomUUID?.() ?? `${type}-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
	}

	function insertInto(parentId: string | null, slot: string, type: string): void {
		if (!editor) return;
		const definition = editor.config.components[type];
		if (!definition) return;
		const node: BuilderNode = {
			id: newId(type),
			type,
			props: structuredClone(definition.defaultProps)
		};
		const index =
			parentId === null
				? editor.document.root.length
				: (findNode(editor.document, parentId)?.slots?.[slot]?.length ?? 0);
		const destination = { parentId, slot: parentId === null ? 'root' : slot, index };
		const result = editor.insert(node, destination);
		if (result.ok) {
			editor.select(node.id);
			notify(`${definition.label} added.`, 'success');
		}
	}

	function insert(type: string): void {
		insertInto(null, 'root', type);
	}

	setEditorContext({
		get editor() {
			return editor!;
		},
		insertInto
	});

	function duplicate(id: string): void {
		if (!editor) return;
		if (editor.duplicate(id, () => newId('node')).ok) notify('Component duplicated.', 'success');
	}

	function remove(id: string): void {
		if (!editor) return;
		if (editor.delete(id).ok) notify('Component removed.', 'success');
	}

	async function save(status: 'draft' | 'published'): Promise<void> {
		if (!editor || saving) return;
		saving = true;
		try {
			const ok = await editor.save(status);
			if (ok) notify(status === 'published' ? 'Published.' : 'Draft saved.', 'success');
		} finally {
			saving = false;
		}
	}
</script>

{#if editor}
	{@const current = editor}
	<div
		class:spb-preview={current.mode === 'preview'}
		class={`spb ${className ?? ''}`}
		data-viewport={current.viewport}
	>
		<header class="spb-toolbar">
			<div class="spb-toolbar-group">
				<strong class="spb-title">{title}</strong>
			</div>
			<div class="spb-toolbar-group" role="group" aria-label="History">
				<button
					type="button"
					class="spb-icon-btn"
					aria-label="Undo"
					disabled={!current.canUndo || readonly}
					onclick={() => current.undo()}
				>
					<Undo2 size={16} />
				</button>
				<button
					type="button"
					class="spb-icon-btn"
					aria-label="Redo"
					disabled={!current.canRedo || readonly}
					onclick={() => current.redo()}
				>
					<Redo2 size={16} />
				</button>
			</div>
			<div class="spb-toolbar-group" role="group" aria-label="Viewport">
				<button
					type="button"
					class="spb-icon-btn"
					class:spb-active={current.viewport === 'desktop'}
					aria-label="Desktop viewport"
					aria-pressed={current.viewport === 'desktop'}
					onclick={() => current.setViewport('desktop')}
				>
					<Monitor size={16} />
				</button>
				<button
					type="button"
					class="spb-icon-btn"
					class:spb-active={current.viewport === 'tablet'}
					aria-label="Tablet viewport"
					aria-pressed={current.viewport === 'tablet'}
					onclick={() => current.setViewport('tablet')}
				>
					<Tablet size={16} />
				</button>
				<button
					type="button"
					class="spb-icon-btn"
					class:spb-active={current.viewport === 'mobile'}
					aria-label="Mobile viewport"
					aria-pressed={current.viewport === 'mobile'}
					onclick={() => current.setViewport('mobile')}
				>
					<Smartphone size={16} />
				</button>
			</div>
			<div class="spb-toolbar-group spb-toolbar-end">
				<button
					type="button"
					class="spb-icon-btn"
					aria-label={current.mode === 'edit' ? 'Preview' : 'Edit'}
					aria-pressed={current.mode === 'preview'}
					onclick={() => current.setMode(current.mode === 'edit' ? 'preview' : 'edit')}
				>
					{#if current.mode === 'edit'}<Eye size={16} />{:else}<Pencil size={16} />{/if}
				</button>
				<button
					type="button"
					class="spb-btn"
					disabled={readonly || saving}
					onclick={() => save('draft')}
				>
					<Save size={15} /> Save draft
				</button>
				<button
					type="button"
					class="spb-btn spb-btn-primary"
					disabled={readonly || saving}
					onclick={() => save('published')}
				>
					<UploadCloud size={15} /> Publish
				</button>
			</div>
		</header>
		<div class="spb-layout">
			{#if current.mode === 'edit'}
				<Palette components={current.config.components} oninsert={insert} {readonly} />
			{/if}
			<DndProvider controller={dnd}>
				<div class="spb-canvas-wrap">
					<main
						class="spb-canvas"
						aria-label="Canvas"
						style={`--spb-canvas-width:${viewportWidths[current.viewport]}`}
					>
						{#if current.document.root.length === 0}
							<div class="spb-empty" role="note">
								<p>Empty page.</p>
								<span>Add a block from the palette to get started.</span>
							</div>
						{:else if current.mode === 'preview'}
							{#each current.document.root as node (node.id)}
								<NodeRenderer {node} config={current.config} mode="render" />
							{/each}
						{:else}
							<DndDroppable id="root" strategy={sortable()}>
								{#each current.document.root as node, index (node.id)}
									<DndDraggable id={node.id} position={index}>
										<EditableNode
											{node}
											config={current.config}
											selected={current.selectedId === node.id}
											onselect={(id) => current.select(id)}
										/>
									</DndDraggable>
								{/each}
							</DndDroppable>
						{/if}
					</main>
				</div>
			</DndProvider>
			{#if current.mode === 'edit'}<Inspector
					editor={current}
					{upload}
					onduplicate={duplicate}
					ondelete={remove}
				/>{/if}
		</div>
		<Toaster {toasts} />
	</div>
{/if}
