import type { BuilderConfig } from '../types.js';

export interface SlotTarget {
	parentType: string | null;
	slot: string;
	count: number;
}

export type SlotRuleError = {
	code:
		| 'component-not-found'
		| 'parent-not-found'
		| 'slot-not-found'
		| 'type-not-accepted'
		| 'slot-full';
	message: string;
};

export type SlotRuleResult = { ok: true } | { ok: false; error: SlotRuleError };

function failure(error: SlotRuleError): SlotRuleResult {
	return { ok: false, error };
}

export function canInsertIntoSlot(
	config: BuilderConfig,
	componentType: string,
	target: SlotTarget
): SlotRuleResult {
	if (!config.components[componentType]) {
		return failure({
			code: 'component-not-found',
			message: `Component "${componentType}" is not registered.`
		});
	}
	if (target.parentType === null) return { ok: true };

	const parent = config.components[target.parentType];
	if (!parent) {
		return failure({
			code: 'parent-not-found',
			message: `Parent component "${target.parentType}" is not registered.`
		});
	}
	const slot = parent.slots?.[target.slot];
	if (!slot) {
		return failure({
			code: 'slot-not-found',
			message: `Slot "${target.slot}" is not declared by "${target.parentType}".`
		});
	}
	if (slot.accepts && !slot.accepts.includes(componentType)) {
		return failure({
			code: 'type-not-accepted',
			message: `Component "${componentType}" is not accepted by slot "${target.slot}".`
		});
	}
	if (slot.max !== undefined && target.count >= slot.max) {
		return failure({
			code: 'slot-full',
			message: `Slot "${target.slot}" accepts at most ${slot.max} component(s).`
		});
	}
	return { ok: true };
}
