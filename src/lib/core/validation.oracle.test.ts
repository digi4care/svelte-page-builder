import { oracleProperty, differs, pass } from '@tanstack/oracles';
import * as fc from 'fast-check';
import { createBuilderConfig } from './config.js';
import { validateDocument } from './validation.js';

const config = createBuilderConfig({
	builtins: false,
	components: {
		Section: {
			label: 'Section',
			component: (() => {}) as never,
			defaultProps: {},
			slots: { content: { accepts: ['Text'], min: 1, max: 2 } }
		},
		Text: { label: 'Text', component: (() => {}) as never, defaultProps: { text: '' } }
	}
});

// Law 1: validator never throws on arbitrary input (safety).
{
	oracleProperty<unknown, { threw: boolean }, unknown>({
		id: 'validation-safety',
		law: {
			statement: 'validateDocument does not throw for any input value.',
			authority: 'src/lib/core/validation.ts validateDocument',
			limits: 'No-throw safety only; correctness of issues is covered by boundary cases.'
		},
		histories: {
			arbitrary: fc.anything(),
			runs: 30,
			fixedSeeds: [1, 2, 3],
			bases: 3,
			constructed: [{ name: 'plain-document', enters: [], build: () => ({ version: 1, root: [] }) }]
		},
		resolve: (input) => input,
		model: () => ({ threw: false }),
		driver: (input, observe) => {
			let threw = false;
			try {
				validateDocument(input, config);
			} catch {
				threw = true;
			}
			observe('threw', threw);
		},
		check: (_input, observations, expected) => {
			const actual = observations.find((o) => o.checkpoint === 'threw')?.value;
			const v = differs('threw', 'validation-safety', actual, expected.threw);
			return v ?? pass;
		},
		calibrations: [
			{
				name: 'reported-threw',
				law: 'validation-safety',
				history: { constructed: 'plain-document' },
				corrupt: (trace) =>
					trace.map((o) =>
						o.checkpoint === 'threw' ? { checkpoint: o.checkpoint, value: true } : o
					)
			}
		],
		owns: ['src/lib/core/validation.ts']
	});
}

// Law 2: structural/duplicate-id constraints on bounded cases.
type H = { kind: string; input: unknown };
const cases: H[] = [
	{ kind: 'non-object', input: 42 },
	{ kind: 'non-object-null', input: null },
	{ kind: 'bad-root', input: { version: 1, root: 'nope' } },
	{ kind: 'bad-version', input: { version: 2, root: [] } },
	{
		kind: 'duplicate-id',
		input: {
			version: 1,
			root: [
				{ id: 'a', type: 'Text', props: {} },
				{ id: 'a', type: 'Text', props: {} }
			]
		}
	},
	{ kind: 'invalid-props', input: { version: 1, root: [{ id: 'a', type: 'Text', props: 'x' }] } },
	{
		kind: 'slot-not-array',
		input: { version: 1, root: [{ id: 's', type: 'Section', props: {}, slots: { content: 'x' } }] }
	},
	{
		kind: 'slot-not-found',
		input: { version: 1, root: [{ id: 's', type: 'Section', props: {}, slots: { aside: [] } }] }
	},
	{
		kind: 'slot-min',
		input: { version: 1, root: [{ id: 's', type: 'Section', props: {}, slots: { content: [] } }] }
	},
	{
		kind: 'slot-max',
		input: {
			version: 1,
			root: [
				{
					id: 's',
					type: 'Section',
					props: {},
					slots: {
						content: [
							{ id: 't1', type: 'Text', props: {} },
							{ id: 't2', type: 'Text', props: {} },
							{ id: 't3', type: 'Text', props: {} }
						]
					}
				}
			]
		}
	},
	{
		kind: 'valid',
		input: {
			version: 1,
			root: [
				{
					id: 's',
					type: 'Section',
					props: {},
					slots: { content: [{ id: 't', type: 'Text', props: { text: 'hi' } }] }
				}
			]
		}
	}
];

type ObservedIssue = {
	code: string;
	path: Array<string | number>;
	severity: 'error' | 'warning';
};

// Independent expectation of the exact issue multiset (code, path, severity)
// for each constructed case. Message text is deliberately not part of the model.
function expectedIssues(kind: string): ObservedIssue[] {
	const error = (code: string, path: Array<string | number>): ObservedIssue => ({
		code,
		path,
		severity: 'error'
	});
	switch (kind) {
		case 'non-object':
		case 'non-object-null':
			return [error('invalid-document', [])];
		case 'bad-root':
			return [error('invalid-root', ['root'])];
		case 'bad-version':
			return [error('unsupported-version', ['version'])];
		case 'duplicate-id':
			return [error('duplicate-id', ['root', 1, 'id'])];
		case 'invalid-props':
			return [error('invalid-props', ['root', 0, 'props'])];
		case 'slot-not-array':
			return [error('invalid-slot-content', ['root', 0, 'slots', 'content'])];
		case 'slot-not-found':
			return [error('slot-not-found', ['root', 0, 'slots', 'aside'])];
		case 'slot-min':
			return [error('slot-min', ['root', 0, 'slots', 'content'])];
		case 'slot-max':
			// The slot itself exceeds max=2, and each of the 3 children is rejected
			// at sibling count 3 (count = 3 - 1 >= max = 2).
			return [
				error('slot-full', ['root', 0, 'slots', 'content']),
				error('slot-full', ['root', 0, 'slots', 'content', 0]),
				error('slot-full', ['root', 0, 'slots', 'content', 1]),
				error('slot-full', ['root', 0, 'slots', 'content', 2])
			];
		case 'valid':
			return [];
		default:
			return [];
	}
}

