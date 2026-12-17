<script lang="ts">
	import { getNodeRenderContext } from './render-context.js';
	const ctx = getNodeRenderContext();
</script>

<p data-testid="ctx">{ctx.node.id}</p>
