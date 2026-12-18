import type { BuilderDocument } from '../types.js';
import { HistoryManager } from './history.js';
import { oracleProperty, differs, pass } from '@tanstack/oracles';
import * as fc from 'fast-check';

const page = (name: string): BuilderDocument => ({
	version: 1,
	root: [{ id: name, type: 'Text', props: { text: name } }]
});

type DocName = string;

type Op =
	| { kind: 'commit'; doc: DocName }
	| { kind: 'undo' }
	| { kind: 'redo' }
	| { kind: 'replaceCurrent'; doc: DocName };

interface Plan {
	limit: number;
	initial: DocName;
	ops: Op[];
}

const docs = ['a', 'b', 'c'] as const;
const CAPACITIES = [1, 2, 3, 5] as const;
const DEFAULT_LIMIT = 100;

const docArb = fc.constantFrom(...docs);
const capacityArb = fc.constantFrom(...CAPACITIES);
const opArb: fc.Arbitrary<Op> = fc.oneof(
	fc.record({ kind: fc.constant('commit' as const), doc: docArb }),
	fc.record({ kind: fc.constant('undo' as const) }),
	fc.record({ kind: fc.constant('redo' as const) }),
	fc.record({ kind: fc.constant('replaceCurrent' as const), doc: docArb })
);
const planArb: fc.Arbitrary<Plan> = fc.record({
	limit: capacityArb,
	initial: docArb,
	ops: fc.array(opArb, { maxLength: 10 })
});

function shiftedDoc(doc: DocName, offset: number): DocName {
	const index = docs.indexOf(doc as (typeof docs)[number]);
	return docs[(index + offset + docs.length) % docs.length];
}

function observeCapacityReach(
	history: HistoryManager,
	limit: number,
	observe: (checkpoint: string, value: unknown) => void,
	beforeLength: number,
	committed: boolean
): void {
	if (history.entries.length === limit) {
		observe('reach', 'capacity-exact');
	}
	if (committed && beforeLength === limit && history.entries.length === limit) {
		observe('reach', 'capacity-exceeded');
	}
}

interface State {
	past: DocName[];
	current: DocName;
	future: DocName[];
}

function initial(initial: DocName): State {
	return { past: [], current: initial, future: [] };
}

function apply(state: State, op: Op, limit: number): State {
	switch (op.kind) {
		case 'commit': {
			if (state.current === op.doc) return state;
			const past = [...state.past, state.current];
			const future: DocName[] = [];
			let boundedPast = past;
			const total = past.length + 1;
			if (total > limit) {
				const drop = total - limit;
				boundedPast = past.slice(drop);
			}
			return { past: boundedPast, current: op.doc, future };
		}
		case 'undo': {
			if (state.past.length === 0) return state;
			const prev = state.past[state.past.length - 1];
			return {
				past: state.past.slice(0, -1),
				current: prev,
				future: [state.current, ...state.future]
			};
		}
		case 'redo': {
			if (state.future.length === 0) return state;
			const next = state.future[0];
			return {
				past: [...state.past, state.current],
				current: next,
				future: state.future.slice(1)
			};
		}
		case 'replaceCurrent': {
			if (state.future.length !== 0) return state;
			if (state.current === op.doc) return state;
			return { past: state.past, current: op.doc, future: state.future };
		}
	}
}

