import { builtInComponents } from '../builtins/index.js';
import type {
	BuilderConfig,
	BuilderConfigExtension,
	BuilderConfigInput,
	BuilderConfigMergeOptions
} from '../types.js';

export class BuilderConfigError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'BuilderConfigError';
	}
}

function assertNoUnexpectedOverrides(
	kind: string,
	base: Readonly<Record<string, unknown>>,
	extension: Readonly<Record<string, unknown>>,
	allowed: readonly string[]
): void {
	const allowedSet = new Set(allowed);
	for (const key of Object.keys(extension)) {
		if (key in base && !allowedSet.has(key)) {
			throw new BuilderConfigError(
				`${kind} "${key}" is already registered. Allow it explicitly to override.`
			);
		}
	}
}

export function createBuilderConfig(input: BuilderConfigInput = {}): BuilderConfig {
	const baseComponents = input.builtins === false ? {} : builtInComponents;
	assertNoUnexpectedOverrides('Component', baseComponents, input.components ?? {}, []);

	return {
		components: Object.freeze({ ...baseComponents, ...input.components }),
		categories: input.categories ? Object.freeze({ ...input.categories }) : undefined,
		fields: input.fields ? Object.freeze({ ...input.fields }) : undefined,
		queries: input.queries ? Object.freeze({ ...input.queries }) : undefined
	};
}

export function mergeBuilderConfig(
	base: BuilderConfig,
	extension: BuilderConfigExtension,
	options: BuilderConfigMergeOptions = {}
): BuilderConfig {
	assertNoUnexpectedOverrides(
		'Component',
		base.components,
		extension.components ?? {},
		options.allowOverrides ?? []
	);
	assertNoUnexpectedOverrides(
		'Field',
		base.fields ?? {},
		extension.fields ?? {},
		options.allowFieldOverrides ?? []
	);

	return {
		components: Object.freeze({ ...base.components, ...extension.components }),
		categories:
			base.categories || extension.categories
				? Object.freeze({ ...base.categories, ...extension.categories })
				: undefined,
		fields:
			base.fields || extension.fields
				? Object.freeze({ ...base.fields, ...extension.fields })
				: undefined,
		queries:
			base.queries || extension.queries
				? Object.freeze({ ...base.queries, ...extension.queries })
				: undefined
	};
}
