import type { BuilderDocument, BuilderNode, ComponentDefinition } from '../types.js';
import { createBuilderConfig } from './config.js';
import { collectQueryKeys, resolveQueries } from './queries.js';
import { oracleProperty, differs, pass } from '@tanstack/oracles';
import * as fc from 'fast-check';

const Comp = (() => null) as unknown as ComponentDefinition['component'];

const loaders = {
	a: async () => 1,
	b: async () => {
		throw new Error('boom-b');
	},
	c: async () => 'three',
	d: async () => {
		throw 'boom-d';
	}
};

const config = createBuilderConfig({
	components: {
		Comp: {
			label: 'Comp',
			component: Comp,
			defaultProps: { source: '' },
			fields: { source: { type: 'query', label: 'Data source' } },
			slots: {
				content: { accepts: ['Comp', 'Container'] },
				sidebar: { accepts: ['Comp', 'Container'] }
			}
		},
		Container: {
			label: 'Container',
			component: Comp,
			defaultProps: {},
			fields: {},
			slots: {
				content: { accepts: ['Comp', 'Container'] },
				sidebar: { accepts: ['Comp', 'Container'] }
			}
		}
	},
	queries: {
		a: { label: 'A', load: loaders.a },
		b: { label: 'B', load: loaders.b },
		c: { label: 'C', load: loaders.c },
		d: { label: 'D', load: loaders.d }
	}
});

const keyArb = fc.constantFrom('', 'a', 'b', 'c', 'a');

// The generated specification is an ordered list of query keys as they are
// meant to appear in document order. The document is constructed from it in
// the driver; the model never traverses the document.
const specArb = fc.array(keyArb, { maxLength: 12 });

const generated = {
	arbitrary: specArb,
	runs: 20,
	fixedSeeds: [1, 2, 3],
	bases: 5,
	constructed: [
		{ name: 'flat-duplicates', enters: [], build: (spec: string[]) => [...spec] },
		{
			name: 'nested-slot-tree',
			enters: [],
			build: (spec: string[]) => (spec.length > 0 ? [...spec] : ['a', 'b', 'a'])
		},
		{
			name: 'nonempty-registered-keys',
			enters: [],
			build: (_spec: string[]) => ['a', 'b', 'a']
		}
	]
} as const;

function documentFromSpec(spec: string[]): BuilderDocument {
	if (spec.length === 0) {
		return { version: 1 as const, root: [] };
	}
	const nodes: BuilderNode[] = spec.map((key, index) => ({
		id: `n${index}`,
		type: 'Comp',
		props: { source: key },
		slots: {}
	}));
	for (let index = 0; index < nodes.length - 1; index += 1) {
		const slotName = index % 2 === 0 ? 'content' : 'sidebar';
		nodes[index].slots = { ...nodes[index].slots, [slotName]: [nodes[index + 1]] };
	}
	return {
		version: 1 as const,
		root: [
			{
				id: 'root',
				type: 'Container',
				props: {},
				slots: { content: [nodes[0]], sidebar: [] }
			}
		]
	};
}

// Independent model: deduplicate the generated spec in first-seen order.
function expectedKeys(spec: string[]): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const value of spec) {
		if (typeof value === 'string' && value.length > 0 && !seen.has(value)) {
			seen.add(value);
			out.push(value);
		}
	}
	return out;
}

// Law 1: collectQueryKeys returns referenced query keys in first-seen order, deduped.
oracleProperty<string[], string[], string[]>({
	id: 'query-key-collection-order',
	law: {
		statement:
			'collectQueryKeys returns every referenced query key once, in first-seen document order.',
		authority: 'src/lib/core/queries.ts collectQueryKeys implementation contract',
		limits: 'Only registered component schemas (Comp); unknown components contribute nothing.'
	},
	histories: generated,
	resolve: (spec) => spec,
	model: (spec) => expectedKeys(spec),
	driver: (spec, observe) => {
		const document = documentFromSpec(spec);
		observe('keys', [...collectQueryKeys(document, config)]);
	},
	check: (_spec, observations, expected) => {
		const observed = observations
			.filter((o) => o.checkpoint === 'keys')
			.map((o) => o.value as string[]);
		for (const value of observed) {
			const v = differs('keys', 'query-key-collection-order', value, expected);
			if (v) return v;
		}
		return pass;
	},
	calibrations: [
		{
			name: 'reversed-collection',
			law: 'query-key-collection-order',
			history: { constructed: 'nonempty-registered-keys' },
			corrupt: (trace) => {
				const first = trace.find((o) => o.checkpoint === 'keys');
				const arr = Array.isArray(first?.value) ? (first.value as unknown[]) : [];
				if (arr.length === 0) return undefined;
				return trace.map((o) => ({
					checkpoint: o.checkpoint,
					value: Array.isArray(o.value) ? ['__wrong__', ...(o.value as unknown[])] : o.value
				}));
			}
		}
	],
	owns: ['src/lib/core/queries.ts']
});

