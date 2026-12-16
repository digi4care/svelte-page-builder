<script lang="ts">
	export interface Toast {
		id: string;
		message: string;
		kind?: 'success' | 'error' | 'info';
	}

	interface Props {
		toasts: readonly Toast[];
	}

	let { toasts }: Props = $props();
</script>

<div class="spb-toaster" aria-live="polite" aria-atomic="true" role="status">
	{#each toasts as toast (toast.id)}
		<p class:spb-toast-error={toast.kind === 'error'}>{toast.message}</p>
	{/each}
</div>
