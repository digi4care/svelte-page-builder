<script lang="ts">
	import type { BuilderRenderContext } from '../types.js';

	let {
		text,
		href = '#',
		builder
	}: { text: string; href?: string; builder?: BuilderRenderContext } = $props();
	const editable = $derived(builder?.isEditing ?? false);
	const tag = $derived(editable ? 'span' : 'a');
</script>

<svelte:element
	this={tag}
	class="spb-button"
	href={editable ? undefined : href}
	aria-disabled={editable}
>
	{text}
</svelte:element>
