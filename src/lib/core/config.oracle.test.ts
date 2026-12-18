import { oracleProperty, differs, pass } from '@tanstack/oracles';
import { builtInComponents } from '../builtins/index.js';
import type { ComponentDefinition } from '../types.js';
import { createBuilderConfig, mergeBuilderConfig, BuilderConfigError } from './config.js';

const comp: ComponentDefinition = { label: 'X', component: (() => {}) as never, defaultProps: {} };

const builtinNames = Object.keys(builtInComponents);

// Law 1: createBuilderConfig rejects component collisions with built-ins unless builtins disabled.
{
	const histories = builtinNames.flatMap((name) =>
		[true, false].map((builtins) => ({ name, builtins }))
	);
	// also a custom name
	histories.push({ name: 'CustomX', builtins: true });
	histories.push({ name: 'CustomX', builtins: false });

	oracleProperty<
		{ name: string; builtins: boolean },
		{ threw: boolean },
		{ name: string; builtins: boolean }
	>({
		id: 'config-create-collision',
		law: {
			statement:
				'createBuilderConfig throws BuilderConfigError when a supplied component name collides with a built-in and builtins are enabled; it does not throw when builtins are disabled or the name is new.',
			authority: 'src/lib/core/config.ts createBuilderConfig/assertNoUnexpectedOverrides',
			limits: 'Only component collisions; category/field/query collisions are excluded.'
		},
		histories,
		resolve: (h) => h,
		model: (h) => ({ threw: h.builtins && builtinNames.includes(h.name) }),
		driver: (h, observe) => {
			let threw = false;
			try {
				createBuilderConfig({ builtins: h.builtins, components: { [h.name]: comp } });
			} catch (e) {
				if (e instanceof BuilderConfigError) threw = true;
				else throw e;
			}
			observe('threw', threw);
		},
		check: (_h, observations, expected) => {
			const actual = observations.find((o) => o.checkpoint === 'threw')?.value;
			const v = differs('threw', 'config-create-collision', actual, expected.threw);
			return v ?? pass;
		},
		calibrations: [
			{
				// histories[0] is { name: builtinNames[0], builtins: true } (a built-in collision).
				name: 'missed-builtin-collision',
				law: 'config-create-collision',
				history: { enumerated: 0 },
				corrupt: (trace) =>
					trace.map((o) => ({
						checkpoint: o.checkpoint,
						value: o.checkpoint === 'threw' ? false : o.value
					}))
			}
		],
		owns: ['src/lib/core/config.ts']
	});
}

// Law 2: merged config components object is frozen (immutable snapshot).
{
	const histories = [{ builtins: true }, { builtins: false }];
	oracleProperty<{ builtins: boolean }, { frozen: boolean }, { builtins: boolean }>({
		id: 'config-snapshot-frozen',
		law: {
			statement:
				'createBuilderConfig returns a components record that is frozen, so callers cannot mutate the registered snapshot.',
			authority: 'src/lib/core/config.ts createBuilderConfig Object.freeze',
			limits: 'Shallow freeze of components only; nested component definitions are not cloned.'
		},
		histories,
		resolve: (h) => h,
		model: () => ({ frozen: true }),
		driver: (h, observe) => {
			const cfg = createBuilderConfig({ builtins: h.builtins, components: { CustomX: comp } });
			observe('frozen', Object.isFrozen(cfg.components));
		},
		check: (_h, observations, expected) => {
			const actual = observations.find((o) => o.checkpoint === 'frozen')?.value;
			const v = differs('frozen', 'config-snapshot-frozen', actual, expected.frozen);
			return v ?? pass;
		},
		calibrations: [
			{
				name: 'unfrozen-components-snapshot',
				law: 'config-snapshot-frozen',
				history: { enumerated: 0 },
				corrupt: (trace) =>
					trace.map((o) => ({
						checkpoint: o.checkpoint,
						value: o.checkpoint === 'frozen' ? false : o.value
					}))
			}
		],
		owns: ['src/lib/core/config.ts']
	});
}

