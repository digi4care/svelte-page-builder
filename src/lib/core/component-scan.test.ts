import { expect, it } from 'vite-plus/test';
import { scanComponents } from './component-scan.js';

it('finds unknown components recursively', () => {
	const warnings = scanComponents(
		{
			version: 1,
			root: [
				{
					id: 'section',
					type: 'Section',
					props: {},
					slots: { content: [{ id: 'gone', type: 'Removed', props: {} }] }
				}
			]
		},
		{ components: { Section: {} } } as never
	);
	expect(warnings).toEqual([
		{ id: 'gone', type: 'Removed', message: 'Component "Removed" is not registered.' }
	]);
});
