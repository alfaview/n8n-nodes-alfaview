// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Fakes of the n8n contexts that the nodes run in: the action node (IExecuteFunctions), its
// dropdowns (ILoadOptionsFunctions) and the trigger (IPollFunctions). Requests go to the fake of
// requests.ts. Static data uses n8n's own ObservableObject, so a test sees what n8n would save.
import {
	ObservableObject,
	type IDataObject,
	type IExecuteFunctions,
	type IGetNodeParameterOptions,
	type ILoadOptionsFunctions,
	type INode,
	type IObservableObject,
	type IPollFunctions,
} from 'n8n-workflow';
import { mockRequests, TEST_NODE, type ExpectedRequest, type RequestFake } from './requests';

export const DEFAULT_CREDENTIALS = {
	companyId: 'company-1',
	clientId: 'n8n',
	apiKey: 'secret',
	accessToken: 'token-1',
};

export const TRIGGER_NODE_NAME = 'alfaview Trigger';

export type TestLogger = {
	debug: jest.Mock;
	info: jest.Mock;
	warn: jest.Mock;
	error: jest.Mock;
};

type Parameters = Record<string, unknown>;

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isResourceLocator(value: unknown): value is { __rl: true; value: unknown } {
	return isObject(value) && value.__rl === true;
}

/**
 * Returns the value of a parameter as `getNodeParameter` returns it: a dotted name reads into
 * objects, `extractValue` unwraps a resource locator, and a missing parameter gives the fallback,
 * or throws as n8n does when no fallback is given.
 */
function readParameter(
	parameters: Parameters,
	name: string,
	fallback: { given: boolean; value: unknown },
	options?: IGetNodeParameterOptions,
): unknown {
	const value = name
		.split('.')
		.reduce<unknown>((current, key) => (isObject(current) ? current[key] : undefined), parameters);
	if (value === undefined) {
		if (fallback.given) return fallback.value;
		throw new Error(`Could not get parameter ${name}`);
	}
	if (options?.extractValue && isResourceLocator(value)) return value.value;
	return value;
}

function testLogger(): TestLogger {
	return { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() };
}

function credentialsOf(overrides: Parameters | undefined): () => Promise<Parameters> {
	return async () => ({ ...DEFAULT_CREDENTIALS, ...overrides });
}

export type ExecuteContextOptions = {
	/** The json of each input item. Default: one empty item. */
	items?: IDataObject[];
	/** The parameters of every item, or one entry per item. */
	parameters?: Parameters | Parameters[];
	requests?: ExpectedRequest[];
	continueOnFail?: boolean;
	timezone?: string;
	credentials?: Parameters;
};

export type ExecuteContext = IExecuteFunctions & {
	logger: TestLogger;
	helpers: { httpRequestWithAuthentication: RequestFake };
};

/** Returns an action node context. */
export function executeContext(options: ExecuteContextOptions = {}): ExecuteContext {
	const items = (options.items ?? [{}]).map((json) => ({ json }));
	const parametersOf = (itemIndex: number): Parameters => {
		const parameters = options.parameters ?? {};
		return Array.isArray(parameters) ? (parameters[itemIndex] ?? {}) : parameters;
	};
	const context = {
		getInputData: () => items,
		getNodeParameter: (
			name: string,
			itemIndex: number,
			...rest: [fallback?: unknown, options?: IGetNodeParameterOptions]
		) =>
			readParameter(
				parametersOf(itemIndex),
				name,
				{ given: rest.length > 0, value: rest[0] },
				rest[1],
			),
		getNode: () => TEST_NODE,
		getCredentials: jest.fn(credentialsOf(options.credentials)),
		getTimezone: () => options.timezone ?? 'Europe/Berlin',
		continueOnFail: () => options.continueOnFail === true,
		logger: testLogger(),
		helpers: {
			httpRequestWithAuthentication: mockRequests(options.requests),
			returnJsonArray: (json: IDataObject[]) => json.map((entry) => ({ json: entry })),
		},
	};
	return context as unknown as ExecuteContext;
}

export type LoadOptionsContextOptions = {
	/** The parameters that the form holds while the dropdown loads. */
	currentParameters?: Parameters;
	requests?: ExpectedRequest[];
	timezone?: string;
	credentials?: Parameters;
};