function canonicalIssueMultiset(issues: ObservedIssue[]): string[] {
	return issues.map((i) => JSON.stringify([i.code, i.path, i.severity])).sort();
}

oracleProperty<H, { ok: boolean; issues: ObservedIssue[] }, H>({
	id: 'validation-structural',
	law: {
		statement:
			'validateDocument reports the exact issue code multiset, issue paths, and severities alongside the ok flag for bounded structural document inputs.',
		authority: 'src/lib/core/validation.ts validateDocument/validateNode',
		limits:
			'Bounded constructed error cases only; the unknown-component warning contract and valid-document identity/cloning are excluded. Issue message text is not asserted (no authority for exact wording).'
	},
	histories: cases,
	label: (h) => h.kind,
	resolve: (h) => h,
	model: (h) => ({ ok: h.kind === 'valid', issues: expectedIssues(h.kind) }),
	driver: (h, observe) => {
		const r = validateDocument(h.input, config);
		observe('ok', r.ok);
		observe(
			'issues',
			r.issues.map((i) => ({ code: i.code, path: [...i.path], severity: i.severity }))
		);
	},
	check: (_h, observations, expected) => {
		const ok = observations.find((o) => o.checkpoint === 'ok')?.value;
		const issues = observations.find((o) => o.checkpoint === 'issues')?.value as ObservedIssue[];
		const v1 = differs('ok', 'validation-structural', ok, expected.ok);
		if (v1) return v1;
		if (!Array.isArray(issues)) {
			return {
				kind: 'violation',
				checkpoint: 'issues',
				law: 'validation-structural',
				difference: 'missing issues observation',
				values: { actual: issues, expected: expected.issues }
			};
		}
		const actualSorted = canonicalIssueMultiset(issues);
		const expectedSorted = canonicalIssueMultiset(expected.issues);
		if (
			actualSorted.length !== expectedSorted.length ||
			actualSorted.some((entry, i) => entry !== expectedSorted[i])
		) {
			return {
				kind: 'violation',
				checkpoint: 'issues',
				law: 'validation-structural',
				difference: 'issue code/path/severity multiset mismatch',
				values: { actual: issues, expected: expected.issues }
			};
		}
		return pass;
	},
	calibrations: [
		{
			name: 'dropped-slot-full-issue',
			law: 'validation-structural',
			difference: 'issue code/path/severity multiset mismatch',
			history: { enumerated: 'slot-max' },
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'issues' || !Array.isArray(o.value)) return o;
					const issues = o.value as ObservedIssue[];
					const dropIndex = issues.findIndex((i) => i.code === 'slot-full' && i.path.length > 3);
					if (dropIndex === -1) return o;
					return {
						checkpoint: o.checkpoint,
						value: issues.filter((_, index) => index !== dropIndex)
					};
				})
		},
		{
			name: 'misplaced-duplicate-id-issue',
			law: 'validation-structural',
			difference: 'issue code/path/severity multiset mismatch',
			history: { enumerated: 'duplicate-id' },
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'issues' || !Array.isArray(o.value)) return o;
					return {
						checkpoint: o.checkpoint,
						value: (o.value as ObservedIssue[]).map((i) =>
							i.code === 'duplicate-id' ? { ...i, path: ['root', 0, 'id'] } : i
						)
					};
				})
		},
		{
			name: 'downgraded-issue-severity',
			law: 'validation-structural',
			difference: 'issue code/path/severity multiset mismatch',
			history: { enumerated: 'duplicate-id' },
			corrupt: (trace) =>
				trace.map((o) => {
					if (o.checkpoint !== 'issues' || !Array.isArray(o.value)) return o;
					return {
						checkpoint: o.checkpoint,
						value: (o.value as ObservedIssue[]).map((i) =>
							i.code === 'duplicate-id' ? { ...i, severity: 'warning' } : i
						)
					};
				})
		},
		{
			name: 'ignored-ok-flag',
			law: 'validation-structural',
			history: { enumerated: 'bad-version' },
			corrupt: (trace) =>
				trace.map((o) => (o.checkpoint === 'ok' ? { checkpoint: o.checkpoint, value: true } : o))
		}
	],
	owns: ['src/lib/core/validation.ts']
});
