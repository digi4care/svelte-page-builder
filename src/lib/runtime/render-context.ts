import { getContext, setContext } from 'svelte';
import type { BuilderConfig, BuilderMode, BuilderNode } from '../types.js';

export interface NodeRenderContext {
	config: BuilderConfig;
	mode: BuilderMode;
	node: BuilderNode;
}

const nodeRenderContextKey = Symbol('svelte-page-builder.node-render-context');

export function setNodeRenderContext(context: NodeRenderContext): void {
	setContext(nodeRenderContextKey, context);
}

export function getNodeRenderContext(): NodeRenderContext {
	const context = getContext<NodeRenderContext>(nodeRenderContextKey);
	if (!context)
		throw new Error('BuilderSlot must be rendered inside a registered builder component.');
	return context;
}