const generated = {
	arbitrary: planArb,
	states: ['capacity-exact', 'capacity-exceeded'],
	runs: 20,
	fixedSeeds: [1, 2, 3],
	bases: 5,
	constructed: [
		{
			name: 'capacity-exceeded',
			enters: ['capacity-exact', 'capacity-exceeded'],
			build: (plan: Plan) => ({
				limit: plan.limit,
				initial: plan.initial,
				ops: Array.from({ length: plan.limit + 1 }, (_, i) => ({
					kind: 'commit' as const,
					doc: shiftedDoc(plan.initial, (i % 2) + 1)
				}))
			})
		},
		{
			name: 'capacity-exact',
			enters: ['capacity-exact'],
			build: (plan: Plan) => ({
				limit: plan.limit,
				initial: plan.initial,
				ops: Array.from({ length: plan.limit - 1 }, (_, i) => ({
					kind: 'commit' as const,
					doc: shiftedDoc(plan.initial, (i % 2) + 1)
				}))
			})
		},
		{
			name: 'undo-redo-replace',
			enters: ['capacity-exact', 'capacity-exceeded'],
			build: (plan: Plan) => ({
				limit: plan.limit,
				initial: plan.initial,
				ops: [
					...Array.from({ length: plan.limit }, (_, i) => ({
						kind: 'commit' as const,
						doc: shiftedDoc(plan.initial, (i % 2) + 1)
					})),
					{ kind: 'undo' as const },
					{ kind: 'commit' as const, doc: plan.initial },
					{ kind: 'undo' as const },
					{ kind: 'redo' as const },
					{ kind: 'replaceCurrent' as const, doc: shiftedDoc(plan.initial, 1) }
				]
			})
		}
	]
} as const;

// Law 1: initial state and current state after commits.
oracleProperty<Plan, DocName[], Plan>({
	id: 'history-initial-current',
	law: {
		statement:
			'The current document is the initial document before any commit and the last committed document after commits.',
		authority:
			'User-approved HistoryManager law set (earlier proposal in this request); history.test.ts is existing regression evidence only',
		limits:
			'Only generated operation histories with the approved small document set; does not cover cloning or equality details.'
	},
	histories: generated,
	resolve: (plan) => plan,
	model: (plan) => {
		const expected: DocName[] = [plan.initial];
		let state = initial(plan.initial);
		for (const op of plan.ops) {
			const changed = op.kind === 'commit' && state.current !== op.doc;
			state = apply(state, op, plan.limit);
			if (changed) expected.push(state.current);
		}
		return expected;
	},
	driver: (plan, observe) => {
		const history = new HistoryManager(page(plan.initial), plan.limit);
		observeCapacityReach(history, plan.limit, observe, 0, false);
		observe('current', history.current.root[0].id);
		for (const op of plan.ops) {
			switch (op.kind) {
				case 'commit':
					if (history.current.root[0].id !== op.doc) {
						const beforeLength = history.entries.length;
						const committed = history.commit(page(op.doc));
						observeCapacityReach(history, plan.limit, observe, beforeLength, committed);
						observe('current', history.current.root[0].id);
					}
					break;
				case 'undo':
					history.undo();
					break;
				case 'redo':
					history.redo();
					break;
				case 'replaceCurrent':
					if (!history.canRedo && history.current.root[0].id !== op.doc) {
						history.replaceCurrent(page(op.doc));
					}
					break;
			}
		}
	},
	check: (_plan, observations, expected) => {
		const observed = observations
			.filter((o) => o.checkpoint === 'current')
			.map((o) => o.value as DocName);
		for (let i = 0; i < expected.length; i++) {
			const v = differs(
				'current',
				'history-initial-current',
				observed[i],
				expected[i],
				'current: the observed value differs from the owed value'
			);
			if (v) return v;
		}
		return pass;
	},
	calibrations: [
		{
			name: 'wrong-current',
			law: 'history-initial-current',
			corrupt: (trace) => {
				if (!trace.some((o) => o.checkpoint === 'current')) return undefined;
				return trace.map((o) => ({
					checkpoint: o.checkpoint,
					value: o.checkpoint === 'current' ? '__wrong__' : o.value
				}));
			},
			history: { constructed: 'capacity-exceeded' },
			difference: 'current'
		}
	],
	owns: ['src/lib/editor/history.ts']
});

// Law 2: undo/redo bounds and canUndo/canRedo agreement.
oracleProperty<
	Plan,
	{
		states: Array<{ current: DocName; canUndo: boolean; canRedo: boolean }>;
		results: Array<DocName | null>;
	},
	Plan
