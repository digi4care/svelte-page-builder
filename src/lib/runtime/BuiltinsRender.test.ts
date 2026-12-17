import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vite-plus/test';
import { createBuilderConfig } from '../core/config.js';
import PageRenderer from './PageRenderer.svelte';
import NodeRenderer from './NodeRenderer.svelte';

const config = createBuilderConfig();

describe('built-in component rendering', () => {
	it('renders Heading with default level and clamps levels', () => {
		render(PageRenderer, {
			config,
			document: {
				version: 1,
				root: [
					{ id: 'h-default', type: 'Heading', props: { text: 'Default' } },
					{ id: 'h-low', type: 'Heading', props: { text: 'Low', level: 0 } },
					{ id: 'h-high', type: 'Heading', props: { text: 'High', level: 9 } }
				]
			}
		});
		expect(screen.getByText('Default').tagName).toBe('H2');
		expect(screen.getByText('Low').tagName).toBe('H1');
		expect(screen.getByText('High').tagName).toBe('H6');
	});

	it('renders Text paragraph', () => {
		render(PageRenderer, {
			config,
			document: { version: 1, root: [{ id: 't', type: 'Text', props: { text: 'Body copy' } }] }
		});
		expect(screen.getByText('Body copy').tagName).toBe('P');
	});

	it('renders Image with src and alt', () => {
		render(PageRenderer, {
			config,
			document: {
				version: 1,
				root: [{ id: 'i', type: 'Image', props: { src: 'https://example.com/x.png', alt: 'X' } }]
			}
		});
		const img = screen.getByAltText('X') as HTMLImageElement;
		expect(img.src).toBe('https://example.com/x.png');
	});

	it('renders Button as link in render mode', () => {
		render(PageRenderer, {
			config,
			document: {
				version: 1,
				root: [{ id: 'b', type: 'Button', props: { text: 'Go', href: '/go' } }]
			}
		});
		const link = screen.getByText('Go');
		expect(link.tagName).toBe('A');
		expect(link).toHaveAttribute('href', '/go');
	});

	it('renders Button as disabled span in edit mode', () => {
		render(NodeRenderer, {
			node: { id: 'b', type: 'Button', props: { text: 'Go', href: '/go' } },
			config,
			mode: 'edit'
		});
		const el = screen.getByText('Go');
		expect(el.tagName).toBe('SPAN');
		expect(el).toHaveAttribute('aria-disabled', 'true');
	});

	it('renders Section tone and background styles', () => {
		render(PageRenderer, {
			config,
			document: {
				version: 1,
				root: [
					{
						id: 's',
						type: 'Section',
						props: { tone: 'dark', background: '#123456', backgroundImage: 'bg.png' },
						slots: { content: [] }
					}
				]
			}
		});
		const el = document.querySelector('section.spb-section') as HTMLElement;
		expect(el).toHaveClass('spb-section-dark');
		expect(el.style.backgroundColor).toBe('rgb(18, 52, 86)');
		expect(el.style.backgroundImage).toContain('bg.png');
	});

	it('renders Columns with two and three columns', () => {
		render(PageRenderer, {
			config,
			document: {
				version: 1,
				root: [
					{
						id: 'two',
						type: 'Columns',
						props: { columns: 2 },
						slots: { column1: [], column2: [], column3: [] }
					},
					{
						id: 'three',
						type: 'Columns',
						props: { columns: 3 },
						slots: { column1: [], column2: [], column3: [] }
					}
				]
			}
		});
		const columns = document.querySelectorAll('.spb-columns');
		expect(columns).toHaveLength(2);
		expect(columns[1]).toHaveClass('spb-columns-three');
		expect(columns[0].querySelectorAll('.spb-column')).toHaveLength(2);
		expect(columns[1].querySelectorAll('.spb-column')).toHaveLength(3);
	});

	it('renders Section slots recursively', () => {
		render(PageRenderer, {
			config,
			document: {
				version: 1,
				root: [
					{
						id: 's',
						type: 'Section',
						props: { tone: 'light' },
						slots: { content: [{ id: 'h', type: 'Heading', props: { text: 'Inside' } }] }
					}
				]
			}
		});
		expect(screen.getByText('Inside')).toBeVisible();
	});
});
