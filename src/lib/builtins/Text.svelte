<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<p class="spb-text">{text}</p>

<style>
	.spb-text {
		margin: 0;
		line-height: 1.6;
		color: inherit;
	}
</style>