>({
	id: 'history-undo-redo-bounds',
	law: {
		statement:
			'Undo and redo stay within bounds, return the correct prior/next snapshot, and canUndo/canRedo agree with the independent two-stack model.',
		authority:
			'User-approved HistoryManager law set (earlier proposal in this request); history.test.ts is existing regression evidence only',
		limits:
			'Generated operation histories only; exact boundary retention at capacity is not asserted beyond bounded length/current.'
	},
	histories: generated,
	resolve: (plan) => plan,
	model: (plan) => {
		const states: Array<{ current: DocName; canUndo: boolean; canRedo: boolean }> = [];
		const results: Array<DocName | null> = [];
		let state = initial(plan.initial);
		states.push({
			current: state.current,
			canUndo: state.past.length > 0,
			canRedo: state.future.length > 0
		});
		for (const op of plan.ops) {
			let result: DocName | null = null;
			if (op.kind === 'undo') {
				result = state.past.length === 0 ? null : state.past[state.past.length - 1];
			} else if (op.kind === 'redo') {
				result = state.future.length === 0 ? null : state.future[0];
			}
			state = apply(state, op, plan.limit);
			if (op.kind === 'undo' || op.kind === 'redo') results.push(result);
			states.push({
				current: state.current,
				canUndo: state.past.length > 0,
				canRedo: state.future.length > 0
			});
		}
		return { states, results };
	},
	driver: (plan, observe) => {
		const history = new HistoryManager(page(plan.initial), plan.limit);
		observeCapacityReach(history, plan.limit, observe, 0, false);
		observe('state', {
			current: history.current.root[0].id,
			canUndo: history.canUndo,
			canRedo: history.canRedo
		});
		for (const op of plan.ops) {
			switch (op.kind) {
				case 'commit':
					if (history.current.root[0].id !== op.doc) {
						const beforeLength = history.entries.length;
						const committed = history.commit(page(op.doc));
						observeCapacityReach(history, plan.limit, observe, beforeLength, committed);
					}
					break;
				case 'undo': {
					const r = history.undo();
					observe('result', r == null ? r : r.root[0].id);
					break;
				}
				case 'redo': {
					const r = history.redo();
					observe('result', r == null ? r : r.root[0].id);
					break;
				}
				case 'replaceCurrent':
					if (!history.canRedo && history.current.root[0].id !== op.doc) {
						history.replaceCurrent(page(op.doc));
					}
					break;
			}
			observe('state', {
				current: history.current.root[0].id,
				canUndo: history.canUndo,
				canRedo: history.canRedo
			});
		}
	},
	check: (_plan, observations, expected) => {
		const observed = observations
			.filter((o) => o.checkpoint === 'state')
			.map((o) => o.value as { current: DocName; canUndo: boolean; canRedo: boolean });
		for (let i = 0; i < expected.states.length; i++) {
			const v =
				differs(
					'state.current',
					'history-undo-redo-bounds',
					observed[i]?.current,
					expected.states[i].current
				) ??
				differs(
					'state.canUndo',
					'history-undo-redo-bounds',
					observed[i]?.canUndo,
					expected.states[i].canUndo
				) ??
				differs(
					'state.canRedo',
					'history-undo-redo-bounds',
					observed[i]?.canRedo,
					expected.states[i].canRedo
				);
			if (v) return v;
		}
		const observedResults = observations
			.filter((o) => o.checkpoint === 'result')
			.map((o) => o.value as DocName | null);
		for (let i = 0; i < expected.results.length; i++) {
			const v = differs(
				'result',
				'history-undo-redo-bounds',
				observedResults[i],
				expected.results[i],
				'result: the observed value differs from the owed value'
			);
			if (v) return v;
		}
		return pass;
	},
	calibrations: [
		{
			name: 'wrong-undo-result',
			law: 'history-undo-redo-bounds',
			corrupt: (trace) => {
				if (!trace.some((o) => o.checkpoint === 'result')) return undefined;
				return trace.map((o) => ({
					checkpoint: o.checkpoint,
					value: o.checkpoint === 'result' ? '__wrong__' : o.value
				}));
			},
			history: { constructed: 'undo-redo-replace' },
			difference: 'result'
		}
	],
	owns: ['src/lib/editor/history.ts']
});

