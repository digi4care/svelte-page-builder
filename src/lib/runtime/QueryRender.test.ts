import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vite-plus/test';
import { createBuilderConfig } from '../core/config.js';
import ProductList from './__fixtures__/ProductList.svelte';
import PageRenderer from './PageRenderer.svelte';

const config = createBuilderConfig({
	components: {
		ProductList: {
			label: 'Product list',
			component: ProductList,
			defaultProps: { source: '' },
			fields: { source: { type: 'query', label: 'Source' } }
		}
	}
});

describe('runtime query rendering', () => {
	it('passes resolved query data to the component', () => {
		render(PageRenderer, {
			config,
			document: {
				version: 1,
				root: [{ id: 'p', type: 'ProductList', props: { source: 'products' } }]
			},
			data: { products: ['Alpha', 'Beta'] }
		});
		expect(screen.getByText('Alpha')).toBeVisible();
		expect(screen.getByText('Beta')).toBeVisible();
	});

	it('renders nothing for missing query data without crashing', () => {
		render(PageRenderer, {
			config,
			document: {
				version: 1,
				root: [{ id: 'p', type: 'ProductList', props: { source: 'products' } }]
			}
		});
		expect(screen.getByRole('list')).toBeInTheDocument();
		expect(screen.getByRole('list').querySelectorAll('li')).toHaveLength(0);
		expect(screen.queryByText('Alpha')).toBeNull();
		expect(screen.queryByText('Could not render ProductList.')).toBeNull();
		expect(screen.queryByText('Unknown component: ProductList')).toBeNull();
		expect(screen.queryByRole('status')).toBeNull();
	});

	it('keeps siblings rendering when one query component has no data', () => {
		render(PageRenderer, {
			config,
			document: {
				version: 1,
				root: [
					{ id: 'p', type: 'ProductList', props: { source: 'products' } },
					{ id: 'x', type: 'ProductList', props: { source: '' } }
				]
			},
			data: { products: ['Only'] }
		});
		expect(screen.getByText('Only')).toBeVisible();
	});
});
