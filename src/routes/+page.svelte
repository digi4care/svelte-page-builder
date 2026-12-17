<script lang="ts">
	import {
		PageBuilder,
		PageRenderer,
		collectQueryKeys,
		resolveQueries,
		type BuilderDocument,
		type QueryData,
		type SavePayload
	} from '#lib/index.js';
	import { config } from './playground/config.js';

	let document = $state<BuilderDocument>({
		version: 1,
		root: [
			{ id: 'hero', type: 'Heading', props: { text: 'Svelte Page Builder', level: 1 } },
			{
				id: 'copy',
				type: 'Text',
				props: { text: 'Built-ins and your own Svelte blocks use same registry.' }
			},
			{ id: 'note', type: 'Callout', props: { text: 'Consumer extension block.', tone: 'info' } }
		]
	});
	let saved = $state<SavePayload | null>(null);
	let queryData = $state<QueryData>({});

	$effect(() => {
		const keys = collectQueryKeys(document, config);
		let cancelled = false;
		resolveQueries(config, keys).then((data) => {
			if (!cancelled) queryData = data;
		});
		return () => {
			cancelled = true;
		};
	});

	async function fakeUpload(file: File): Promise<{ url: string; alt?: string }> {
		return { url: URL.createObjectURL(file), alt: file.name };
	}
</script>

<svelte:head><title>Svelte Page Builder playground</title></svelte:head>

<div class="playground">
	<div class="studio-frame">
		<PageBuilder
			{config}
			value={document}
			data={queryData}
			title="Marketing page"
			upload={fakeUpload}
			onchange={(next) => {
				document = next;
			}}
			onsave={(payload) => {
				saved = payload;
			}}
		/>
	</div>
	<section>
		<h2>Runtime preview</h2>
		<PageRenderer {config} {document} data={queryData} />
	</section>
	<pre aria-label="Document JSON">{JSON.stringify(document, null, 2)}</pre>
	{#if saved}<p role="status">
			Last save: {saved.status}, {saved.warnings.length} warning(s).
		</p>{/if}
</div>
