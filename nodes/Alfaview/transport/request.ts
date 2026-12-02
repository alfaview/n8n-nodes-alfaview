// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The requests of the node to the alfaview API. Each request goes through n8n's
// httpRequestWithAuthentication, which runs the token exchange of the credential and retries once
// after a 401.
import {
	NodeOperationError,
	type IExecuteFunctions,
	type IHttpRequestOptions,
	type ILoadOptionsFunctions,
	type IN8nHttpFullResponse,
	type INode,
	type IPollFunctions,
} from 'n8n-workflow';
import { personalDataModeOf } from '../personalData';
import { apiUrl, CREDENTIAL_NAME, REQUEST_TIMEOUT_MS } from './config';
import {
	apiErrorFrom,
	inputErrorWithoutPersonalData,
	requestErrorWithoutPersonalData,
	responseError,
	statusOf,
} from './errors';

/** The n8n contexts that send alfaview requests: the action node, its dropdowns, the trigger. */
export type AlfaviewContext = IExecuteFunctions | ILoadOptionsFunctions | IPollFunctions;

export type ApiRequest = {
	method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
	/** Starts with /v2/. Insert IDs with encodeURIComponent (the domain path helpers do). */
	path: string;
	/** Query parameters. Undefined values are dropped. */
	qs?: Record<string, string | number | undefined>;
	/** Sent as JSON text. Build it from an explicit field list, never by spreading input. */
	body?: unknown;
	/** A 404 returns { status: 404, data: undefined }. */
	allowNotFound?: boolean;
	/** These error statuses return { status, data: undefined }. */
	allowStatuses?: number[];
	/**
	 * Set when the request sends a personal value, such as an email address, which alfaview can
	 * repeat in the texts of a 422. With Personal data set to Leave out, a 422 that is not in
	 * `allowStatuses` then gives the node's own text with the field locations instead. A request
	 * that gets no answer gives n8n's error without the request that n8n keeps with it, whose query
	 * and body hold the value.
	 */
	personalInput?: boolean;
};

export type ApiResponse<T> = { status: number; data: T | undefined };

function queryParams(qs: ApiRequest['qs']): Record<string, string> | undefined {
	if (qs === undefined) return undefined;
	const result: Record<string, string> = {};
	for (const [key, value] of Object.entries(qs)) {
		if (value !== undefined) result[key] = String(value);
	}
	return Object.keys(result).length > 0 ? result : undefined;
}

/** Returns the URL of a request. A path outside /v2/ stops it before it is sent. */
function requestUrl(node: INode, path: string): string {
	try {
		return apiUrl(path);
	} catch (error) {
		throw new NodeOperationError(node, (error as Error).message);
	}
}

/**
 * Returns the body of a successful answer. Objects and arrays stay as they are, because axios
 * parses JSON whatever the content type says. An empty body gives `undefined`, and other text
 * must be JSON.
 */
function parseBody(node: INode, status: number, body: unknown): unknown {
	if (body === undefined || body === null) return undefined;
	if (typeof body !== 'string') return body;
	if (body.trim() === '') return undefined;
	try {
		return JSON.parse(body);
	} catch {
		throw responseError(
			node,
			`alfaview sent a response that is not JSON (HTTP ${status}).`,
			status,
		);
	}
}

/**
 * Sends one request to the alfaview API and returns the status and the parsed body. A request
 * with `personalInput` on a credential with Personal data set to Leave out handles its errors
 * here: a 422 gives the node's own text without alfaview's texts, and a request that gets no
 * answer (a network error, a timeout) gives n8n's message without the request. A value of
 * Personal data that the credential does not offer stops such a request before it is sent.
 */
export async function apiRequest<T>(
	ctx: AlfaviewContext,
	request: ApiRequest,
): Promise<ApiResponse<T>> {
	const node = ctx.getNode();
	const credentials = await ctx.getCredentials(CREDENTIAL_NAME);
	const url = requestUrl(node, request.path);
	const hidesInputErrors =
		request.personalInput === true && personalDataModeOf(node, credentials.personalData) === 'omit';

	const handledStatuses = new Set(request.allowStatuses ?? []);
	if (request.allowNotFound) handledStatuses.add(404);

	const qs = queryParams(request.qs);
	const options: IHttpRequestOptions = {
		method: request.method,
		url,
		json: true,
		returnFullResponse: true,
		timeout: REQUEST_TIMEOUT_MS,
		disableFollowRedirect: true,
		...(qs !== undefined ? { qs } : {}),
		...(request.body !== undefined
			? {
					body: JSON.stringify(request.body),
					headers: { 'Content-Type': 'application/json' },
				}
			: {}),
	};

	let response: IN8nHttpFullResponse;
	try {
		response = (await ctx.helpers.httpRequestWithAuthentication.call(
			ctx,
			CREDENTIAL_NAME,
			options,
		)) as IN8nHttpFullResponse;
	} catch (error) {
		const status = statusOf(error);
		if (status !== undefined && handledStatuses.has(status)) {
			return { status, data: undefined };
		}
		if (hidesInputErrors && status === 422) throw inputErrorWithoutPersonalData(node, error);
		if (hidesInputErrors && status === undefined) {
			throw requestErrorWithoutPersonalData(node, apiErrorFrom(node, error, request.path));
		}
		throw apiErrorFrom(node, error, request.path);
	}

	const status = response.statusCode;
	return { status, data: parseBody(node, status, response.body) as T | undefined };
}
