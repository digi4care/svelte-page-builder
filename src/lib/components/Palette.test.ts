import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { expect, it, vi } from 'vite-plus/test';
import Palette from './Palette.svelte';

const components = {
	Heading: {
		label: 'Heading',
		category: 'Typography',
		component: (() => {}) as never,
		defaultProps: {}
	},
	Image: { label: 'Image', category: 'Media', component: (() => {}) as never, defaultProps: {} }
};

it('groups palette blocks and filters by search', async () => {
	render(Palette, { components, oninsert: vi.fn() });
	expect(screen.getByText('Typography')).toBeVisible();
	expect(screen.getByText('Media')).toBeVisible();
	await fireEvent.input(screen.getByLabelText('Search components'), { target: { value: 'image' } });
	expect(screen.getByRole('button', { name: 'Add Image' })).toBeVisible();
	expect(screen.queryByRole('button', { name: 'Add Heading' })).toBeNull();
});
