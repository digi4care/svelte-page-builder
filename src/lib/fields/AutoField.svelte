<script lang="ts">
	import type { Component } from 'svelte';
	import type {
		CustomFieldDefinition,
		CustomFieldProps,
		Field,
		QueryDefinition,
		UploadProvider
	} from '../types.js';

	interface Props {
		id: string;
		name: string;
		field: Field;
		value: unknown;
		onchange: (value: unknown) => void;
		readOnly?: boolean;
		customFields?: Readonly<Record<string, CustomFieldDefinition>>;
		queries?: Readonly<Record<string, QueryDefinition>>;
		upload?: UploadProvider;
	}

	let {
		id,
		name,
		field,
		value,
		onchange,
		readOnly = false,
		customFields,
		queries,
		upload
	}: Props = $props();
	let uploading = $state(false);
	let uploadError = $state<string | null>(null);

	async function handleUpload(event: Event): Promise<void> {
		const file = (event.currentTarget as HTMLInputElement).files?.[0];
		if (!file || !upload) return;
		uploading = true;
		uploadError = null;
		try {
			const result = await upload(file);
			onchange(result.url);
		} catch (error) {
			uploadError = error instanceof Error ? error.message : 'Upload failed.';
		} finally {
			uploading = false;
		}
	}
	const custom = $derived(customFields?.[field.type]);
	const CustomComponent = $derived(
		custom?.component as unknown as Component<CustomFieldProps<unknown>> | undefined
	);
	const description = $derived(field.description);
	const label = $derived(field.label ?? name);
	const selectedIndex = $derived.by(() => {
		if (field.type !== 'select' && field.type !== 'radio') return -1;
		return field.options.findIndex((option) => Object.is(option.value, value));
	});

	function selectValue(event: Event): void {
		if (field.type !== 'select' && field.type !== 'radio') return;
		const index = Number((event.currentTarget as HTMLSelectElement | HTMLInputElement).value);
		const option = field.options[index];
		if (option) onchange(option.value);
	}
</script>

{#if field.type === 'text'}
	<label class="spb-field" for={id}>
		<span>{label}</span>
		<input
			{id}
			{name}
			type="text"
			value={typeof value === 'string' ? value : ''}
			placeholder={field.placeholder}
			disabled={readOnly || field.readOnly}
			aria-describedby={description ? `${id}-description` : undefined}
			oninput={(event) => onchange(event.currentTarget.value)}
		/>
		{#if description}<small id={`${id}-description`}>{description}</small>{/if}
	</label>
{:else if field.type === 'textarea'}
	<label class="spb-field" for={id}>
		<span>{label}</span>
		<textarea
			{id}
			{name}
			rows={field.rows ?? 4}
			placeholder={field.placeholder}
			disabled={readOnly || field.readOnly}
			aria-describedby={description ? `${id}-description` : undefined}
			oninput={(event) => onchange(event.currentTarget.value)}
			>{typeof value === 'string' ? value : ''}</textarea
		>
		{#if description}<small id={`${id}-description`}>{description}</small>{/if}
	</label>
{:else if field.type === 'number'}
	<label class="spb-field" for={id}>
		<span>{label}</span>
		<input
			{id}
			{name}
			type="number"
			value={typeof value === 'number' ? value : ''}
			min={field.min}
			max={field.max}
			step={field.step}
			placeholder={field.placeholder}
			disabled={readOnly || field.readOnly}
			oninput={(event) => {
				const next = event.currentTarget.valueAsNumber;
				onchange(Number.isNaN(next) ? undefined : next);
			}}
		/>
	</label>
{:else if field.type === 'boolean'}
	<label class="spb-field" for={id}>
		<input
			{id}
			{name}
			type="checkbox"
			checked={value === true}
			disabled={readOnly || field.readOnly}
			onchange={(event) => onchange(event.currentTarget.checked)}
		/>
		<span>{label}</span>
	</label>
{:else if field.type === 'color'}
	<label class="spb-field" for={id}>
		<span>{label}</span>
		<input
			{id}
			{name}
			type="color"
			value={typeof value === 'string' ? value : '#000000'}
			disabled={readOnly || field.readOnly}
			oninput={(event) => onchange(event.currentTarget.value)}
		/>
	</label>
{:else if field.type === 'image'}
	<div class="spb-field">
		<span>{label}</span>
		<input
			{id}
			{name}
			type="text"
			value={typeof value === 'string' ? value : ''}
			placeholder="https://"
			disabled={readOnly || field.readOnly}
			oninput={(event) => onchange(event.currentTarget.value)}
		/>
		{#if upload}
			<input
				id={`${id}-upload`}
				type="file"
				accept={field.accept ?? 'image/*'}
				aria-label={`Upload ${label}`}
				disabled={readOnly || field.readOnly || uploading}
				onchange={handleUpload}
			/>
			{#if uploading}<small role="status">Uploading…</small>{/if}
			{#if uploadError}<small class="spb-field-error" role="status">{uploadError}</small>{/if}
		{/if}
		{#if typeof value === 'string' && value}<img
				src={value}
				alt=""
				class="spb-field-preview"
			/>{/if}
		{#if description}<small id={`${id}-description`}>{description}</small>{/if}
	</div>
{:else if field.type === 'query'}
	<label class="spb-field" for={id}>
		<span>{label}</span>
		<select
			{id}
			{name}
			value={typeof value === 'string' ? value : ''}
			disabled={readOnly || field.readOnly}
			onchange={(event) => onchange(event.currentTarget.value)}
		>
			<option value="">— No data source —</option>
			{#each Object.entries(queries ?? {}) as [key, def] (key)}
				<option value={key}>{def.label ?? key}</option>
			{/each}
		</select>
		{#if description}<small id={`${id}-description`}>{description}</small>{/if}
	</label>
{:else if field.type === 'select'}
	<label class="spb-field" for={id}>
		<span>{label}</span>
		<select
			{id}
			{name}
			value={selectedIndex}
			disabled={readOnly || field.readOnly}
			onchange={selectValue}
		>
			{#each field.options as option, index (index)}
				<option value={index}>{option.label}</option>
			{/each}
		</select>
	</label>
{:else if field.type === 'radio'}
	<fieldset class="spb-field" disabled={readOnly || field.readOnly}>
		<legend>{label}</legend>
		{#each field.options as option, index (index)}
			<label>
				<input
					type="radio"
					{name}
					value={index}
					checked={selectedIndex === index}
					onchange={selectValue}
				/>
				{option.label}
			</label>
		{/each}
	</fieldset>
{:else if CustomComponent}
	<CustomComponent
		{id}
		{name}
		{field}
		{value}
		readOnly={readOnly || field.readOnly === true}
		{onchange}
	/>
{:else}
	<div class="spb-field-error" role="status">No field editor is registered for {field.type}.</div>
{/if}
