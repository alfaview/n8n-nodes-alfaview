// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The errors of the node: the n8n error classes, the messages of alfaview error answers, and the
// reading of the errors of `httpRequestWithAuthentication`. The status texts come from the table
// STATUS_TEXTS, because the n8n lint rules forbid node:http.
import { NodeApiError, NodeOperationError, type INode, type JsonObject } from 'n8n-workflow';
import {
	describeApiError as describeAnswer,
	fieldLocations,
	parseProblem,
	STATUS_TEXTS,
} from '../shared/apiErrors';
import { inputErrorWithoutPersonalData as inputErrorText } from '../shared/personalData';

/** Thrown when the input readers and checks cannot use an input. */
export class InvalidInputError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'InvalidInputError';
	}
}

export const INVALID_CREDENTIALS_MESSAGE =
	'alfaview rejected the Company ID, Client ID or API Key. Check the three values.';

export const INACTIVE_ACCOUNT_MESSAGE =
	'The alfaview account that owns this API key is not active.';

/**
 * Builds the user-facing message and a short code for an alfaview error answer to the request
 * `path`. A problem without a detail and a title shows the text of STATUS_TEXTS, else
 * `HTTP {status}`.
 */
export function describeApiError(
	status: number,
	content: unknown,
	path: string | undefined,
): { message: string; code: string } {
	return describeAnswer(status, content, path, STATUS_TEXTS);
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Returns the HTTP status of an error of `httpRequestWithAuthentication`: its `httpCode` when that
 * is a whole number from 100 to 599. Network errors and errors of the credential have none.
 */
export function statusOf(error: unknown): number | undefined {
	if (!isObject(error)) return undefined;
	const code = error.httpCode;
	if (typeof code !== 'string' && typeof code !== 'number') return undefined;
	const status = Number(code);
	return Number.isInteger(status) && status >= 100 && status <= 599 ? status : undefined;
}

/**
 * Returns the response body of an error of `httpRequestWithAuthentication`. n8n keeps an object
 * body in `context.data`. A text body (not JSON) stays on the axios error in
 * `cause.response.data`.
 */
function errorBody(error: Record<string, unknown>): unknown {
	const context = error.context;
	if (isObject(context) && isObject(context.data)) return context.data;
	const cause = error.cause;
	if (isObject(cause) && isObject(cause.response)) return cause.response.data;
	return undefined;
}

/** Returns the body as an object for NodeApiError: an object as is, JSON text parsed, else `{}`. */
function bodyObject(body: unknown): JsonObject {
	if (isObject(body)) return body as JsonObject;
	if (typeof body === 'string') {
		try {
			const parsed: unknown = JSON.parse(body);
			if (isObject(parsed)) return parsed as JsonObject;
		} catch {
			return {};
		}
	}
	return {};
}

/**
 * Returns the NodeApiError for an error of `httpRequestWithAuthentication`. With a status, a new
 * error is built from the response body, so the message of `describeApiError` applies and n8n
 * shows the problem `detail` as the description. Without a status (a network error, a timeout, a
 * refused login), the error stays as n8n built it: `new NodeApiError` returns an existing one
 * unchanged.
 */
export function apiErrorFrom(node: INode, error: unknown, path: string): NodeApiError {
	const status = statusOf(error);
	if (status === undefined) {
		return new NodeApiError(node, error as JsonObject);
	}
	const body = errorBody(error as Record<string, unknown>);
	const { message } = describeApiError(status, body, path);
	return new NodeApiError(node, bodyObject(body), { message, httpCode: String(status) });
}

/**
 * Returns a NodeApiError with the node's own `message` and, when given, the status, such as for
 * an alfaview answer that the package cannot use.
 */
export function responseError(node: INode, message: string, status?: number): NodeApiError {
	return new NodeApiError(node, { message } as JsonObject, {
		message,
		...(status !== undefined ? { httpCode: String(status) } : {}),
	});
}

/**
 * Returns the error of a 422 answer to a request with a personal input, for a credential with
 * Personal data set to Leave out: the field locations of the problem, without alfaview's `detail`
 * and messages, which can repeat an email address of the input. `error` is an error of
 * `httpRequestWithAuthentication` with the status 422 (statusOf). The error keeps nothing else of
 * the answer, so its description and its data hold no text of alfaview either.
 */
export function inputErrorWithoutPersonalData(node: INode, error: unknown): NodeApiError {
	const body = errorBody(error as Record<string, unknown>);
	return responseError(node, inputErrorText(fieldLocations(parseProblem(body))), 422);
}

/**
 * Returns the error of a request with a personal input that got no answer (a network error, a
 * timeout), for a credential with Personal data set to Leave out. n8n's message of such an error
 * holds no value of the request, but n8n keeps the error of its HTTP client as the cause, and that
 * error holds the request with its query and its body. This error has the message, the
 * description and the code of `error`, and no cause.
 */
export function requestErrorWithoutPersonalData(node: INode, error: NodeApiError): NodeApiError {
	const result = new NodeApiError(node, {} as JsonObject, {
		message: error.message,
		...(error.httpCode !== null ? { httpCode: error.httpCode } : {}),
	});
	result.description = error.description;
	result.messages = [...error.messages];
	return result;
}

/**
 * Runs `read`, the reads that follow a successful create. The resource exists at this point, so a
 * failed read must not look like a failed create: a retry of the execution would create the
 * resource a second time. Every error becomes `message`, which names the new resource and warns
 * against a retry.
 */
export async function readBackCreated<T>(
	node: INode,
	message: string,
	read: () => Promise<T>,
): Promise<T> {
	try {
		return await read();
	} catch {
		throw responseError(node, message);
	}
}

/**
 * Returns the error to throw for input item `itemIndex`, or for a poll when `itemIndex` is
 * undefined.
 */
export function nodeError(
	node: INode,
	error: unknown,
	itemIndex?: number,
): NodeApiError | NodeOperationError {
	if (error instanceof NodeApiError || error instanceof NodeOperationError) {
		if (itemIndex !== undefined && error.context.itemIndex === undefined) {
			error.context.itemIndex = itemIndex;
		}
		return error;
	}
	const options = itemIndex === undefined ? {} : { itemIndex };
	if (error instanceof InvalidInputError) {
		return new NodeOperationError(node, error.message, options);
	}
	return new NodeOperationError(node, error as Error, options);
}