export type LoadOptionsContext = ILoadOptionsFunctions & {
	logger: TestLogger;
	helpers: { httpRequestWithAuthentication: RequestFake };
};

/** Returns a context of a `loadOptions` or `listSearch` method. */
export function loadOptionsContext(options: LoadOptionsContextOptions = {}): LoadOptionsContext {
	const parameters = options.currentParameters ?? {};
	const context = {
		getCurrentNodeParameter: (name: string, parameterOptions?: IGetNodeParameterOptions) =>
			readParameter(parameters, name, { given: true, value: undefined }, parameterOptions),
		getCurrentNodeParameters: () => parameters,
		getNodeParameter: (
			name: string,
			...rest: [fallback?: unknown, options?: IGetNodeParameterOptions]
		) => readParameter(parameters, name, { given: rest.length > 0, value: rest[0] }, rest[1]),
		getNode: () => TEST_NODE,
		getCredentials: jest.fn(credentialsOf(options.credentials)),
		getTimezone: () => options.timezone ?? 'Europe/Berlin',
		logger: testLogger(),
		helpers: { httpRequestWithAuthentication: mockRequests(options.requests) },
	};
	return context as unknown as LoadOptionsContext;
}

/**
 * Returns the root of a workflow's static data as n8n builds it. `stored` is the JSON of an
 * earlier root, so a test can simulate a reload from the database.
 */
export function staticDataRoot(stored?: IDataObject): IObservableObject {
	return ObservableObject.create(stored ?? {}, undefined, {
		ignoreEmptyOnFirstChild: true,
	}) as unknown as IObservableObject;
}

/** Returns the root after a save and a load: a JSON round trip, as n8n's database does. */
export function reloadStaticData(root: IObservableObject): IObservableObject {
	return staticDataRoot(JSON.parse(JSON.stringify(root)) as IDataObject);
}

export type PollContextOptions = {
	parameters?: Parameters;
	requests?: ExpectedRequest[];
	mode?: 'manual' | 'trigger';
	/** The static data root of staticDataRoot. Several contexts can share one. */
	staticData?: IObservableObject;
	credentialId?: string;
	credentials?: Parameters;
	activationMode?: 'init' | 'activate' | 'update' | 'leadershipChange' | 'manual';
	timezone?: string;
};

export type PollContext = IPollFunctions & {
	logger: TestLogger;
	helpers: { httpRequestWithAuthentication: RequestFake };
};

/**
 * Returns a trigger context. `getWorkflowStaticData('node')` works as `Workflow.getStaticData`.
 */
export function pollContext(options: PollContextOptions = {}): PollContext {
	const parameters = options.parameters ?? {};
	const root = options.staticData ?? staticDataRoot();
	const node: INode = {
		...TEST_NODE,
		name: TRIGGER_NODE_NAME,
		type: '@alfaview-integrations/n8n-nodes-alfaview.alfaviewTrigger',
		credentials: {
			alfaviewApi: { id: options.credentialId ?? 'credential-1', name: 'alfaview account' },
		},
	};
	const context = {
		getNodeParameter: (
			name: string,
			...rest: [fallback?: unknown, options?: IGetNodeParameterOptions]
		) => readParameter(parameters, name, { given: rest.length > 0, value: rest[0] }, rest[1]),
		getNode: () => node,
		getMode: () => options.mode ?? 'trigger',
		getActivationMode: () => options.activationMode ?? 'activate',
		getCredentials: jest.fn(credentialsOf(options.credentials)),
		getTimezone: () => options.timezone ?? 'Europe/Berlin',
		getWorkflowStaticData: (type: string) => {
			if (type !== 'node') throw new Error(`Unexpected static data type ${type}`);
			const key = `node:${TRIGGER_NODE_NAME}`;
			if (root[key] === undefined) {
				root[key] = ObservableObject.create({}, root);
			}
			return root[key] as IDataObject;
		},
		logger: testLogger(),
		helpers: {
			httpRequestWithAuthentication: mockRequests(options.requests),
			returnJsonArray: (json: IDataObject[]) => json.map((entry) => ({ json: entry })),
		},
	};
	return context as unknown as PollContext;
}
