import { canInsertIntoSlot } from './slot-rules.js';
import type { BuilderConfig, BuilderDocument, BuilderNode, ValidationIssue } from '../types.js';

export type ValidationResult =
	| { ok: true; document: BuilderDocument; issues: ValidationIssue[] }
	| { ok: false; issues: ValidationIssue[] };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function issue(
	issues: ValidationIssue[],
	path: Array<string | number>,
	code: string,
	message: string,
	severity: ValidationIssue['severity'] = 'error'
): void {
	issues.push({ path, code, message, severity });
}

function validateNode(
	value: unknown,
	path: Array<string | number>,
	config: BuilderConfig,
	ids: Set<string>,
	issues: ValidationIssue[],
	parentType: string | null,
	slotName: string,
	siblingCount: number
): value is BuilderNode {
	if (!isRecord(value)) {
		issue(issues, path, 'invalid-node', 'Node must be an object.');
		return false;
	}
	if (typeof value.id !== 'string' || value.id.length === 0) {
		issue(issues, [...path, 'id'], 'invalid-id', 'Node ID must be a non-empty string.');
	} else if (ids.has(value.id)) {
		issue(issues, [...path, 'id'], 'duplicate-id', `Node ID "${value.id}" is duplicated.`);
	} else {
		ids.add(value.id);
	}
	if (typeof value.type !== 'string' || value.type.length === 0) {
		issue(issues, [...path, 'type'], 'invalid-type', 'Node type must be a non-empty string.');
	} else if (!config.components[value.type]) {
		issue(
			issues,
			[...path, 'type'],
			'unknown-component',
			`Component "${value.type}" is not registered.`,
			'warning'
		);
	}
	if (!isRecord(value.props)) {
		issue(issues, [...path, 'props'], 'invalid-props', 'Node props must be an object.');
	}

	const nodeType = typeof value.type === 'string' ? value.type : '';
	if (parentType !== null && nodeType && config.components[nodeType]) {
		const allowed = canInsertIntoSlot(config, nodeType, {
			parentType,
			slot: slotName,
			count: siblingCount - 1
		});
		if (!allowed.ok) issue(issues, path, allowed.error.code, allowed.error.message);
	}

	if (value.slots !== undefined && !isRecord(value.slots)) {
		issue(issues, [...path, 'slots'], 'invalid-slots', 'Node slots must be an object.');
		return false;
	}

	if (isRecord(value.slots)) {
		const definition = config.components[nodeType];
		for (const [name, children] of Object.entries(value.slots)) {
			const slotPath = [...path, 'slots', name];
			if (!Array.isArray(children)) {
				issue(issues, slotPath, 'invalid-slot-content', 'Slot content must be an array.');
				continue;
			}
			if (!definition?.slots?.[name]) {
				issue(
					issues,
					slotPath,
					'slot-not-found',
					`Slot "${name}" is not declared by "${nodeType}".`
				);
			}
			const slot = definition?.slots?.[name];
			if (slot?.min !== undefined && children.length < slot.min) {
				issue(
					issues,
					slotPath,
					'slot-min',
					`Slot "${name}" requires at least ${slot.min} component(s).`
				);
			}
			if (slot?.max !== undefined && children.length > slot.max) {
				issue(
					issues,
					slotPath,
					'slot-full',
					`Slot "${name}" accepts at most ${slot.max} component(s).`
				);
			}
			children.forEach((child, index) =>
				validateNode(
					child,
					[...slotPath, index],
					config,
					ids,
					issues,
					nodeType,
					name,
					children.length
				)
			);
		}
	}
	return true;
}

export function validateDocument(input: unknown, config: BuilderConfig): ValidationResult {
	const issues: ValidationIssue[] = [];
	if (!isRecord(input)) {
		issue(issues, [], 'invalid-document', 'Document must be an object.');
		return { ok: false, issues };
	}
	if (input.version !== 1) {
		issue(issues, ['version'], 'unsupported-version', 'Document version must be 1.');
	}
	const root = input.root;
	if (!Array.isArray(root)) {
		issue(issues, ['root'], 'invalid-root', 'Document root must be an array.');
		return { ok: false, issues };
	}

	const ids = new Set<string>();
	root.forEach((node, index) =>
		validateNode(node, ['root', index], config, ids, issues, null, 'root', root.length)
	);
	const hasErrors = issues.some((entry) => entry.severity === 'error');
	return hasErrors
		? { ok: false, issues }
		: { ok: true, document: input as unknown as BuilderDocument, issues };
}
