import { createBuilderConfig } from '#lib/index.js';
import Callout from './Callout.svelte';
import ProductList from './ProductList.svelte';

export const config = createBuilderConfig({
	components: {
		Callout: {
			label: 'Callout',
			category: 'Content',
			component: Callout,
			defaultProps: { text: 'Helpful note', tone: 'info' },
			fields: {
				text: { type: 'textarea', label: 'Text' },
				tone: {
					type: 'select',
					label: 'Tone',
					options: [
						{ label: 'Info', value: 'info' },
						{ label: 'Warning', value: 'warning' }
					]
				}
			}
		},
		ProductList: {
			label: 'Product list',
			category: 'Data',
			component: ProductList,
			defaultProps: { heading: 'Featured products', source: '' },
			fields: {
				heading: { type: 'text', label: 'Heading' },
				source: { type: 'query', label: 'Data source' }
			}
		}
	},
	queries: {
		products: {
			label: 'Products (demo API)',
			load: async () => [
				{ id: 1, name: 'Starter plan', price: 9 },
				{ id: 2, name: 'Pro plan', price: 29 },
				{ id: 3, name: 'Team plan', price: 99 }
			]
		}
	}
});
