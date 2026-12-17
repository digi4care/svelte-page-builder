import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vite-plus/test';
import IconField from './__fixtures__/IconField.svelte';
import AutoField from './AutoField.svelte';

describe('AutoField', () => {
	it('emits text input values', async () => {
		const onchange = vi.fn();
		render(AutoField, {
			id: 'text',
			name: 'text',
			field: { type: 'text', label: 'Text' },
			value: 'Before',
			onchange
		});
		await fireEvent.input(screen.getByLabelText('Text'), { target: { value: 'After' } });
		expect(onchange).toHaveBeenCalledWith('After');
	});

	it('emits numbers instead of accidental strings', async () => {
		const onchange = vi.fn();
		render(AutoField, {
			id: 'count',
			name: 'count',
			field: { type: 'number', label: 'Count' },
			value: 1,
			onchange
		});
		await fireEvent.input(screen.getByLabelText('Count'), { target: { value: '4' } });
		expect(onchange).toHaveBeenCalledWith(4);
	});

	it('emits boolean checkbox values and respects readonly', async () => {
		const onchange = vi.fn();
		render(AutoField, {
			id: 'enabled',
			name: 'enabled',
			field: { type: 'boolean', label: 'Enabled' },
			value: true,
			onchange,
			readOnly: true
		});
		expect(screen.getByLabelText('Enabled')).toBeDisabled();
	});

	it('mounts registered custom field components', async () => {
		const onchange = vi.fn();
		render(AutoField, {
			id: 'icon',
			name: 'icon',
			field: { type: 'custom:icon', label: 'Icon' },
			value: 'star',
			onchange,
			customFields: { 'custom:icon': { component: IconField } }
		});
		await fireEvent.click(screen.getByRole('button', { name: 'Set icon' }));
		expect(onchange).toHaveBeenCalledWith('star-next');
	});
});