// Law 3: committing after undo discards redo branch.
oracleProperty<Plan, boolean[], Plan>({
	id: 'history-commit-discards-redo',
	law: {
		statement: 'Committing a new document after an undo discards the redo branch.',
		authority:
			'User-approved HistoryManager law set (earlier proposal in this request); history.test.ts is existing regression evidence only',
		limits: 'Generated operation histories; observes canRedo after each commit.'
	},
	histories: generated,
	resolve: (plan) => plan,
	model: (plan) => {
		const expected: boolean[] = [];
		let state = initial(plan.initial);
		for (const op of plan.ops) {
			if (op.kind === 'commit' && state.current !== op.doc) {
				state = apply(state, op, plan.limit);
				expected.push(false);
			} else {
				state = apply(state, op, plan.limit);
			}
		}
		return expected;
	},
	driver: (plan, observe) => {
		const history = new HistoryManager(page(plan.initial), plan.limit);
		observeCapacityReach(history, plan.limit, observe, 0, false);
		for (const op of plan.ops) {
			switch (op.kind) {
				case 'commit': {
					const beforeLength = history.entries.length;
					const committed = history.commit(page(op.doc));
					observeCapacityReach(history, plan.limit, observe, beforeLength, committed);
					if (committed) observe('canRedo', history.canRedo);
					break;
				}
				case 'undo':
					history.undo();
					break;
				case 'redo':
					history.redo();
					break;
				case 'replaceCurrent':
					if (!history.canRedo && history.current.root[0].id !== op.doc)
						history.replaceCurrent(page(op.doc));
					break;
			}
		}
	},
	check: (_plan, observations, expected) => {
		const observed = observations
			.filter((o) => o.checkpoint === 'canRedo')
			.map((o) => o.value as boolean);
		for (let i = 0; i < expected.length; i++) {
			const v = differs(
				'canRedo',
				'history-commit-discards-redo',
				observed[i],
				expected[i],
				'canRedo: the observed value differs from the owed value'
			);
			if (v) return v;
		}
		return pass;
	},
	calibrations: [
		{
			name: 'kept-redo-branch',
			law: 'history-commit-discards-redo',
			corrupt: (trace) => {
				if (!trace.some((o) => o.checkpoint === 'canRedo')) return undefined;
				return trace.map((o) => ({
					checkpoint: o.checkpoint,
					value: o.checkpoint === 'canRedo' ? true : o.value
				}));
			},
			history: { constructed: 'undo-redo-replace' },
			difference: 'canRedo'
		}
	],
	owns: ['src/lib/editor/history.ts']
});

