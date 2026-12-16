import {
	findNode,
	insertNode,
	moveNode,
	updateNodeProps,
	deleteNode,
	duplicateNode,
	type BuilderCommandError,
	type CommandResult,
	type NodeDestination
} from '../core/tree.js';
import { validateDocument } from '../core/validation.js';
import { scanComponents, type ComponentWarning } from '../core/component-scan.js';
import { HistoryManager } from './history.js';
import type { BuilderConfig, BuilderDocument, BuilderNode } from '../types.js';

export type BuilderViewport = 'desktop' | 'tablet' | 'mobile';
export type DocumentStatus = 'draft' | 'published';

export interface SavePayload {
	document: BuilderDocument;
	status: DocumentStatus;
	warnings: ComponentWarning[];
}

export interface EditorError {
	code: string;
	message: string;
}

export interface CreateEditorOptions {
	config: BuilderConfig;
	value: BuilderDocument;
	onchange?: (document: BuilderDocument) => void;
	onpublish?: (document: BuilderDocument) => void | Promise<void>;
	onsave?: (payload: SavePayload) => void | Promise<void>;
	onerror?: (error: EditorError) => void;
	historyLimit?: number;
	readonly?: boolean;
	allowPublishWithWarnings?: boolean;
}

export class EditorController {
	readonly config: BuilderConfig;
	readonly readonly: boolean;
	#history: HistoryManager;
	#historyTick = $state(0);
	#onchange?: CreateEditorOptions['onchange'];
	#onpublish?: CreateEditorOptions['onpublish'];
	#onsave?: CreateEditorOptions['onsave'];
	#onerror?: CreateEditorOptions['onerror'];
	#allowPublishWithWarnings: boolean;

	document: BuilderDocument;
	selectedId = $state<string | null>(null);
	viewport = $state<BuilderViewport>('desktop');
	mode = $state<'edit' | 'preview'>('edit');

	constructor(options: CreateEditorOptions) {
		this.config = options.config;
		this.readonly = options.readonly ?? false;
		const initialDocument = $state.snapshot(options.value);
		const validation = validateDocument(initialDocument, options.config);
		if (!validation.ok) {
			throw new Error(
				`Initial document is invalid: ${validation.issues.map((item) => item.message).join(' ')}`
			);
		}
		this.document = $state(structuredClone(validation.document));
		this.#history = new HistoryManager(validation.document, options.historyLimit);
		this.#onchange = options.onchange;
		this.#onpublish = options.onpublish;
		this.#onsave = options.onsave;
		this.#onerror = options.onerror;
		this.#allowPublishWithWarnings = options.allowPublishWithWarnings ?? false;
	}

	get canUndo(): boolean {
		// Read reactive tick so undo/redo availability updates after history mutations.
		return this.#historyTick >= 0 && this.#history.canUndo;
	}

	get canRedo(): boolean {
		// Read reactive tick so undo/redo availability updates after history mutations.
		return this.#historyTick >= 0 && this.#history.canRedo;
	}

	select(id: string | null): void {
		this.selectedId = id && findNode(this.document, id) ? id : null;
	}

	setViewport(viewport: BuilderViewport): void {
		this.viewport = viewport;
	}

	setMode(mode: 'edit' | 'preview'): void {
		this.mode = mode;
	}

	insert(node: BuilderNode, destination: NodeDestination): CommandResult {
		return this.#apply(insertNode(this.#snapshot(), node, destination));
	}

	updateProps(id: string, props: Record<string, unknown>): CommandResult {
		return this.#apply(updateNodeProps(this.#snapshot(), id, props));
	}

	move(id: string, destination: NodeDestination): CommandResult {
		return this.#apply(moveNode(this.#snapshot(), id, destination));
	}

	delete(id: string): CommandResult {
		return this.#apply(deleteNode(this.#snapshot(), id));
	}

	duplicate(id: string, idFactory?: () => string): CommandResult {
		return this.#apply(duplicateNode(this.#snapshot(), id, idFactory));
	}

