import { defineConfig } from 'vite-plus';

export default defineConfig({
	test: {
		environment: 'node',
		include: ['src/lib/editor/history.oracle.ssr.test.ts']
	}
});