// Law 4: bounded capacity retains current document.
oracleProperty<Plan, Array<{ entries: DocName[]; current: DocName }>, Plan>({
	id: 'history-bounded-capacity',
	law: {
		statement:
			'History remains bounded by configured capacity and always retains its current document.',
		authority:
			'User-approved HistoryManager law set (earlier proposal in this request); history.test.ts is existing regression evidence only',
		limits:
			'Generated capacities are positive values in {1, 2, 3, 5}; asserts exact entry identity and order and current document after every operation. Other capacities and the default limit of 100 are not asserted here.'
	},
	histories: generated,
	resolve: (plan) => plan,
	model: (plan) => {
		const expected: Array<{ entries: DocName[]; current: DocName }> = [];
		let state = initial(plan.initial);
		const entriesOf = (s: State) => [...s.past, s.current, ...s.future];
		expected.push({ entries: entriesOf(state), current: state.current });
		for (const op of plan.ops) {
			state = apply(state, op, plan.limit);
			expected.push({ entries: entriesOf(state), current: state.current });
		}
		return expected;
	},
	driver: (plan, observe) => {
		const history = new HistoryManager(page(plan.initial), plan.limit);
		observeCapacityReach(history, plan.limit, observe, 0, false);
		observe('state', {
			entries: history.entries.map((d) => d.root[0].id),
			current: history.current.root[0].id
		});
		for (const op of plan.ops) {
			switch (op.kind) {
				case 'commit': {
					const beforeLength = history.entries.length;
					const committed = history.commit(page(op.doc));
					observeCapacityReach(history, plan.limit, observe, beforeLength, committed);
					break;
				}
				case 'undo':
					history.undo();
					break;
				case 'redo':
					history.redo();
					break;
				case 'replaceCurrent':
					if (!history.canRedo && history.current.root[0].id !== op.doc)
						history.replaceCurrent(page(op.doc));
					break;
			}
			observe('state', {
				entries: history.entries.map((d) => d.root[0].id),
				current: history.current.root[0].id
			});
		}
	},
	check: (_plan, observations, expected) => {
		const observed = observations
			.filter((o) => o.checkpoint === 'state')
			.map((o) => o.value as { entries: DocName[]; current: DocName });
		for (let i = 0; i < expected.length; i++) {
			const v =
				differs(
					'entries',
					'history-bounded-capacity',
					observed[i]?.entries,
					expected[i].entries,
					'entries: the observed value differs from the owed value'
				) ??
				differs(
					'current',
					'history-bounded-capacity',
					observed[i]?.current,
					expected[i].current,
					'current: the observed value differs from the owed value'
				);
			if (v) return v;
		}
		return pass;
	},
	calibrations: [
		{
			name: 'wrong-capacity-entries',
			law: 'history-bounded-capacity',
			corrupt: (trace) =>
				trace.map((o) => ({
					checkpoint: o.checkpoint,
					value:
						typeof o.value === 'object' && o.value !== null && 'entries' in o.value
							? {
									...(o.value as { entries: DocName[]; current: string }),
									entries: ['__wrong__']
								}
							: o.value
				})),
			history: { constructed: 'capacity-exceeded' },
			difference: 'entries'
		}
	],
	owns: ['src/lib/editor/history.ts']
});

// Law 5: replaceCurrent replaces current without adding entry under no-redo precondition.
interface ReplaceObservation {
	ret: boolean;
	current: DocName;
	canUndo: boolean;
	canRedo: boolean;
	entries: DocName[];
}

oracleProperty<Plan, ReplaceObservation[], Plan>({
	id: 'history-replace-current',
	law: {
		statement:
			'replaceCurrent replaces the current document without adding an entry, when there is no redo branch.',
		authority:
			'User-approved HistoryManager law set (earlier proposal in this request); history.test.ts is existing regression evidence only',
		limits:
			'Only exercises replaceCurrent under the no-redo precondition; redo-branch semantics are intentionally not encoded. Numeric cursor is not publicly observable and is checked only via entries, current, and canUndo/canRedo.'
	},
	histories: generated,
	resolve: (plan) => plan,
	model: (plan) => {
		const expected: ReplaceObservation[] = [];
		let state = initial(plan.initial);
		for (const op of plan.ops) {
			if (op.kind === 'replaceCurrent' && state.future.length === 0) {
				const ret = state.current !== op.doc;
				state = apply(state, op, plan.limit);
				expected.push({
					ret,
					current: state.current,
					canUndo: state.past.length > 0,
					canRedo: state.future.length > 0,
					entries: [...state.past, state.current, ...state.future]
				});
			} else {
				state = apply(state, op, plan.limit);
			}
		}
		return expected;
	},
	driver: (plan, observe) => {
		const history = new HistoryManager(page(plan.initial), plan.limit);
		observeCapacityReach(history, plan.limit, observe, 0, false);
		for (const op of plan.ops) {
			switch (op.kind) {
				case 'commit': {
					const beforeLength = history.entries.length;
					const committed = history.commit(page(op.doc));
					observeCapacityReach(history, plan.limit, observe, beforeLength, committed);
					break;
				}
				case 'undo':
					history.undo();
					break;
				case 'redo':
					history.redo();
					break;
				case 'replaceCurrent':
					if (!history.canRedo) {
						const ret = history.replaceCurrent(page(op.doc));
						observe('replace', {
							ret,
							current: history.current.root[0].id,
							canUndo: history.canUndo,
							canRedo: history.canRedo,
							entries: history.entries.map((d) => d.root[0].id)
						});
					}
					break;
			}
		}
	},
	check: (_plan, observations, expected) => {
		const observed = observations
			.filter((o) => o.checkpoint === 'replace')
			.map((o) => o.value as ReplaceObservation);
		for (let i = 0; i < expected.length; i++) {
			const v =
				differs(
					'ret',
					'history-replace-current',
					observed[i]?.ret,
					expected[i].ret,
					'ret: the observed value differs from the owed value'
				) ??
				differs(
					'current',
					'history-replace-current',
					observed[i]?.current,
					expected[i].current,
					'current: the observed value differs from the owed value'
				) ??
				differs(
					'canUndo',
					'history-replace-current',
					observed[i]?.canUndo,
					expected[i].canUndo,
					'canUndo: the observed value differs from the owed value'
				) ??
				differs(
					'canRedo',
					'history-replace-current',
					observed[i]?.canRedo,
					expected[i].canRedo,
					'canRedo: the observed value differs from the owed value'
				) ??
				differs(
					'entries',
					'history-replace-current',
					observed[i]?.entries,
					expected[i].entries,
					'entries: the observed value differs from the owed value'
				);
			if (v) return v;
		}
		return pass;
	},
	calibrations: [
		{
			name: 'stale-replace-entries',
			law: 'history-replace-current',
			corrupt: (trace) => {
				if (!trace.some((o) => o.checkpoint === 'replace')) return undefined;
				return trace.map((o) => ({
					checkpoint: o.checkpoint,
					value:
						o.checkpoint === 'replace'
							? { ...(o.value as ReplaceObservation), entries: ['__stale__'] }
							: o.value
				}));
			},
			history: { constructed: 'undo-redo-replace' },
			difference: 'entries'
		}
	],
	owns: ['src/lib/editor/history.ts']
});

