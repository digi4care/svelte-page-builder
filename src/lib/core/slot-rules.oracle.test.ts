import { oracleProperty, differs, pass } from '@tanstack/oracles';
import { createBuilderConfig } from './config.js';
import { canInsertIntoSlot } from './slot-rules.js';
import type { ComponentDefinition } from '../types.js';

const comp = (
	slots?: Record<string, { accepts?: string[]; max?: number; min?: number }>
): ComponentDefinition => ({
	label: 'C',
	component: (() => {}) as never,
	defaultProps: {},
	slots
});

const config = createBuilderConfig({
	builtins: false,
	components: {
		Parent: comp({ content: { accepts: ['Child'], max: 2 }, free: {} }),
		Child: comp(),
		Other: comp()
	}
});

type H = { componentType: string; parentType: string | null; slot: string; count: number };

const histories: H[] = [
	{ componentType: 'Child', parentType: null, slot: 'root', count: 0 }, // root registered -> ok
	{ componentType: 'Missing', parentType: null, slot: 'root', count: 0 }, // component-not-found
	{ componentType: 'Child', parentType: 'Nope', slot: 'content', count: 0 }, // parent-not-found
	{ componentType: 'Child', parentType: 'Parent', slot: 'nope', count: 0 }, // slot-not-found
	{ componentType: 'Other', parentType: 'Parent', slot: 'content', count: 0 }, // type-not-accepted
	{ componentType: 'Child', parentType: 'Parent', slot: 'content', count: 2 }, // slot-full
	{ componentType: 'Child', parentType: 'Parent', slot: 'content', count: 1 }, // ok
	{ componentType: 'Other', parentType: 'Parent', slot: 'free', count: 5 }, // no accepts/max -> ok
	{ componentType: 'Child', parentType: 'Parent', slot: 'free', count: 0 } // free accepts anything -> ok
];

function expectedCode(h: H): string | null {
	if (!config.components[h.componentType]) return 'component-not-found';
	if (h.parentType === null) return null; // ok
	const parent = config.components[h.parentType];
	if (!parent) return 'parent-not-found';
	const slot = parent.slots?.[h.slot];
	if (!slot) return 'slot-not-found';
	if (slot.accepts && !slot.accepts.includes(h.componentType)) return 'type-not-accepted';
	if (slot.max !== undefined && h.count >= slot.max) return 'slot-full';
	return null;
}

oracleProperty<H, { ok: boolean; code: string | null }, H>({
	id: 'slot-rules-legality',
	law: {
		statement:
			'canInsertIntoSlot returns ok for registered components at root or accepted non-full slots, and the documented failure code otherwise.',
		authority: 'src/lib/core/slot-rules.ts canInsertIntoSlot',
		limits:
			'Non-root legality and max/accepts boundaries only; root-slot validation policy excluded.'
	},
	histories,
	resolve: (h) => h,
	model: (h) => {
		const code = expectedCode(h);
		return { ok: code === null, code };
	},
	driver: (h, observe) => {
		const r = canInsertIntoSlot(config, h.componentType, {
			parentType: h.parentType,
			slot: h.slot,
			count: h.count
		});
		observe('ok', r.ok);
		observe('code', r.ok ? null : r.error.code);
	},
	check: (_h, observations, expected) => {
		const ok = observations.find((o) => o.checkpoint === 'ok')?.value;
		const code = observations.find((o) => o.checkpoint === 'code')?.value;
		return (
			differs('ok', 'slot-rules-legality', ok, expected.ok) ??
			differs('code', 'slot-rules-legality', code, expected.code) ??
			pass
		);
	},
	calibrations: [
		{
			// histories[5] inserts Child into Parent.content (max 2) at count 2.
			name: 'accepted-full-slot',
			law: 'slot-rules-legality',
			history: { enumerated: 5 },
			corrupt: (trace) =>
				trace.map((o) => ({
					checkpoint: o.checkpoint,
					value: o.checkpoint === 'ok' ? true : o.checkpoint === 'code' ? null : o.value
				}))
		},
		{
			// histories[4] inserts Other into Parent.content (accepts ['Child']) at count 0.
			name: 'accepted-disallowed-type',
			law: 'slot-rules-legality',
			history: { enumerated: 4 },
			corrupt: (trace) =>
				trace.map((o) => ({
					checkpoint: o.checkpoint,
					value: o.checkpoint === 'ok' ? true : o.checkpoint === 'code' ? null : o.value
				}))
		}
	],
	owns: ['src/lib/core/slot-rules.ts']
});
