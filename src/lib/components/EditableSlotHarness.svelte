<script lang="ts">
	import { DndController, DndProvider } from '@horuse/svelte-dnd';
	import { setEditorContext } from '../editor/context.js';
	import EditableSlot from './EditableSlot.svelte';
	import type { BuilderConfig, BuilderNode } from '../types.js';
	import type { EditorController } from '../editor/controller.svelte.js';

	let {
		editor,
		config,
		parentId,
		nodes,
		className,
		insertInto
	}: {
		editor: EditorController;
		config: BuilderConfig;
		parentId: string;
		nodes: BuilderNode[];
		className?: string;
		insertInto: (parentId: string | null, slot: string, type: string) => void;
	} = $props();

	const slotName = 'default';
	setEditorContext({ editor, insertInto });
	const dnd = new DndController();
</script>

<DndProvider controller={dnd}>
	<EditableSlot {...{ editor, config, parentId, slot: 'default', nodes, className }} />
</DndProvider>
