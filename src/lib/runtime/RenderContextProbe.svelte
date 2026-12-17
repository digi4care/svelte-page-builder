<script lang="ts">
	import { setNodeRenderContext, getNodeRenderContext } from './render-context.js';
	import { setQueryData, getQueryData } from './query-context.js';
	import type { BuilderConfig, BuilderNode, BuilderMode } from '../types.js';

	let {
		node,
		config,
		mode = 'render' as BuilderMode,
		setNode = true,
		setQuery = false,
		data = {}
	}: {
		node: BuilderNode;
		config: BuilderConfig;
		mode?: BuilderMode;
		setNode?: boolean;
		setQuery?: boolean;
		data?: Record<string, unknown>;
	} = $props();

	if (setNode) {
		setNodeRenderContext({ node, config, mode });
	}
	if (setQuery) {
		setQueryData(() => data);
	}

	const nodeCtx = setNode ? getNodeRenderContext() : null;
	const queryData = getQueryData();
</script>

{#if nodeCtx}
	<p data-testid="node-ctx">{nodeCtx.node.id}:{nodeCtx.mode}</p>
{/if}
<p data-testid="query-data">{JSON.stringify(queryData)}</p>
