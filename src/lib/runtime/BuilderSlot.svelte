<script lang="ts">
	import NodeRenderer from './NodeRenderer.svelte';
	import { getNodeRenderContext } from './render-context.js';
	import { getEditorContext } from '../editor/context.js';
	import EditableSlot from '../components/EditableSlot.svelte';

	interface Props {
		name: string;
		class?: string;
	}

	let { name, class: className }: Props = $props();
	const context = getNodeRenderContext();
	const editorContext = getEditorContext();
	const nodes = $derived(context.node.slots?.[name] ?? []);
	const editing = $derived(context.mode === 'edit' && editorContext !== null);
</script>

{#if editing && editorContext}
	<EditableSlot
		editor={editorContext.editor}
		parentId={context.node.id}
		slot={name}
		{className}
		config={context.config}
		{nodes}
	/>
{:else}
	<div class={className} data-builder-slot={name}>
		{#each nodes as node (node.id)}
			<NodeRenderer {node} config={context.config} mode={context.mode} />
		{/each}
	</div>
{/if}
