import { render } from 'svelte/server';
import { describe, expect, it } from 'vite-plus/test';
import { createBuilderConfig } from '../core/config.js';
import PageRenderer from './PageRenderer.svelte';

describe('SSR', () => {
	it('renders the runtime document to HTML on the server', () => {
		const config = createBuilderConfig({});
		const document = {
			version: 1 as const,
			root: [
				{ id: 'h', type: 'Heading', props: { text: 'Server heading', level: 1 } },
				{
					id: 's',
					type: 'Section',
					props: { padding: '2rem' },
					slots: { content: [{ id: 't', type: 'Text', props: { text: 'Nested text' } }] }
				}
			]
		};
		const { body } = render(PageRenderer, { props: { config, document } });
		expect(body).toContain('Server heading');
		expect(body).toContain('Nested text');
		expect(body).toContain('padding:2rem');
	});
});
