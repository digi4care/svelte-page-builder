import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, lazyPlugins } from 'vite-plus';

export default defineConfig({
	fmt: {},
	lint: {
		jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
		rules: { 'vite-plus/prefer-vite-plus-imports': 'error' },
		options: { typeAware: true, typeCheck: true }
	},
	ssr: {
		noExternal: ['svelte-page-builder', 'lucide-svelte']
	},
	plugins: lazyPlugins(() => [
		sveltekit({
			adapter: adapter(),
			preprocess: vitePreprocess()
		})
	])
});