// Law 2: resolveQueries returns loader results or captured errors per key.
const resolveArb = fc.record({
	keys: fc.uniqueArray(fc.constantFrom('a', 'b', 'c', 'd'), { minLength: 0, maxLength: 4 })
});

const generatedResolve = {
	arbitrary: resolveArb,
	states: ['non-error-rejection'],
	constructed: [
		{
			name: 'non-error-loader',
			enters: ['non-error-rejection'],
			build: (plan: { keys: string[] }) => ({ keys: [...new Set([...plan.keys, 'd'])] })
		}
	],
	runs: 20,
	fixedSeeds: [1, 2, 3],
	bases: 5
} as const;

oracleProperty<{ keys: string[] }, Array<[string, unknown]>, { keys: string[] }>({
	id: 'query-resolve-results',
	law: {
		statement:
			'resolveQueries resolves each key to its loader result and captures loader failures as Error values.',
		authority: 'src/lib/core/queries.ts resolveQueries implementation contract',
		limits:
			'Only keys with defined loaders; missing-loader undefined-vs-omitted behavior is excluded.'
	},
	histories: generatedResolve,
	resolve: (plan) => plan,
	model: (plan) => {
		return plan.keys.map((key) => {
			if (key === 'b') return [key, { __error: 'boom-b', __isError: true }];
			if (key === 'd') return [key, { __error: 'boom-d', __isError: true }];
			if (key === 'a') return [key, 1];
			if (key === 'c') return [key, 'three'];
			return [key, undefined];
		});
	},
	driver: async (plan, observe) => {
		if (plan.keys.includes('d')) observe('reach', 'non-error-rejection');
		const data = await resolveQueries(config, plan.keys);
		const entries = plan.keys.map((key) => {
			const value = data[key];
			if (value instanceof Error) {
				return [key, { __error: value.message, __isError: true }];
			}
			return [key, value];
		});
		observe('result', entries);
	},
	check: (_plan, observations, expected) => {
		const observed = observations
			.filter((o) => o.checkpoint === 'result')
			.map((o) => o.value as Array<[string, unknown]>);
		for (const value of observed) {
			const v = differs('result', 'query-resolve-results', value, expected);
			if (v) return v;
		}
		return pass;
	},
	calibrations: [
		{
			name: 'swapped-result',
			law: 'query-resolve-results',
			history: { constructed: 'non-error-loader' },
			corrupt: (trace) => {
				const first = trace.find((o) => o.checkpoint === 'result');
				const arr = Array.isArray(first?.value) ? (first.value as unknown[]) : [];
				if (arr.length === 0) return undefined;
				return trace.map((o) => ({
					checkpoint: o.checkpoint,
					value: Array.isArray(o.value)
						? (o.value as Array<[string, unknown]>).map(([k]) => [k, '__wrong__'])
						: o.value
				}));
			}
		},
		{
			name: 'unwrapped-non-error-rejection',
			law: 'query-resolve-results',
			history: { constructed: 'non-error-loader' },
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'result' || !Array.isArray(o.value)) return o;
					return {
						checkpoint: o.checkpoint,
						value: (o.value as Array<[string, unknown]>).map(([k, v]) =>
							k === 'd' &&
							v !== null &&
							typeof v === 'object' &&
							'__error' in v &&
							typeof v.__error === 'string'
								? [k, { __error: String((v as Record<string, unknown>).__error) }]
								: [k, v]
						)
					};
				})
		}
	],
	owns: ['src/lib/core/queries.ts']
});
