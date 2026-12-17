import { decodeDropId, encodeDropId } from './drop-id.js';
import { oracleProperty, differs, pass } from '@tanstack/oracles';
import * as fc from 'fast-check';

const noColon = fc.string({ minLength: 1, maxLength: 8 }).filter((s) => !s.includes(':'));

type Case = { parentId: string | null; slot: string };

const nestedCaseArb: fc.Arbitrary<Case> = fc.record({
	parentId: noColon,
	slot: noColon
});

const caseArb: fc.Arbitrary<Case> = fc.oneof(
	fc.constant({ parentId: null, slot: 'root' }),
	nestedCaseArb
);

const generated = {
	arbitrary: caseArb,
	runs: 20,
	fixedSeeds: [1, 2, 3],
	bases: 5
} as const;

// Law 1: encode then decode round-trips for root and nested destinations.
oracleProperty<Case, { parentId: string | null; slot: string }, Case>({
	id: 'drop-id-roundtrip',
	law: {
		statement:
			'Encoding a drop target and decoding the result returns the original parent and slot.',
		authority: 'src/lib/dnd/drop-id.ts encodeDropId/decodeDropId contract',
		limits:
			"Root destination is exercised only as {parentId:null,slot:'root'}; nested destinations require non-empty, colon-free parentId and slot strings. encodeDropId(null,'x') and other null-parent slot variants are not covered or contractual."
	},
	histories: generated,
	resolve: (c) => c,
	model: (c) => ({ parentId: c.parentId, slot: c.slot }),
	driver: (c, observe) => {
		const id = encodeDropId(c.parentId, c.slot);
		const decoded = decodeDropId(id);
		observe('decoded', decoded);
	},
	check: (_c, observations, expected) => {
		const observed = observations
			.filter((o) => o.checkpoint === 'decoded')
			.map((o) => o.value as { parentId: string | null; slot: string } | null);
		for (const value of observed) {
			const v = differs('decoded', 'drop-id-roundtrip', value, expected);
			if (v) return v;
		}
		return pass;
	},
	calibrations: [
		{
			name: 'broken-decode',
			law: 'drop-id-roundtrip',
			corrupt: (trace) => trace.map((o) => ({ checkpoint: o.checkpoint, value: null }))
		}
	],
	owns: ['src/lib/dnd/drop-id.ts']
});

// Law 2: unrecognized encodings decode to null.
const badIds = [
	'nonsense',
	'',
	'slot:',
	'slot:a',
	'foo:bar:baz',
	'rootx',
	'slot::',
	':',
	'a:b',
	'slot:parent:'
];

const rejectionGenerated = {
	enumerated: badIds,
	states: []
} as const;

oracleProperty<string, null, string>({
	id: 'drop-id-rejection',
	law: {
		statement: 'Decoding an unrecognized drop id returns null.',
		authority: 'src/lib/dnd/drop-id.ts decodeDropId contract',
		limits: 'Fixed set of malformed inputs; colon-containing valid values excluded.'
	},
	histories: rejectionGenerated,
	resolve: (id) => id,
	model: () => null,
	driver: (id, observe) => {
		observe('decoded', decodeDropId(id));
	},
	check: (_id, observations, expected) => {
		const observed = observations.filter((o) => o.checkpoint === 'decoded').map((o) => o.value);
		for (const value of observed) {
			const v = differs('decoded', 'drop-id-rejection', value, expected);
			if (v) return v;
		}
		return pass;
	},
	calibrations: [
		{
			name: 'false-accept',
			law: 'drop-id-rejection',
			corrupt: (trace) =>
				trace.map((o) => ({ checkpoint: o.checkpoint, value: { parentId: 'x', slot: 'y' } }))
		}
	],
	owns: ['src/lib/dnd/drop-id.ts']
});
