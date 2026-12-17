<script lang="ts">
	let { text, tone = 'info' }: { text: string; tone?: 'info' | 'warning' } = $props();
</script>

<aside class:warning={tone === 'warning'} class="callout">{text}</aside>

<style>
	.callout {
		padding: 1rem;
		border-left: 4px solid #2563eb;
		background: #eff6ff;
	}
	.warning {
		border-color: #d97706;
		background: #fffbeb;
	}
</style>
