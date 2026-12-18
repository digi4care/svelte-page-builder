export const ROOT_DROP_ID = 'root';
const VERSIONED_DROP_ID_PREFIX = 'slot2:';

export interface DropTarget {
	parentId: string | null;
	slot: string;
}

export function encodeDropId(parentId: string | null, slot: string): string {
	if (parentId === null && slot === 'root') return ROOT_DROP_ID;
	if (parentId !== null && parentId.includes(':')) {
		return `${VERSIONED_DROP_ID_PREFIX}${encodeURIComponent(parentId)}:${encodeURIComponent(slot)}`;
	}
	return `slot:${parentId}:${slot}`;
}

export function decodeDropId(id: string): DropTarget | null {
	if (id === ROOT_DROP_ID) return { parentId: null, slot: 'root' };
	if (id.startsWith(VERSIONED_DROP_ID_PREFIX)) {
		const rest = id.slice(VERSIONED_DROP_ID_PREFIX.length);
		const separator = rest.indexOf(':');
		if (separator <= 0 || separator === rest.length - 1) return null;
		try {
			const parentId = decodeURIComponent(rest.slice(0, separator));
			const slot = decodeURIComponent(rest.slice(separator + 1));
			if (!parentId || !slot) return null;
			return { parentId, slot };
		} catch {
			return null;
		}
	}
	const match = /^slot:([^:]+):(.+)$/.exec(id);
	if (!match) return null;
	return { parentId: match[1], slot: match[2] };
}
