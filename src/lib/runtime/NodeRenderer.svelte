<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import type { BuilderConfig, BuilderMode, BuilderNode, BuilderRenderContext } from '../types.js';
	import BuilderSlot from './BuilderSlot.svelte';
	import { setNodeRenderContext } from './render-context.js';
	import { getQueryData } from './query-context.js';
	import { spacingStyle } from '../core/spacing.js';

	interface Props {
		node: BuilderNode;
		config: BuilderConfig;
		mode?: BuilderMode;
		fallback?: Snippet<[BuilderNode]>;
	}

	let { node, config, mode = 'render', fallback }: Props = $props();
	setNodeRenderContext({
		get node() {
			return node;
		},
		get config() {
			return config;
		},
		get mode() {
			return mode;
		}
	});
	const definition = $derived(config.components[node.type]);
	const queryKey = $derived.by(() => {
		const fields = definition?.fields;
		if (!fields) return undefined;
		for (const [name, field] of Object.entries(fields)) {
			if (field?.type === 'query') {
				const value = node.props[name];
				if (typeof value === 'string' && value.length > 0) return value;
			}
		}
		return undefined;
	});
	const RenderComponent = $derived(
		definition?.component as unknown as Component<Record<string, unknown>> | undefined
	);
	const builder = $derived<BuilderRenderContext>({
		Slot: BuilderSlot,
		isEditing: mode === 'edit',
		nodeId: node.id,
		data: queryKey ? getQueryData()[queryKey] : undefined
	});
	const style = $derived(spacingStyle(node.props));
</script>

{#if RenderComponent}
	<svelte:boundary>
		{#if style}
			<div class="spb-node-spacing" {style}><RenderComponent {...node.props} {builder} /></div>
		{:else}
			<RenderComponent {...node.props} {builder} />
		{/if}
		{#snippet failed()}
			<div role="status">Could not render {node.type}.</div>
		{/snippet}
	</svelte:boundary>
{:else if fallback}
	{@render fallback(node)}
{:else}
	<div role="status">Unknown component: {node.type}</div>
{/if}
