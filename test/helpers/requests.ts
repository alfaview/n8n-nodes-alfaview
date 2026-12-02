// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// A fake of `this.helpers.httpRequestWithAuthentication` that answers the expected requests in
// order and refuses every other request. No test reaches a network. It also checks every request
// against the alfaview API spec (spec.ts), and so does every fake that calls checkRequestContract.
import { NodeApiError, type IHttpRequestOptions, type INode, type JsonObject } from 'n8n-workflow';
import type { HeaderValue } from '../shared/contract';
import { checkContract } from './spec';

export const PRODUCTION_ORIGIN = 'https://apis.alfaview.com';

/** The node that the contexts of the tests return from `getNode()`. */
export const TEST_NODE: INode = {
	id: 'node-1',
	name: 'alfaview',
	type: '@alfaview-integrations/n8n-nodes-alfaview.alfaview',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
	credentials: { alfaviewApi: { id: 'credential-1', name: 'alfaview account' } },
};

export type RequestAnswer = { status: number; body?: unknown } | { networkError: string };

export type ExpectedRequest = {
	method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
	/** The path, starting with /v2/. The origin is always that of the alfaview API. */
	path: string;
	/** The query parameters exactly as sent (all values are text). */
	qs?: Record<string, string>;
	/** The body as the code builds it. The fake compares it with the JSON text that it receives. */
	body?: unknown;
	respond: RequestAnswer;
	/**
	 * A skip of the spec contract check for the request that this entry answers, with its reason in
	 * `skip`. Only for a request that is invalid on purpose.
	 */
	contract?: { skip: string };
};

/**
 * The error that axios rejects with. NodeApiError reads the status only from an error whose
 * constructor is named AxiosError, so the class keeps that name.
 */
export class AxiosError extends Error {
	readonly isAxiosError = true;

	constructor(
		message: string,
		readonly response?: { status: number; data: unknown; headers: Record<string, string> },
	) {
		super(message);
	}
}

/**
 * Returns what n8n throws for an answer outside 200 to 299: a NodeApiError around the axios error.
 */
export function httpError(status: number, body: unknown): NodeApiError {
	const axiosError = new AxiosError(`Request failed with status code ${status}`, {
		status,
		data: body,
		headers: {},
	});
	return new NodeApiError(TEST_NODE, axiosError as unknown as JsonObject);
}

/** Returns what n8n throws when no answer arrives. */
export function networkError(message: string): NodeApiError {
	return new NodeApiError(TEST_NODE, new AxiosError(message) as unknown as JsonObject);
}

type Fake = { expected: ExpectedRequest[]; problems: string[] };

const activeFakes: Fake[] = [];

function describeRequest(options: Partial<IHttpRequestOptions>): string {
	const qs = options.qs === undefined ? '' : ` ${JSON.stringify(options.qs)}`;
	return `${options.method ?? 'GET'} ${options.url ?? ''}${qs}`;
}

/** Returns the JSON text with the keys of every object sorted, so key order does not matter. */
function canonical(value: unknown): string {
	if (value === undefined) return 'undefined';
	return JSON.stringify(value, (_key, entry: unknown) =>
		typeof entry === 'object' && entry !== null && !Array.isArray(entry)
			? Object.fromEntries(
					Object.entries(entry as Record<string, unknown>).sort(([left], [right]) =>
						left < right ? -1 : left > right ? 1 : 0,
					),
				)
			: entry,
	);
}

function sameJson(left: unknown, right: unknown): boolean {
	return canonical(left) === canonical(right);
}

/**
 * Returns the body text parsed as JSON, the text itself when it is not JSON, or a marker object
 * for a body that is not text.
 */
function parsedBody(body: unknown): unknown {
	if (typeof body !== 'string') return { notText: body };
	try {
		return JSON.parse(body);
	} catch {
		return body;
	}
}

/** Returns the differences between a request and the entry that was expected next. */
function differences(
	expected: ExpectedRequest,
	credentialType: string,
	options: IHttpRequestOptions,
): string[] {
	const found: string[] = [];
	const check = (what: string, actual: unknown, wanted: unknown) => {
		if (!sameJson(actual, wanted)) {
			found.push(`${what} is ${JSON.stringify(actual)}, expected ${JSON.stringify(wanted)}`);
		}
	};
	check('the credential type', credentialType, 'alfaviewApi');
	check('the method', options.method, expected.method);
	check('the URL', options.url, `${PRODUCTION_ORIGIN}${expected.path}`);
	check('the query', options.qs, expected.qs);
	check('json', options.json, true);
	check('returnFullResponse', options.returnFullResponse, true);
	check('timeout', options.timeout, 60000);
	check('disableFollowRedirect', options.disableFollowRedirect, true);
	if (expected.body === undefined) {
		check('the body', options.body, undefined);
		check('the headers', options.headers, undefined);
	} else {
		check('the body', parsedBody(options.body), expected.body);
		check('the headers', options.headers, { 'Content-Type': 'application/json' });
	}
	return found;
}

