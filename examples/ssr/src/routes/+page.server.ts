import { collectQueryKeys, resolveQueries } from 'svelte-page-builder';
import { landingConfig, landingDocument } from '#lib/landing.js';
import type { PageServerLoad } from './$types';

/**
 * SSR/SSG: resolve the document's bound data sources on the server so the
 * rendered HTML already contains real data. Add `export const prerender = true`
 * to turn this into a static (SSG) page.
 */
export const load: PageServerLoad = async () => {
	const keys = collectQueryKeys(landingDocument, landingConfig);
	const data = await resolveQueries(landingConfig, keys);
	return { document: landingDocument, data };
};