// Law 3: merge collision/override boundary.
{
	type H = { extName: string; allow: boolean };
	const histories: H[] = [];
	for (const extName of ['A', 'B'])
		for (const allow of [false, true]) histories.push({ extName, allow });
	// base always has A
	oracleProperty<H, { threw: boolean; hasExt: boolean }, H>({
		id: 'config-merge-override',
		law: {
			statement:
				'mergeBuilderConfig throws on a component collision unless the name is in allowOverrides; when allowed or non-colliding, the extension component is present in the merged result.',
			authority: 'src/lib/core/config.ts mergeBuilderConfig/assertNoUnexpectedOverrides',
			limits:
				'Component overrides only; field overrides require allowFieldOverrides (not covered here).'
		},
		histories,
		resolve: (h) => h,
		model: (h) => {
			const collision = h.extName === 'A';
			const threw = collision && !h.allow;
			return { threw, hasExt: !threw };
		},
		driver: (h, observe) => {
			const base = createBuilderConfig({ builtins: false, components: { A: comp } });
			const extComp = { ...comp, label: 'Ext' };
			let threw = false;
			let merged: ReturnType<typeof mergeBuilderConfig> | undefined;
			try {
				merged = mergeBuilderConfig(
					base,
					{ components: { [h.extName]: extComp } },
					h.allow ? { allowOverrides: [h.extName] } : {}
				);
			} catch (e) {
				if (e instanceof BuilderConfigError) threw = true;
				else throw e;
			}
			observe('threw', threw);
			observe('hasExt', merged ? merged.components[h.extName] === extComp : false);
		},
		check: (_h, observations, expected) => {
			const threw = observations.find((o) => o.checkpoint === 'threw')?.value;
			const hasExt = observations.find((o) => o.checkpoint === 'hasExt')?.value;
			return (
				differs('threw', 'config-merge-override', threw, expected.threw) ??
				(expected.threw
					? pass
					: (differs('hasExt', 'config-merge-override', hasExt, expected.hasExt) ?? pass))
			);
		},
		calibrations: [
			{
				// histories[0] is { extName: 'A', allow: false } (an unallowed collision).
				name: 'missed-merge-collision',
				law: 'config-merge-override',
				history: { enumerated: 0 },
				corrupt: (trace) =>
					trace.map((o) => ({
						checkpoint: o.checkpoint,
						value: o.checkpoint === 'threw' ? false : o.value
					}))
			},
			{
				// histories[1] is { extName: 'A', allow: true } (an allowed override).
				name: 'dropped-allowed-override',
				law: 'config-merge-override',
				history: { enumerated: 1 },
				corrupt: (trace) =>
					trace.map((o) => ({
						checkpoint: o.checkpoint,
						value: o.checkpoint === 'hasExt' ? false : o.value
					}))
			}
		],
		owns: ['src/lib/core/config.ts']
	});
}

// Law 4: merge does not mutate base.
{
	oracleProperty<{ n: number }, { unchanged: boolean }, { n: number }>({
		id: 'config-merge-no-mutation',
		law: {
			statement: 'mergeBuilderConfig does not mutate the base config components.',
			authority: 'src/lib/core/config.ts mergeBuilderConfig',
			limits: 'Components record only.'
		},
		histories: [{ n: 1 }],
		resolve: (h) => h,
		model: () => ({ unchanged: true }),
		driver: (_h, observe) => {
			const base = createBuilderConfig({ builtins: false, components: { A: comp } });
			const originalEntries = Object.entries(base.components);
			const originalA = base.components.A;
			let threw = false;
			try {
				mergeBuilderConfig(
					base,
					{ components: { A: { ...comp, label: 'Ext' } } },
					{ allowOverrides: ['A'] }
				);
			} catch (e) {
				if (e instanceof BuilderConfigError) threw = true;
				else throw e;
			}
			const unchanged =
				!threw &&
				base.components.A === originalA &&
				Object.keys(base.components).length === originalEntries.length &&
				originalEntries.every(([key, value]) => base.components[key] === value);
			observe('unchanged', unchanged);
		},
		check: (_h, observations, expected) => {
			const actual = observations.find((o) => o.checkpoint === 'unchanged')?.value;
			const v = differs('unchanged', 'config-merge-no-mutation', actual, expected.unchanged);
			return v ?? pass;
		},
		calibrations: [
			{
				name: 'mutated-base-config',
				law: 'config-merge-no-mutation',
				history: { enumerated: 0 },
				corrupt: (trace) =>
					trace.map((o) => ({
						checkpoint: o.checkpoint,
						value: o.checkpoint === 'unchanged' ? false : o.value
					}))
			}
		],
		owns: ['src/lib/core/config.ts']
	});
}