// Law 6: mutating inputs/outputs does not mutate stored history.
oracleProperty<
	{ initial: DocName },
	{
		constructorInput: DocName;
		commitInput: DocName;
		currentOutput: DocName;
		entriesOutput: DocName;
		undoOutput: DocName;
		redoOutput: DocName;
	},
	{ initial: DocName }
>({
	id: 'history-input-output-isolation',
	law: {
		statement:
			'Mutating an input document passed to the constructor or commit, or a snapshot returned by current, entries, undo, or redo, does not mutate stored history.',
		authority:
			'User-approved HistoryManager law set (earlier proposal in this request); history.test.ts is existing regression evidence only',
		limits:
			'Checks public input/output snapshot isolation only; does not assert cloning as a broader external API promise.'
	},
	histories: [{ initial: 'initial' }],
	label: () => 'isolation',
	model: () => ({
		constructorInput: 'initial',
		commitInput: 'next',
		currentOutput: 'next',
		entriesOutput: 'initial',
		undoOutput: 'initial',
		redoOutput: 'next'
	}),
	driver: (_plan, observe) => {
		const initialDoc = page('initial');
		const history = new HistoryManager(initialDoc, DEFAULT_LIMIT);
		initialDoc.root[0].id = 'MUTATED_CONSTRUCTOR_INPUT';
		observe('constructorInput', history.current?.root?.[0]?.id ?? 'BROKEN');

		const toCommit = page('next');
		history.commit(toCommit);
		toCommit.root[0].id = 'MUTATED_COMMIT_INPUT';
		observe('commitInput', history.current?.root?.[0]?.id ?? 'BROKEN');

		const currentSnapshot = history.current;
		if (currentSnapshot) currentSnapshot.root[0].id = 'MUTATED_CURRENT_OUTPUT';
		observe('currentOutput', history.current?.root?.[0]?.id ?? 'BROKEN');

		const entriesSnapshot = history.entries;
		if (entriesSnapshot && entriesSnapshot.length > 0)
			entriesSnapshot[0].root[0].id = 'MUTATED_ENTRIES_OUTPUT';
		observe('entriesOutput', history.entries?.[0]?.root?.[0]?.id ?? 'BROKEN');

		const undoSnapshot = history.undo();
		if (undoSnapshot) undoSnapshot.root[0].id = 'MUTATED_UNDO_OUTPUT';
		observe('undoOutput', history.current?.root?.[0]?.id ?? 'BROKEN');

		const redoSnapshot = history.redo();
		if (redoSnapshot) redoSnapshot.root[0].id = 'MUTATED_REDO_OUTPUT';
		observe('redoOutput', history.current?.root?.[0]?.id ?? 'BROKEN');
	},
	check: (_plan, observations, expected) => {
		const checkpoints = [
			'constructorInput',
			'commitInput',
			'currentOutput',
			'entriesOutput',
			'undoOutput',
			'redoOutput'
		] as const;
		for (const checkpoint of checkpoints) {
			const observed = observations.find((o) => o.checkpoint === checkpoint)?.value as DocName;
			const v = differs(
				checkpoint,
				'history-input-output-isolation',
				observed,
				expected[checkpoint],
				`${checkpoint}: the observed value differs from the owed value`
			);
			if (v) return v;
		}
		return pass;
	},
	calibrations: [
		{
			name: 'mutated-stored-snapshot',
			law: 'history-input-output-isolation',
			corrupt: (trace) => {
				if (!trace.some((o) => o.checkpoint === 'commitInput')) return undefined;
				return trace.map((o) => ({
					checkpoint: o.checkpoint,
					value: o.checkpoint === 'commitInput' ? 'MUTATED_COMMIT_INPUT' : o.value
				}));
			},
			history: { enumerated: 'isolation' },
			difference: 'commitInput'
		}
	],
	owns: ['src/lib/editor/history.ts']
});

