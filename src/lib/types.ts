import type { Component } from 'svelte';

export type BuilderProps = Record<string, unknown>;

export interface BuilderNode {
	id: string;
	type: string;
	props: BuilderProps;
	slots?: Record<string, BuilderNode[]>;
}

export interface BuilderDocument {
	version: 1;
	root: BuilderNode[];
}

export type BuilderMode = 'render' | 'edit';

export interface BuilderRenderContext {
	Slot: Component<{ name: string; class?: string }>;
	isEditing: boolean;
	nodeId: string;
	/** Resolved data for the query key bound to this node's `query` field, if any. */
	data?: unknown;
}

export interface SlotDefinition {
	label?: string;
	accepts?: string[];
	max?: number;
	min?: number;
}

export interface FieldOption<T = unknown> {
	label: string;
	value: T;
}

export interface BaseField {
	label?: string;
	description?: string;
	visible?: boolean;
	readOnly?: boolean;
}

export interface TextField extends BaseField {
	type: 'text';
	placeholder?: string;
}

export interface TextareaField extends BaseField {
	type: 'textarea';
	placeholder?: string;
	rows?: number;
}

export interface NumberField extends BaseField {
	type: 'number';
	placeholder?: string;
	min?: number;
	max?: number;
	step?: number;
}

export interface SelectField extends BaseField {
	type: 'select';
	options: readonly FieldOption[];
}

export interface RadioField extends BaseField {
	type: 'radio';
	options: readonly FieldOption[];
}

export interface BooleanField extends BaseField {
	type: 'boolean';
}

export interface ColorField extends BaseField {
	type: 'color';
}

export interface ImageField extends BaseField {
	type: 'image';
	accept?: string;
}

export interface QueryField extends BaseField {
	type: 'query';
}

export interface UploadResult {
	url: string;
	alt?: string;
}

export type UploadProvider = (file: File) => Promise<UploadResult>;

export interface CustomField extends BaseField {
	type: `custom:${string}`;
}

export type BuiltInField =
	| TextField
	| TextareaField
	| NumberField
	| SelectField
	| RadioField
	| BooleanField
	| ColorField
	| ImageField
	| QueryField;

export type Field = BuiltInField | CustomField;

export type FieldSchema<Props extends BuilderProps = BuilderProps> = Partial<{
	[Key in keyof Props]: Field;
}>;

export interface CustomFieldProps<Value = unknown> {
	id: string;
	name: string;
	field: CustomField;
	value: Value;
	readOnly: boolean;
	onchange: (value: Value) => void;
}

export interface CustomFieldDefinition {
	/** Dynamic registry boundary; value typing is provided by CustomFieldProps. */
	component: Component<never>;
}

export interface QueryDefinition<Data = unknown> {
	label?: string;
	description?: string;
	/** Async loader for the premade data source. Runs on server (SSR/SSG) or client. */
	load: () => Promise<Data>;
}

export type QueryData = Record<string, unknown>;

export interface ComponentDefinition<Props extends BuilderProps = BuilderProps> {
	/** Dynamic registry boundary; field/default props retain consumer-facing typing. */
	component: Component<never>;
	label: string;
	category?: string;
	description?: string;
	defaultProps: Props;
	fields?: FieldSchema<Props>;
	slots?: Record<string, SlotDefinition>;
	canDelete?: boolean;
	canDuplicate?: boolean;
	canMove?: boolean;
}

export interface CategoryDefinition {
	label?: string;
	order?: number;
	visible?: boolean;
}

export interface BuilderConfig {
	components: Readonly<Record<string, ComponentDefinition>>;
	categories?: Readonly<Record<string, CategoryDefinition>>;
	fields?: Readonly<Record<string, CustomFieldDefinition>>;
	queries?: Readonly<Record<string, QueryDefinition>>;
}

export interface BuilderConfigInput {
	builtins?: boolean;
	components?: Record<string, ComponentDefinition>;
	categories?: Record<string, CategoryDefinition>;
	fields?: Record<string, CustomFieldDefinition>;
	queries?: Record<string, QueryDefinition>;
}

export interface BuilderConfigExtension {
	components?: Record<string, ComponentDefinition>;
	categories?: Record<string, CategoryDefinition>;
	fields?: Record<string, CustomFieldDefinition>;
	queries?: Record<string, QueryDefinition>;
}

export interface BuilderConfigMergeOptions {
	allowOverrides?: readonly string[];
	allowFieldOverrides?: readonly string[];
}

export interface ValidationIssue {
	path: Array<string | number>;
	code: string;
	message: string;
	severity: 'error' | 'warning';
}
