import { render } from 'svelte/server';
import { describe, expect, it } from 'vite-plus/test';
import { createBuilderConfig } from '../core/config.js';
import { collectQueryKeys, resolveQueries } from '../core/queries.js';
import ProductList from './__fixtures__/ProductList.svelte';
import PageRenderer from './PageRenderer.svelte';

function makeConfig(queries?: NonNullable<Parameters<typeof createBuilderConfig>[0]>['queries']) {
	return createBuilderConfig({
		builtins: false,
		components: {
			ProductList: {
				label: 'Product list',
				component: ProductList,
				defaultProps: { source: '' },
				fields: { source: { type: 'query', label: 'Source' } }
			}
		},
		queries
	});
}

describe('SSR query binding', () => {
	it('resolves a query and renders its data on the server', async () => {
		const config = makeConfig({
			products: { label: 'Products', load: async () => ['Alpha', 'Beta'] }
		});
		const document = {
			version: 1 as const,
			root: [{ id: 'p', type: 'ProductList', props: { source: 'products' } }]
		};
		const data = await resolveQueries(config, collectQueryKeys(document, config));
		const { body } = render(PageRenderer, { props: { config, document, data } });
		expect(body).toContain('Alpha');
		expect(body).toContain('Beta');
	});

	it('does not crash and renders no items when query data is missing', () => {
		const config = makeConfig({
			products: { label: 'Products', load: async () => ['Alpha', 'Beta'] }
		});
		const document = {
			version: 1 as const,
			root: [{ id: 'p', type: 'ProductList', props: { source: 'products' } }]
		};
		const { body } = render(PageRenderer, { props: { config, document } });
		expect(body).not.toContain('Alpha');
		expect(body).not.toContain('Beta');
	});

	it('captures loader errors and renders no items on the server', async () => {
		const config = makeConfig({
			products: {
				label: 'Products',
				load: async () => {
					throw new Error('boom');
				}
			}
		});
		const document = {
			version: 1 as const,
			root: [{ id: 'p', type: 'ProductList', props: { source: 'products' } }]
		};
		const data = await resolveQueries(config, collectQueryKeys(document, config));
		expect(data.products).toBeInstanceOf(Error);
		const { body } = render(PageRenderer, { props: { config, document, data } });
		expect(body).not.toContain('Alpha');
	});

	it('renders no items for an unknown query key', async () => {
		const config = makeConfig();
		const document = {
			version: 1 as const,
			root: [{ id: 'p', type: 'ProductList', props: { source: 'products' } }]
		};
		const data = await resolveQueries(config, ['products']);
		expect(data).toStrictEqual({ products: undefined });
		const { body } = render(PageRenderer, { props: { config, document, data } });
		expect(body).not.toContain('Alpha');
	});
});
