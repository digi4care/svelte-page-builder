<script lang="ts">
	import type { ComponentDefinition } from '../types.js';
	interface Props {
		components: Readonly<Record<string, ComponentDefinition>>;
		oninsert: (type: string) => void;
		readonly?: boolean;
	}
	let { components, oninsert, readonly = false }: Props = $props();
	let query = $state('');
	const groups = $derived.by(() => {
		const result: Record<string, Array<[string, ComponentDefinition]>> = {};
		for (const entry of Object.entries(components)) {
			const [type, definition] = entry;
			if (
				!`${definition.label} ${definition.description ?? ''}`
					.toLowerCase()
					.includes(query.toLowerCase())
			)
				continue;
			(result[definition.category ?? 'Other'] ??= []).push([type, definition]);
		}
		return result;
	});
</script>

<aside class="spb-palette" aria-label="Components">
	<label>
		<span class="sr-only">Search components</span><input
			aria-label="Search components"
			placeholder="Search blocks"
			bind:value={query}
		/>
	</label>
	{#each Object.entries(groups) as [category, entries] (category)}
		<section>
			<h2>{category}</h2>
			{#each entries as [type, definition] (type)}
				<button
					type="button"
					aria-label={`Add ${definition.label}`}
					disabled={readonly}
					onclick={() => oninsert(type)}
				>
					{definition.label}
				</button>
			{/each}
		</section>
	{/each}
</aside>
