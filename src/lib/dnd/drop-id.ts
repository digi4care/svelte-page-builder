export const ROOT_DROP_ID = 'root';
const VERSIONED_DROP_ID_PREFIX = 'slot2:';
const CODE_UNIT_DROP_ID_PREFIX = 'slot3:';

export interface DropTarget {
	parentId: string | null;
	slot: string;
}

function hasLoneSurrogate(value: string): boolean {
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (code >= 0xd800 && code <= 0xdbff) {
			if (i + 1 >= value.length) return true;
			const next = value.charCodeAt(i + 1);
			if (next < 0xdc00 || next > 0xdfff) return true;
			i++;
		} else if (code >= 0xdc00 && code <= 0xdfff) {
			return true;
		}
	}
	return false;
}

function encodeCodeUnits(value: string): string {
	let encoded = '';
	for (let i = 0; i < value.length; i++) {
		encoded += `%${value.charCodeAt(i).toString(16).padStart(4, '0')}`;
	}
	return encoded;
}

function decodeCodeUnits(value: string): string | null {
	if (value.length % 5 !== 0) return null;
	let decoded = '';
	for (let i = 0; i < value.length; i += 5) {
		if (value[i] !== '%') return null;
		const hex = value.slice(i + 1, i + 5);
		if (!/^[0-9a-fA-F]{4}$/.test(hex)) return null;
		decoded += String.fromCharCode(parseInt(hex, 16));
	}
	return decoded;
}

export function encodeDropId(parentId: string | null, slot: string): string {
	if (parentId === null && slot === 'root') return ROOT_DROP_ID;
	if (parentId !== null && parentId.includes(':')) {
		if (hasLoneSurrogate(parentId) || hasLoneSurrogate(slot)) {
			return `${CODE_UNIT_DROP_ID_PREFIX}${encodeCodeUnits(parentId)}:${encodeCodeUnits(slot)}`;
		}
		return `${VERSIONED_DROP_ID_PREFIX}${encodeURIComponent(parentId)}:${encodeURIComponent(slot)}`;
	}
	return `slot:${parentId}:${slot}`;
}

export function decodeDropId(id: string): DropTarget | null {
	if (id === ROOT_DROP_ID) return { parentId: null, slot: 'root' };
	if (id.startsWith(CODE_UNIT_DROP_ID_PREFIX)) {
		const rest = id.slice(CODE_UNIT_DROP_ID_PREFIX.length);
		const separator = rest.indexOf(':');
		if (separator <= 0) return null;
		const parentId = decodeCodeUnits(rest.slice(0, separator));
		const slot = decodeCodeUnits(rest.slice(separator + 1));
		if (parentId === null || slot === null || !parentId) return null;
		return { parentId, slot };
	}
	if (id.startsWith(VERSIONED_DROP_ID_PREFIX)) {
		const rest = id.slice(VERSIONED_DROP_ID_PREFIX.length);
		const separator = rest.indexOf(':');
		if (separator <= 0) return null;
		try {
			const parentId = decodeURIComponent(rest.slice(0, separator));
			const slot = decodeURIComponent(rest.slice(separator + 1));
			if (!parentId) return null;
			return { parentId, slot };
		} catch {
			return null;
		}
	}
	const match = /^slot:([^:]+):([\s\S]*)$/.exec(id);
	if (!match) return null;
	return { parentId: match[1], slot: match[2] };
}
