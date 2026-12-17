import { describe, expect, it } from 'vite-plus/test';
import type { BuilderDocument } from '../types.js';
import { HistoryManager } from './history.js';

const page = (name: string): BuilderDocument => ({
	version: 1,
	root: [{ id: name, type: 'Text', props: { text: name } }]
});

describe('HistoryManager', () => {
	it('does not make initial state undoable', () => {
		const history = new HistoryManager(page('initial'));
		expect(history.canUndo).toBe(false);
		expect(history.current).toEqual(page('initial'));
	});

	it('undoes and redoes committed snapshots', () => {
		const history = new HistoryManager(page('initial'));
		history.commit(page('next'));
		expect(history.canUndo).toBe(true);
		expect(history.undo()).toEqual(page('initial'));
		expect(history.canRedo).toBe(true);
		expect(history.redo()).toEqual(page('next'));
	});

	it('truncates future snapshots after new commit', () => {
		const history = new HistoryManager(page('one'));
		history.commit(page('two'));
		history.commit(page('three'));
		history.undo();
		history.commit(page('replacement'));
		expect(history.canRedo).toBe(false);
		expect(history.current).toEqual(page('replacement'));
	});

	it('bounds snapshot capacity', () => {
		const history = new HistoryManager(page('one'), 2);
		history.commit(page('two'));
		history.commit(page('three'));
		expect(history.entries).toEqual([page('two'), page('three')]);
		expect(history.undo()).toEqual(page('two'));
		expect(history.undo()).toBeNull();
	});

	it('does not commit identical snapshots', () => {
		const history = new HistoryManager(page('one'));
		expect(history.commit(page('one'))).toBe(false);
		expect(history.entries).toHaveLength(1);
	});

	it('replaces current snapshot for coalesced field changes', () => {
		const history = new HistoryManager(page('one'));
		history.commit(page('two'));
		history.replaceCurrent(page('three'));
		expect(history.entries).toEqual([page('one'), page('three')]);
	});
});
