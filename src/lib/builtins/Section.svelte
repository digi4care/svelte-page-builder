<script lang="ts">
	import type { BuilderRenderContext } from '../types.js';

	let {
		tone = 'light',
		background,
		backgroundImage,
		builder
	}: {
		tone?: 'light' | 'dark';
		background?: string;
		backgroundImage?: string;
		builder?: BuilderRenderContext;
	} = $props();
	const Slot = $derived(builder?.Slot);
	const style = $derived(
		[
			background ? `background-color:${background}` : '',
			backgroundImage
				? `background-image:url(${backgroundImage});background-size:cover;background-position:center`
				: ''
		]
			.filter(Boolean)
			.join(';')
	);
</script>

<section class:spb-section-dark={tone === 'dark'} class="spb-section" style={style || undefined}>
	{#if Slot}
		<Slot name="content" />
	{/if}
</section>
