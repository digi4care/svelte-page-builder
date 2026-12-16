<script lang="ts">
	import Copy from '@lucide/svelte/icons/copy';
	import Settings2 from '@lucide/svelte/icons/settings-2';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { findNode } from '../core/tree.js';
	import { SPACING_KEYS, spacingFields } from '../core/spacing.js';
	import type { EditorController } from '../editor/controller.svelte.js';
	import type { UploadProvider } from '../types.js';
	import AutoField from '../fields/AutoField.svelte';

	interface Props {
		editor: EditorController;
		upload?: UploadProvider;
		onduplicate: (id: string) => void;
		ondelete: (id: string) => void;
	}

	let { editor, upload, onduplicate, ondelete }: Props = $props();
	const node = $derived(editor.selectedId ? findNode(editor.document, editor.selectedId) : null);
	const definition = $derived(node ? editor.config.components[node.type] : null);
	const fields = $derived(Object.entries(definition?.fields ?? {}).filter(([, field]) => field));
</script>

<aside class="spb-inspector" aria-label="Inspector">
	{#if node && definition}
		<header class="spb-inspector-head">
			<Settings2 size={16} />
			<h2>{definition.label}</h2>
			{#if !editor.readonly}
				<span class="spb-inspector-actions">
					<button
						type="button"
						class="spb-icon-btn"
						aria-label={`Duplicate ${definition.label}`}
						onclick={() => onduplicate(node.id)}
					>
						<Copy size={14} />
					</button>
					<button
						type="button"
						class="spb-icon-btn"
						aria-label={`Delete ${definition.label}`}
						onclick={() => ondelete(node.id)}
					>
						<Trash2 size={14} />
					</button>
				</span>
			{/if}
		</header>
		{#if definition.description}<p class="spb-inspector-desc">{definition.description}</p>{/if}
		{#if fields.length === 0}
			<p class="spb-inspector-empty">This component has no editable properties.</p>
		{:else}
			<div class="spb-inspector-fields">
				{#each fields as [name, field] (name)}
					<AutoField
						id={`field-${node.id}-${name}`}
						field={field!}
						{name}
						value={node.props[name]}
						readOnly={editor.readonly}
						customFields={editor.config.fields}
						queries={editor.config.queries}
						{upload}
						onchange={(value) => editor.updateProps(node.id, { ...node.props, [name]: value })}
					/>
				{/each}
			</div>
		{/if}
		<details class="spb-inspector-section" open>
			<summary>Layout &amp; spacing</summary>
			<div class="spb-inspector-fields">
				{#each SPACING_KEYS as key (key)}
					<AutoField
						id={`spacing-${node.id}-${key}`}
						field={spacingFields[key]}
						name={key}
						value={node.props[key]}
						readOnly={editor.readonly}
						onchange={(value) => editor.updateProps(node.id, { ...node.props, [key]: value })}
					/>
				{/each}
			</div>
		</details>
	{:else}
		<div class="spb-inspector-empty spb-inspector-placeholder">
			<Settings2 size={20} />
			<p>Nothing selected</p>
			<span>Pick a block on the canvas to edit its properties.</span>
		</div>
	{/if}
</aside>
