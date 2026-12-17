import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { expect, it, vi } from 'vite-plus/test';
import AutoField from './AutoField.svelte';

it('image field uploads via provider and emits returned url', async () => {
	const upload = vi.fn().mockResolvedValue({ url: 'https://cdn/x.png' });
	const onchange = vi.fn();
	render(AutoField, {
		id: 'f',
		name: 'src',
		field: { type: 'image', label: 'Image' },
		value: '',
		onchange,
		upload
	});
	const input = screen.getByLabelText('Upload Image') as HTMLInputElement;
	const file = new File(['x'], 'x.png', { type: 'image/png' });
	await fireEvent.change(input, { target: { files: [file] } });
	await waitFor(() => expect(onchange).toHaveBeenCalledWith('https://cdn/x.png'));
	expect(upload).toHaveBeenCalledWith(file);
});
