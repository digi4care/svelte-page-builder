import { createBuilderConfig, type BuilderDocument } from 'svelte-page-builder';

/**
 * Shared config + seed document used by both the SSR and CSR example apps.
 * createBuilderConfig registers the built-in components by default, so we only
 * add the query sources here.
 */
export const landingConfig = createBuilderConfig({
	queries: {
		plans: {
			label: 'Pricing plans',
			load: async () => [
				{ id: 1, name: 'Starter', price: 0 },
				{ id: 2, name: 'Pro', price: 29 },
				{ id: 3, name: 'Team', price: 99 }
			]
		}
	}
});

export const landingDocument: BuilderDocument = {
	version: 1,
	root: [
		{
			id: 'hero',
			type: 'Section',
			props: { tone: 'dark', padding: '4rem 2rem', background: '#0f172a' },
			slots: {
				content: [
					{
						id: 'hero-title',
						type: 'Heading',
						props: { text: 'Build pages, not boilerplate', level: 1 }
					},
					{
						id: 'hero-sub',
						type: 'Text',
						props: { text: 'A Svelte-native page builder with an isomorphic runtime.' }
					},
					{ id: 'hero-cta', type: 'Button', props: { text: 'Get started', href: '#start' } }
				]
			}
		},
		{
			id: 'features',
			type: 'Columns',
			props: { columns: 3, padding: '3rem 2rem', gap: '1.5rem' },
			slots: {
				column1: [
					{ id: 'f1-h', type: 'Heading', props: { text: 'Extensible', level: 3 } },
					{ id: 'f1-t', type: 'Text', props: { text: 'Register any Svelte component as a block.' } }
				],
				column2: [
					{ id: 'f2-h', type: 'Heading', props: { text: 'Isomorphic', level: 3 } },
					{
						id: 'f2-t',
						type: 'Text',
						props: { text: 'Render under SSR, SSG, or CSR from one document.' }
					}
				],
				column3: [
					{ id: 'f3-h', type: 'Heading', props: { text: 'Stateless', level: 3 } },
					{ id: 'f3-t', type: 'Text', props: { text: 'Your app owns storage, auth, and upload.' } }
				]
			}
		}
	]
};
