import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vite-plus/test';
import Toaster from './Toaster.svelte';

describe('Toaster', () => {
	it('renders each toast message', () => {
		render(Toaster, {
			toasts: [
				{ id: '1', message: 'Saved' },
				{ id: '2', message: 'Failed', kind: 'error' }
			]
		});
		expect(screen.getByText('Saved')).toBeInTheDocument();
		expect(screen.getByText('Failed')).toBeInTheDocument();
	});

	it('marks error toasts with error class', () => {
		render(Toaster, { toasts: [{ id: '1', message: 'Failed', kind: 'error' }] });
		expect(screen.getByText('Failed')).toHaveClass('spb-toast-error');
	});

	it('renders nothing for empty toasts', () => {
		render(Toaster, { toasts: [] });
		expect(screen.queryByText(/./)).toBeNull();
	});

	it('live region has polite aria-live', () => {
		render(Toaster, { toasts: [] });
		expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
	});
});
