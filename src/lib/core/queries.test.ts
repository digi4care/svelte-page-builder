import { describe, expect, it } from 'vite-plus/test';
import { createBuilderConfig } from './config.js';
import { collectQueryKeys, resolveQueries } from './queries.js';
import type { BuilderDocument, ComponentDefinition } from '../types.js';

const ProductList = (() => null) as unknown as ComponentDefinition['component'];

const config = createBuilderConfig({
	components: {
		ProductList: {
			label: 'Product list',
			component: ProductList,
			defaultProps: { source: '' },
			fields: { source: { type: 'query', label: 'Data source' } }
		}
	},
	queries: {
		products: { label: 'Products', load: async () => [{ id: 1, name: 'Widget' }] },
		unused: { label: 'Unused', load: async () => ['nope'] }
	}
});

const document: BuilderDocument = {
	version: 1,
	root: [
		{ id: 'a', type: 'ProductList', props: { source: 'products' } },
		{
			id: 'sec',
			type: 'Section',
			props: { tone: 'light' },
			slots: { content: [{ id: 'b', type: 'ProductList', props: { source: 'products' } }] }
		}
	]
};

describe('query binding', () => {
	it('collects referenced query keys from query-typed props, recursively', () => {
		expect([...collectQueryKeys(document, config)]).toEqual(['products']);
	});

	it('ignores props that are not query fields', () => {
		const doc: BuilderDocument = {
			version: 1,
			root: [{ id: 'h', type: 'Heading', props: { text: 'products', level: 1 } }]
		};
		expect([...collectQueryKeys(doc, config)]).toEqual([]);
	});

	it('resolves only the referenced queries', async () => {
		const data = await resolveQueries(config, collectQueryKeys(document, config));
		expect(data).toEqual({ products: [{ id: 1, name: 'Widget' }] });
		expect(data).not.toHaveProperty('unused');
	});

	it('captures loader errors per key without throwing', async () => {
		const failing = createBuilderConfig({
			queries: {
				boom: {
					label: 'Boom',
					load: async () => {
						throw new Error('nope');
					}
				}
			}
		});
		const data = await resolveQueries(failing, new Set(['boom']));
		expect(data.boom).toBeInstanceOf(Error);
	});
});

describe('query binding edge cases', () => {
	it('collects keys from unknown components only when fields exist', () => {
		const doc: BuilderDocument = {
			version: 1,
			root: [{ id: 'x', type: 'Missing', props: { source: 'products' } }]
		};
		expect([...collectQueryKeys(doc, config)]).toEqual([]);
	});

	it('ignores empty query values', () => {
		const doc: BuilderDocument = {
			version: 1,
			root: [{ id: 'a', type: 'ProductList', props: { source: '' } }]
		};
		expect([...collectQueryKeys(doc, config)]).toEqual([]);
	});

	it('returns undefined for unknown query keys', async () => {
		const data = await resolveQueries(config, new Set(['nope']));
		expect(data).toEqual({ nope: undefined });
	});
});
