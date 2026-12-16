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
	initial: DocName;
	ops: Op[];
}

const docs = ['a', 'b', 'c'] as const;

const docArb = fc.constantFrom(...docs);
const opArb: fc.Arbitrary<Op> = fc.oneof(
	fc.record({ kind: fc.constant('commit' as const), doc: docArb }),
	fc.constant({ kind: 'undo' as const }),
	fc.constant({ kind: 'redo' as const }),
	fc.record({ kind: fc.constant('replaceCurrent' as const), doc: docArb })
);
const planArb: fc.Arbitrary<Plan> = fc.record({
	initial: docArb,
	ops: fc.array(opArb, { maxLength: 8 })
});

const LIMIT = 3;
const DEFAULT_LIMIT = 100;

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
	runs: 20,
	fixedSeeds: [1, 2, 3],
	bases: 5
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
			if (op.kind === 'commit') {
				if (state.current !== op.doc) {
					state = apply(state, op, DEFAULT_LIMIT);
					expected.push(state.current);
				} else {
					state = apply(state, op, DEFAULT_LIMIT);
				}
			} else {
				state = apply(state, op, DEFAULT_LIMIT);
			}
		}
		return expected;
	},
	driver: (plan, observe) => {
		const history = new HistoryManager(page(plan.initial));
		observe('current', history.current.root[0].id);
		for (const op of plan.ops) {
			switch (op.kind) {
				case 'commit':
					if (history.current.root[0].id !== op.doc) {
						history.commit(page(op.doc));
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
			const v = differs('current', 'history-initial-current', observed[i], expected[i]);
			if (v) return v;
		}
		return pass;
	},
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
			state = apply(state, op, DEFAULT_LIMIT);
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
		const history = new HistoryManager(page(plan.initial));
		observe('state', {
			current: history.current.root[0].id,
			canUndo: history.canUndo,
			canRedo: history.canRedo
		});
		for (const op of plan.ops) {
			switch (op.kind) {
				case 'commit':
					if (history.current.root[0].id !== op.doc) history.commit(page(op.doc));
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
				expected.results[i]
			);
			if (v) return v;
		}
		return pass;
	},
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
				state = apply(state, op, DEFAULT_LIMIT);
				expected.push(false);
			} else {
				state = apply(state, op, DEFAULT_LIMIT);
			}
		}
		return expected;
	},
	driver: (plan, observe) => {
		const history = new HistoryManager(page(plan.initial));
		for (const op of plan.ops) {
			switch (op.kind) {
				case 'commit':
					if (history.commit(page(op.doc))) observe('canRedo', history.canRedo);
					break;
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
			const v = differs('canRedo', 'history-commit-discards-redo', observed[i], expected[i]);
			if (v) return v;
		}
		return pass;
	},
	owns: ['src/lib/editor/history.ts']
});

// Law 4: bounded capacity retains current document.
oracleProperty<Plan, Array<{ length: number; current: DocName }>, Plan>({
	id: 'history-bounded-capacity',
	law: {
		statement:
			'History remains bounded by configured capacity and always retains its current document.',
		authority:
			'User-approved HistoryManager law set (earlier proposal in this request); history.test.ts is existing regression evidence only',
		limits:
			'Capacity fixed at 3 for this oracle; exact identity/order of the initial/oldest snapshot at the boundary is not asserted.'
	},
	histories: generated,
	resolve: (plan) => plan,
	model: (plan) => {
		const expected: Array<{ length: number; current: DocName }> = [];
		let state = initial(plan.initial);
		// model entries as past+current+future
		const entriesOf = (s: State) => s.past.length + 1 + s.future.length;
		expected.push({ length: Math.min(entriesOf(state), LIMIT), current: state.current });
		for (const op of plan.ops) {
			state = apply(state, op, LIMIT);
			expected.push({ length: Math.min(entriesOf(state), LIMIT), current: state.current });
		}
		return expected;
	},
	driver: (plan, observe) => {
		const history = new HistoryManager(page(plan.initial), LIMIT);
		observe('state', { length: history.entries.length, current: history.current.root[0].id });
		for (const op of plan.ops) {
			switch (op.kind) {
				case 'commit':
					history.commit(page(op.doc));
					break;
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
			observe('state', { length: history.entries.length, current: history.current.root[0].id });
		}
	},
	check: (_plan, observations, expected) => {
		const observed = observations
			.filter((o) => o.checkpoint === 'state')
			.map((o) => o.value as { length: number; current: DocName });
		for (let i = 0; i < expected.length; i++) {
			const v =
				differs(
					'entries.length',
					'history-bounded-capacity',
					observed[i]?.length,
					expected[i].length
				) ??
				differs('current', 'history-bounded-capacity', observed[i]?.current, expected[i].current);
			if (v) return v;
		}
		return pass;
	},
	owns: ['src/lib/editor/history.ts']
});

// Law 5: replaceCurrent replaces current without adding entry under no-redo precondition.
oracleProperty<Plan, Array<{ length: number; current: DocName }>, Plan>({
	id: 'history-replace-current',
	law: {
		statement:
			'replaceCurrent replaces the current document without adding an entry, when there is no redo branch.',
		authority:
			'User-approved HistoryManager law set (earlier proposal in this request); history.test.ts is existing regression evidence only',
		limits:
			'Only exercises replaceCurrent under the no-redo precondition; redo-branch semantics are intentionally not encoded.'
	},
	histories: generated,
	resolve: (plan) => plan,
	model: (plan) => {
		const expected: Array<{ length: number; current: DocName }> = [];
		let state = initial(plan.initial);
		for (const op of plan.ops) {
			if (op.kind === 'replaceCurrent' && state.future.length === 0 && state.current !== op.doc) {
				state = apply(state, op, LIMIT);
				const entries = state.past.length + 1 + state.future.length;
				expected.push({ length: Math.min(entries, LIMIT), current: state.current });
			} else {
				state = apply(state, op, LIMIT);
			}
		}
		return expected;
	},
	driver: (plan, observe) => {
		const history = new HistoryManager(page(plan.initial), LIMIT);
		for (const op of plan.ops) {
			switch (op.kind) {
				case 'commit':
					history.commit(page(op.doc));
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
						observe('state', {
							length: history.entries.length,
							current: history.current.root[0].id
						});
					}
					break;
			}
		}
	},
	check: (_plan, observations, expected) => {
		const observed = observations
			.filter((o) => o.checkpoint === 'state')
			.map((o) => o.value as { length: number; current: DocName });
		for (let i = 0; i < expected.length; i++) {
			const v =
				differs(
					'entries.length',
					'history-replace-current',
					observed[i]?.length,
					expected[i].length
				) ??
				differs('current', 'history-replace-current', observed[i]?.current, expected[i].current);
			if (v) return v;
		}
		return pass;
	},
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
		const history = new HistoryManager(initialDoc);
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
				expected[checkpoint]
			);
			if (v) return v;
		}
		return pass;
	},
	owns: ['src/lib/editor/history.ts']
});
