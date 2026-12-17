<script lang="ts">
	import NodeRenderer from './NodeRenderer.svelte';
	import type { BuilderConfig, BuilderNode } from '../types.js';

	let {
		node,
		config,
		mode = 'render'
	}: { node: BuilderNode; config: BuilderConfig; mode?: 'render' | 'edit' } = $props();
</script>

<NodeRenderer {node} {config} {mode}>
	{#snippet fallback(n)}
		<span data-testid="fallback">fallback {n.id}</span>
	{/snippet}
</NodeRenderer>
