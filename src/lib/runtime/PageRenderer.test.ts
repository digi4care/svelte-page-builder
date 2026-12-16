import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vite-plus/test';
import type { BuilderConfig } from '../types.js';
import Broken from './__fixtures__/Broken.svelte';
import Container from './__fixtures__/Container.svelte';
import Leaf from './__fixtures__/Leaf.svelte';
import PageRenderer from './PageRenderer.svelte';

const config: BuilderConfig = {
	components: {
		Container: {
			label: 'Container',
			component: Container,
			defaultProps: {},
			slots: { content: {} }
		},
		Leaf: { label: 'Leaf', component: Leaf, defaultProps: { text: '' } },
		Broken: { label: 'Broken', component: Broken, defaultProps: {} }
	}
};

describe('PageRenderer', () => {
	it('passes stored props to registered leaf component', () => {
		render(PageRenderer, {
			config,
			document: { version: 1, root: [{ id: 'leaf', type: 'Leaf', props: { text: 'Hello' } }] }
		});
		expect(screen.getByTestId('leaf')).toHaveTextContent('Hello');
	});

	it('renders nested named slots recursively', () => {
		render(PageRenderer, {
			config,
			document: {
				version: 1,
				root: [
					{
						id: 'container',
						type: 'Container',
						props: {},
						slots: { content: [{ id: 'leaf', type: 'Leaf', props: { text: 'Nested' } }] }
					}
				]
			}
		});
		expect(screen.getByTestId('container')).toContainElement(screen.getByText('Nested'));
	});

	it('renders unknown type fallback without breaking siblings', () => {
		render(PageRenderer, {
			config,
			document: {
				version: 1,
				root: [
					{ id: 'missing', type: 'Missing', props: {} },
					{ id: 'leaf', type: 'Leaf', props: { text: 'Safe' } }
				]
			}
		});
		expect(screen.getByRole('status')).toHaveTextContent('Missing');
		expect(screen.getByText('Safe')).toBeVisible();
	});

	it('isolates failed custom components', () => {
		render(PageRenderer, {
			config,
			document: {
				version: 1,
				root: [
					{ id: 'broken', type: 'Broken', props: {} },
					{ id: 'leaf', type: 'Leaf', props: { text: 'Safe' } }
				]
			}
		});
		expect(screen.getByRole('status')).toHaveTextContent('Broken');
		expect(screen.getByText('Safe')).toBeVisible();
	});
});
