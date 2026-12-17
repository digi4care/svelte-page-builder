import type { BuilderConfig, BuilderDocument, BuilderNode } from '../types.js';

export interface ComponentWarning {
	id: string;
	type: string;
	message: string;
}

export function scanComponents(
	document: BuilderDocument,
	config: BuilderConfig
): ComponentWarning[] {
	const warnings: ComponentWarning[] = [];
	const visit = (node: BuilderNode): void => {
		if (!config.components[node.type])
			warnings.push({
				id: node.id,
				type: node.type,
				message: `Component "${node.type}" is not registered.`
			});
		for (const children of Object.values(node.slots ?? {})) children.forEach(visit);
	};
	document.root.forEach(visit);
	return warnings;
}
