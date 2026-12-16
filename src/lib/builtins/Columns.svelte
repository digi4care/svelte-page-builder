<script lang="ts">
	import type { BuilderRenderContext } from '../types.js';

	let {
		columns = 2,
		background,
		builder
	}: { columns?: 2 | 3; background?: string; builder?: BuilderRenderContext } = $props();
	const Slot = $derived(builder?.Slot);
</script>

<div
	class:spb-columns-three={columns === 3}
	class="spb-columns"
	style={background ? `background-color:${background}` : undefined}
>
	{#if Slot}
		<div class="spb-column"><Slot name="column1" /></div>
		<div class="spb-column"><Slot name="column2" /></div>
		{#if columns === 3}<div class="spb-column"><Slot name="column3" /></div>{/if}
	{/if}
</div>