	undo(): BuilderDocument | null {
		if (this.readonly) return null;
		const document = this.#history.undo();
		if (!document) return null;
		this.#historyTick += 1;
		this.document = structuredClone(document);
		this.#repairSelection();
		this.#emitChange();
		return $state.snapshot(this.document);
	}

	redo(): BuilderDocument | null {
		if (this.readonly) return null;
		const document = this.#history.redo();
		if (!document) return null;
		this.#historyTick += 1;
		this.document = structuredClone(document);
		this.#repairSelection();
		this.#emitChange();
		return $state.snapshot(this.document);
	}

	replace(document: BuilderDocument): boolean {
		if (this.readonly) return false;
		const validation = validateDocument(document, this.config);
		if (!validation.ok) {
			this.#report({
				code: 'invalid-document',
				message: validation.issues.map((item) => item.message).join(' ')
			});
			return false;
		}
		return this.#commit(validation.document);
	}

	scan(): ComponentWarning[] {
		return scanComponents($state.snapshot(this.document), this.config);
	}

	async save(status: DocumentStatus = 'draft'): Promise<boolean> {
		const snapshot = $state.snapshot(this.document);
		const validation = validateDocument(snapshot, this.config);
		if (!validation.ok) {
			this.#report({
				code: 'invalid-document',
				message: validation.issues.map((item) => item.message).join(' ')
			});
			return false;
		}
		const warnings = scanComponents(validation.document, this.config);
		if (status === 'published' && warnings.length > 0 && !this.#allowPublishWithWarnings) {
			this.#report({
				code: 'unavailable-components',
				message: `Cannot publish: ${warnings.map((warning) => warning.type).join(', ')} not registered.`
			});
			return false;
		}
		try {
			await this.#onsave?.({ document: validation.document, status, warnings });
			return true;
		} catch (error) {
			this.#report({
				code: 'save-failed',
				message: error instanceof Error ? error.message : 'Saving failed.'
			});
			return false;
		}
	}

	async publish(): Promise<boolean> {
		const snapshot = $state.snapshot(this.document);
		const validation = validateDocument(snapshot, this.config);
		if (!validation.ok) {
			this.#report({
				code: 'invalid-document',
				message: validation.issues.map((item) => item.message).join(' ')
			});
			return false;
		}
		try {
			await this.#onpublish?.(validation.document);
			return true;
		} catch (error) {
			this.#report({
				code: 'publish-failed',
				message: error instanceof Error ? error.message : 'Publishing failed.'
			});
			return false;
		}
	}

	#apply(result: CommandResult): CommandResult {
		if (this.readonly) {
			return { ok: false, error: { code: 'readonly', message: 'Editor is read-only.' } };
		}
		if (!result.ok) {
			this.#report(result.error);
			return result;
		}
		const validation = validateDocument(result.document, this.config);
		if (!validation.ok) {
			const error: BuilderCommandError = {
				code: 'invalid-document',
				message: validation.issues.map((item) => item.message).join(' ')
			};
			this.#report(error);
			return { ok: false, error };
		}
		this.#commit(validation.document);
		if (result.selectedId) this.selectedId = result.selectedId;
		this.#repairSelection();
		return {
			ok: true,
			document: $state.snapshot(this.document),
			selectedId: this.selectedId ?? undefined
		};
	}

	#commit(document: BuilderDocument): boolean {
		const next = $state.snapshot(document);
		const committed = this.#history.commit(next);
		if (!committed) return false;
		this.#historyTick += 1;
		this.document = structuredClone(next);
		this.#repairSelection();
		this.#emitChange();
		return true;
	}

	#repairSelection(): void {
		if (this.selectedId && !findNode(this.document, this.selectedId)) this.selectedId = null;
	}

	#snapshot(): BuilderDocument {
		return $state.snapshot(this.document);
	}

	#emitChange(): void {
		this.#onchange?.(this.#snapshot());
	}

	#report(error: EditorError): void {
		this.#onerror?.(error);
	}
}

export function createEditor(options: CreateEditorOptions): EditorController {
	return new EditorController(options);
}
