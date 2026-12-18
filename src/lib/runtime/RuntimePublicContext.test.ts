import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vite-plus/test';
import type { BuilderConfig, BuilderNode } from '../types.js';
import RenderContextProbe from './RenderContextProbe.svelte';
import ThrowingNodeContextProbe from './ThrowingNodeContextProbe.svelte';

const config: BuilderConfig = {
	components: {
		Leaf: { label: 'Leaf', component: (() => {}) as never, defaultProps: { text: '' } }
	}
};

const node: BuilderNode = { id: 'n1', type: 'Leaf', props: { text: 'Hi' } };

describe('getNodeRenderContext', () => {
	it('throws when called outside a registered builder component', () => {
		expect(() => render(ThrowingNodeContextProbe)).toThrow(
			'BuilderSlot must be rendered inside a registered builder component.'
		);
	});

	it('returns the active node render context when set', () => {
		render(RenderContextProbe, { node, config, mode: 'edit' });
		expect(screen.getByTestId('node-ctx')).toHaveTextContent('n1:edit');
	});
});

describe('getQueryData', () => {
	it('returns an empty object when no query data context is set', () => {
		render(RenderContextProbe, { node, config, setNode: false });
		expect(screen.getByTestId('query-data')).toHaveTextContent('{}');
	});

	it('returns the data provided by setQueryData', () => {
		render(RenderContextProbe, { node, config, setQuery: true, data: { products: ['Alpha'] } });
		expect(screen.getByTestId('query-data')).toHaveTextContent('Alpha');
	});
});
