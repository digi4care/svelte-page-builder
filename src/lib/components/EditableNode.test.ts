import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vite-plus/test';
import { createBuilderConfig } from '../core/config.js';
import EditableNode from './EditableNode.svelte';

const config = createBuilderConfig({
	builtins: false,
	components: {
		Text: { label: 'Text', component: (() => {}) as never, defaultProps: { text: '' } },
		Card: {
			label: 'Card',
			component: (() => {}) as never,
			defaultProps: {},
			slots: { default: { label: 'Content' } }
		}
	}
});

describe('EditableNode', () => {
	it('renders node label tag', () => {
		render(EditableNode, {
			node: { id: 'n1', type: 'Text', props: { text: 'Hi' } },
			config,
			selected: false,
			onselect: vi.fn()
		});
		expect(screen.getByText('Text')).toBeInTheDocument();
	});

	it('applies selected class when selected', () => {
		const { container } = render(EditableNode, {
			node: { id: 'n1', type: 'Text', props: { text: 'Hi' } },
			config,
			selected: true,
			onselect: vi.fn()
		});
		expect(container.querySelector('.spb-node')).toHaveClass('spb-node-selected');
	});

	it('calls onselect with node id on click', async () => {
		const onselect = vi.fn();
		render(EditableNode, {
			node: { id: 'n1', type: 'Text', props: { text: 'Hi' } },
			config,
			selected: false,
			onselect
		});
		await fireEvent.click(screen.getByRole('group', { name: 'Text' }));
		expect(onselect).toHaveBeenCalledWith('n1');
	});

	it('marks body inert for components without slots', () => {
		const { container } = render(EditableNode, {
			node: { id: 'n1', type: 'Text', props: { text: 'Hi' } },
			config,
			selected: false,
			onselect: vi.fn()
		});
		expect(container.querySelector('.spb-node-body')).toHaveAttribute('inert');
	});

	it('does not mark body inert for components with slots', () => {
		const { container } = render(EditableNode, {
			node: { id: 'c1', type: 'Card', props: {} },
			config,
			selected: false,
			onselect: vi.fn()
		});
		expect(container.querySelector('.spb-node-body')).not.toHaveAttribute('inert');
	});
});