// Law 7: commit returns false for equal documents and true otherwise.
oracleProperty<Plan, boolean[], Plan>({
	id: 'history-commit-return',
	law: {
		statement:
			'commit returns false when the document equals the current document, and true otherwise.',
		authority:
			'User-approved HistoryManager law set (earlier proposal in this request); history.test.ts is existing regression evidence only',
		limits: 'Generated and constructed operation histories; commit return only.'
	},
	histories: generated,
	resolve: (plan) => plan,
	model: (plan) => {
		const expected: boolean[] = [];
		let state = initial(plan.initial);
		for (const op of plan.ops) {
			if (op.kind === 'commit') {
				expected.push(state.current !== op.doc);
			}
			state = apply(state, op, plan.limit);
		}
		return expected;
	},
	driver: (plan, observe) => {
		const history = new HistoryManager(page(plan.initial), plan.limit);
		observeCapacityReach(history, plan.limit, observe, 0, false);
		for (const op of plan.ops) {
			switch (op.kind) {
				case 'commit': {
					const beforeLength = history.entries.length;
					const ret = history.commit(page(op.doc));
					observeCapacityReach(history, plan.limit, observe, beforeLength, ret);
					observe('commitReturn', ret);
					break;
				}
				case 'undo':
					history.undo();
					break;
				case 'redo':
					history.redo();
					break;
				case 'replaceCurrent':
					if (!history.canRedo && history.current.root[0].id !== op.doc) {
						history.replaceCurrent(page(op.doc));
					}
					break;
			}
		}
	},
	check: (_plan, observations, expected) => {
		const observed = observations
			.filter((o) => o.checkpoint === 'commitReturn')
			.map((o) => o.value as boolean);
		for (let i = 0; i < expected.length; i++) {
			const v = differs(
				'commitReturn',
				'history-commit-return',
				observed[i],
				expected[i],
				'commitReturn: the observed value differs from the owed value'
			);
			if (v) return v;
		}
		return pass;
	},
	calibrations: [
		{
			name: 'wrong-commit-return',
			law: 'history-commit-return',
			corrupt: (trace) =>
				trace.map((o) => ({
					checkpoint: o.checkpoint,
					value: o.checkpoint === 'commitReturn' ? !o.value : o.value
				})),
			history: { constructed: 'capacity-exceeded' },
			difference: 'commitReturn'
		}
	],
	owns: ['src/lib/editor/history.ts']
});
