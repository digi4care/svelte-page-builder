import { describe, expect, it } from 'vite-plus/test';
import * as api from '../../src/lib/index.js';
import * as runtime from '../../src/lib/runtime/index.js';

describe('public API', () => {
	it('exposes editor and runtime entry points', () => {
		expect(api).toHaveProperty('PageBuilder');
		expect(api).toHaveProperty('createBuilderConfig');
		expect(runtime).toHaveProperty('PageRenderer');
	});
});
