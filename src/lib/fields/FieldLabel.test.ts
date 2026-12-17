import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vite-plus/test';
import FieldLabel from './FieldLabel.svelte';

const childSnippet = createRawSnippet(() => ({ render: () => '<span>child content</span>' }));

describe('FieldLabel', () => {
	it('renders label associated with field id', () => {
		render(FieldLabel, { id: 'name', label: 'Name', children: childSnippet });
		const label = screen.getByText('Name');
		expect(label).toHaveAttribute('for', 'name');
	});

	it('renders description with id derived from field id', () => {
		render(FieldLabel, {
			id: 'name',
			label: 'Name',
			description: 'Your full name',
			children: childSnippet
		});
		expect(screen.getByText('Your full name')).toHaveAttribute('id', 'name-description');
	});

	it('renders children content', () => {
		render(FieldLabel, { id: 'name', children: childSnippet });
		expect(screen.getByText('child content')).toBeInTheDocument();
	});

	it('omits label and description when not provided', () => {
		render(FieldLabel, { id: 'name', children: childSnippet });
		expect(screen.queryByText('Name')).toBeNull();
	});
});
