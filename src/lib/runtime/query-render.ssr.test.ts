import { render } from 'svelte/server';
import { describe, expect, it } from 'vite-plus/test';
import { createBuilderConfig } from '../core/config.js';
import { collectQueryKeys, resolveQueries } from '../core/queries.js';
import ProductList from './__fixtures__/ProductList.svelte';
import PageRenderer from './PageRenderer.svelte';

describe('SSR query binding', () => {
	it('resolves a query and renders its data on the server', async () => {
		const config = createBuilderConfig({
			builtins: false,
			components: {
				ProductList: {
					label: 'Product list',
					component: ProductList,
					defaultProps: { source: '' },
					fields: { source: { type: 'query', label: 'Source' } }
				}
			},
			queries: {
				products: { label: 'Products', load: async () => ['Alpha', 'Beta'] }
			}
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
});
