<script lang="ts">
	import type { BuilderRenderContext } from '#lib/index.js';

	interface Product {
		id: number;
		name: string;
		price: number;
	}
	let { heading = 'Products', builder }: { heading?: string; builder?: BuilderRenderContext } =
		$props();
	const products = $derived(Array.isArray(builder?.data) ? (builder.data as Product[]) : []);
</script>

<div class="pg-products">
	<h3>{heading}</h3>
	{#if products.length === 0}
		<p class="pg-products-empty">Bind a data source in the inspector to see live products.</p>
	{:else}
		<ul>
			{#each products as product (product.id)}
				<li><span>{product.name}</span><strong>${product.price}</strong></li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.pg-products {
		border: 1px solid #e2e8f0;
		border-radius: 10px;
		padding: 1rem;
	}
	.pg-products h3 {
		margin: 0 0 0.6rem;
		font-size: 1.1rem;
	}
	.pg-products ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.4rem;
	}
	.pg-products li {
		display: flex;
		justify-content: space-between;
		padding: 0.45rem 0.6rem;
		background: #f8fafc;
		border-radius: 7px;
	}
	.pg-products-empty {
		margin: 0;
		color: #64748b;
		font-size: 0.9rem;
	}
</style>