/** The contract problems of the current test, one line each. */
const contractProblems: string[] = [];

/**
 * Returns the path with the query that n8n sends. n8n adds the query from `qs` after the fake, so
 * the query here is built from `qs` with encodeURIComponent.
 */
function sentPath(options: IHttpRequestOptions): string {
	const path = options.url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '');
	const query = Object.entries(options.qs ?? {}).map(
		([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`,
	);
	if (query.length === 0) return path;
	return `${path}${path.includes('?') ? '&' : '?'}${query.join('&')}`;
}

/** Returns the headers that the code sets. n8n adds more after the fake, such as Authorization. */
function sentHeaders(options: IHttpRequestOptions): Record<string, HeaderValue> {
	const headers: Record<string, HeaderValue> = {};
	for (const [name, value] of Object.entries(options.headers ?? {})) {
		headers[name] = value === undefined || value === null ? undefined : String(value);
	}
	return headers;
}

/** Returns the body text. n8n sends a body that is not text as JSON. */
function sentBody(body: IHttpRequestOptions['body']): string | undefined {
	if (body === undefined || body === null) return undefined;
	return typeof body === 'string' ? body : JSON.stringify(body);
}

/**
 * Checks the request of `options` against the spec and keeps its problems until the check after
 * the test, which fails the test for each one. `unseenHeaders` names the headers that n8n adds
 * after the fake: `authorization` for `httpRequestWithAuthentication`, `content-type` for a body
 * that `httpRequest` sends as JSON. A fake of its own, such as the login of the credential test,
 * calls it for each request.
 */
export function checkRequestContract(options: IHttpRequestOptions, unseenHeaders: string[]): void {
	const method = options.method ?? 'GET';
	const path = sentPath(options);
	const problems = checkContract({
		method,
		path,
		headers: sentHeaders(options),
		unseenHeaders,
		body: sentBody(options.body),
	});
	for (const { operation, rule, message } of problems) {
		contractProblems.push(
			`${method} ${path} does not fit the spec (${operation ?? 'no operation'}, ${rule}): ${message}`,
		);
	}
}

/** Returns the contract problems since the last call, and forgets them. */
export function takeContractProblems(): string[] {
	return contractProblems.splice(0);
}

export type RequestFake = jest.Mock<Promise<unknown>, [string, IHttpRequestOptions]>;

/**
 * Returns the fake of `httpRequestWithAuthentication`. It answers the entries of `expected` in
 * order: a status from 200 to 299 gives the full response, any other status and a network error
 * throw what n8n throws. A request without an expected entry, or one that differs from the next
 * entry, is refused and recorded: the check after each test fails the test, also when the code
 * under test caught the refusal. Entries that no request used fail the test too. Every request is
 * also checked against the spec, unless its entry skips the check, and the check after the test
 * fails the test for each problem. An entry that skips the check without a reason throws at once.
 */
export function mockRequests(expected: ExpectedRequest[] = []): RequestFake {
	for (const entry of expected) {
		if (entry.contract !== undefined && entry.contract.skip.trim() === '') {
			throw new Error(
				`The mock of ${entry.method} ${entry.path} skips the contract check without a reason in contract.skip.`,
			);
		}
	}
	const fake: Fake = { expected: [...expected], problems: [] };
	activeFakes.push(fake);
	return jest.fn(async (credentialType: string, options: IHttpRequestOptions) => {
		const next = fake.expected.shift();
		if (next?.contract === undefined) checkRequestContract(options, ['authorization']);
		if (next === undefined) {
			fake.problems.push(`request without a mock: ${describeRequest(options)}`);
			throw new Error(`Request without a mock: ${describeRequest(options)}`);
		}
		const found = differences(next, credentialType, options);
		if (found.length > 0) {
			const problem = `${describeRequest(options)} does not match ${next.method} ${next.path}: ${found.join('; ')}`;
			fake.problems.push(problem);
			throw new Error(problem);
		}
		const answer = next.respond;
		if ('networkError' in answer) throw networkError(answer.networkError);
		if (answer.status < 200 || answer.status > 299) throw httpError(answer.status, answer.body);
		return {
			body: 'body' in answer ? answer.body : '',
			headers: {},
			statusCode: answer.status,
			statusMessage: 'OK',
		};
	});
}

/**
 * Returns the problems of every fake since the last call (refused and unused requests), and
 * forgets the fakes.
 */
export function takeRequestProblems(): string[] {
	const problems = activeFakes.flatMap((fake) => [
		...fake.problems,
		...fake.expected.map((entry) => `unused mock: ${entry.method} ${entry.path}`),
	]);
	activeFakes.splice(0);
	return problems;
}

afterEach(() => {
	const problems = [...takeRequestProblems(), ...takeContractProblems()];
	if (problems.length > 0) {
		throw new Error(`Request problems:\n${problems.join('\n')}`);
	}
});
