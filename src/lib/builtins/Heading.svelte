<script lang="ts">
	let { text, level = 2 }: { text: string; level?: number } = $props();
	const safeLevel = $derived(Math.min(6, Math.max(1, Math.round(level))));
	const tag = $derived(`h${safeLevel}`);
</script>

<svelte:element this={tag} class={`spb-heading spb-heading-${safeLevel}`}>{text}</svelte:element>

<style>
	.spb-heading {
		margin: 0;
		font-weight: 700;
		line-height: 1.2;
		color: inherit;
		letter-spacing: -0.02em;
	}
	.spb-heading-1 {
		font-size: 2.25rem;
	}
	.spb-heading-2 {
		font-size: 1.75rem;
	}
	.spb-heading-3 {
		font-size: 1.375rem;
	}
	.spb-heading-4 {
		font-size: 1.125rem;
	}
	.spb-heading-5 {
		font-size: 1rem;
	}
	.spb-heading-6 {
		font-size: 0.875rem;
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
</style>
