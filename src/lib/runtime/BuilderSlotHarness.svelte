<script lang="ts">
	import { DndController, DndProvider } from '@horuse/svelte-dnd';
	import { setNodeRenderContext } from './render-context.js';
	import { setEditorContext } from '../editor/context.js';
	import BuilderSlot from './BuilderSlot.svelte';
	import type { BuilderConfig, BuilderNode, BuilderMode } from '../types.js';
	import type { EditorController } from '../editor/controller.svelte.js';

	let {
		node,
		config,
		mode = 'render' as BuilderMode,
		editor = null,
		insertInto = () => {},
		className
	}: {
		node: BuilderNode;
		config: BuilderConfig;
		mode?: BuilderMode;
		editor?: EditorController | null;
		insertInto?: (parentId: string | null, slot: string, type: string) => void;
		className?: string;
	} = $props();

	setNodeRenderContext({ node, config, mode });
	if (editor) {
		setEditorContext({ editor, insertInto });
	}
	const dnd = new DndController();
</script>

<DndProvider controller={dnd}>
	<BuilderSlot name="content" class={className} />
</DndProvider>
