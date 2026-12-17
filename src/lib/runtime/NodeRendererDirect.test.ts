import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vite-plus/test';
import type { BuilderConfig, BuilderNode } from '../types.js';
import NodeRendererPlainHarness from './NodeRendererPlainHarness.svelte';
import NodeRendererFallbackHarness from './NodeRendererFallbackHarness.svelte';
import Broken from './__fixtures__/Broken.svelte';

const config: BuilderConfig = {
	components: {
		Leaf: { label: 'Leaf', component: (() => {}) as never, defaultProps: { text: '' } },
		Broken: { label: 'Broken', component: Broken, defaultProps: {} }
	}
};

describe('NodeRenderer direct', () => {
	it('renders unknown component fallback message', () => {
		const node: BuilderNode = { id: 'missing', type: 'Missing', props: {} };
		render(NodeRendererPlainHarness, { node, config });
		expect(screen.getByRole('status')).toHaveTextContent('Unknown component: Missing');
	});

	it('isolates failed custom component via boundary', () => {
		const node: BuilderNode = { id: 'broken', type: 'Broken', props: {} };
		render(NodeRendererPlainHarness, { node, config });
		expect(screen.getByRole('status')).toHaveTextContent('Could not render Broken.');
	});

	it('renders provided fallback snippet for unknown type', () => {
		const node: BuilderNode = { id: 'missing2', type: 'Missing', props: {} };
		render(NodeRendererFallbackHarness, { node, config: { components: {} } });
		expect(screen.getByTestId('fallback')).toHaveTextContent('fallback missing2');
	});
});
