<script lang="ts">
	import { DndDraggable, DndDroppable, sortable } from '@horuse/svelte-dnd';
	import Plus from '@lucide/svelte/icons/plus';
	import type { BuilderConfig, BuilderNode } from '../types.js';
	import type { EditorController } from '../editor/controller.svelte.js';
	import { getEditorContext } from '../editor/context.js';
	import { encodeDropId } from '../dnd/drop-id.js';
	import EditableNode from './EditableNode.svelte';

	interface Props {
		editor: EditorController;
		config: BuilderConfig;
		parentId: string;
		slot: string;
		nodes: BuilderNode[];
		className?: string;
	}

	let { editor, config, parentId, slot, nodes, className }: Props = $props();
	const ctx = getEditorContext();
	let open = $state(false);

	function findType(list: BuilderNode[]): string | null {
		for (const node of list) {
			if (node.id === parentId) return node.type;
			for (const children of Object.values(node.slots ?? {})) {
				const found = findType(children);
				if (found) return found;
			}
		}
		return null;
	}
	const slotDef = $derived(
		editor.config.components[findType(editor.document.root) ?? '']?.slots?.[slot]
	);

	const allowed = $derived.by(() => {
		const accepts = slotDef?.accepts;
		const entries = Object.entries(editor.config.components);
		if (!accepts) return entries;
		return entries.filter(([type]) => accepts.includes(type));
	});
	const dropId = $derived(encodeDropId(parentId, slot));

	function add(type: string): void {
		ctx?.insertInto(parentId, slot, type);
		open = false;
	}
</script>

<div class={`spb-slot ${className ?? ''}`} data-builder-slot={slot}>
	<DndDroppable id={dropId} strategy={sortable()}>
		{#if nodes.length === 0}
			<p class="spb-slot-empty">Empty slot</p>
		{/if}
		{#each nodes as node, index (node.id)}
			<DndDraggable id={node.id} position={index}>
				<EditableNode
					{node}
					{config}
					selected={editor.selectedId === node.id}
					onselect={(id) => editor.select(id)}
				/>
			</DndDraggable>
		{/each}
	</DndDroppable>
	{#if !editor.readonly}
		<div class="spb-slot-add">
			<button
				type="button"
				class="spb-slot-add-btn"
				aria-label={`Add to ${slot}`}
				onclick={() => (open = !open)}
			>
				<Plus size={14} /> Add block
			</button>
			{#if open}
				<div class="spb-slot-menu" role="menu">
					{#each allowed as [type, def] (type)}
						<button type="button" role="menuitem" onclick={() => add(type)}>{def.label}</button>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>
