<script lang="ts">
	import { PageRenderer } from 'svelte-page-builder/runtime';
	import { landingConfig } from '#lib/landing.js';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head><title>SSR landing — svelte-page-builder</title></svelte:head>

<PageRenderer config={landingConfig} document={data.document} data={data.data} />
