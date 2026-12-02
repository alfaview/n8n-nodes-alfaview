// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The page requests of the node for paginated lists, with the n8n transport and the n8n errors.
// readPageBody checks each page answer, and readAllPages runs the page loop with its stop rules.
import { NodeOperationError } from 'n8n-workflow';
import { readAllPages, readPageBody, type Page } from '../shared/pagination';
import { responseError } from './errors';
import { apiRequest, type AlfaviewContext } from './request';

export type PageOptions = {
	qs?: Record<string, string | undefined>;
	/** Entries a page, at least 1, because alfaview reads 0 as unlimited. */
	pageSize: number;
	pageToken?: string;
	/** These error statuses return an empty page with that status instead of throwing. */
	allowStatuses?: number[];
};

export type AllPagesOptions = {
	qs?: Record<string, string | undefined>;
	pageSize: number;
	/** The most pages of items before TooManyResults, 50 by default. */
	maxPages?: number;
	/** The sentence after the TooManyResults text, for example what the user can do. */
	tooManyResultsHint?: string;
	/** Error statuses of the first page that return that status without items. */
	allowStatuses?: number[];
	/** The most pages to read, without an error. */
	pageLimit?: number;
	/** The most items to read, such as the Limit of a Get Many. */
	limit?: number;
};

export type PageList<T> = {
	/** The status of the first page: 200, or one of `allowStatuses`, then without items. */
	status: number;
	items: T[];
	/** `false` when `pageLimit` or `limit` left items unread. */
	complete: boolean;
};

/**
 * Reads one page of a paginated list (`{ data, nextPageToken? }`, readPageBody). `data: null`
 * counts as an empty page, and entries without a text `id` are left out. `nextPageToken` is
 * `null` when alfaview sent none. An answer of another form throws.
 */
export async function fetchPage<T extends { id: string }>(
	ctx: AlfaviewContext,
	path: string,
	options: PageOptions,
): Promise<Page<T>> {
	if (!Number.isInteger(options.pageSize) || options.pageSize < 1) {
		throw new TypeError(`pageSize must be a positive integer, got ${options.pageSize}`);
	}

	const { status, data } = await apiRequest<unknown>(ctx, {
		method: 'GET',
		path,
		qs: { ...options.qs, limit: options.pageSize, pageToken: options.pageToken },
		allowStatuses: options.allowStatuses ?? [],
	});
	if (status >= 400) return { status, items: [], nextPageToken: null };

	const page = readPageBody<T>(data);
	if (page === undefined) {
		throw responseError(ctx.getNode(), `alfaview sent an unexpected response for ${path}.`);
	}
	return { status, ...page };
}

/**
 * Reads every page of a paginated list with the stop rules of readAllPages. More than `maxPages`
 * pages of items throw TooManyResults with `tooManyResultsHint` appended.
 *
 * - `limit`: stops once `limit` items are read and returns the first `limit`.
 * - `pageLimit`: stops after that many pages. The stop rules come first, so `complete` is `false`
 *   only when page `pageLimit` has a `nextPageToken`.
 */
export async function fetchAllPages<T extends { id: string }>(
	ctx: AlfaviewContext,
	path: string,
	options: AllPagesOptions,
): Promise<PageList<T>> {
	const { status, items, complete } = await readAllPages<T>(
		(pageToken, pageNumber) =>
			fetchPage<T>(ctx, path, {
				qs: options.qs,
				pageSize: options.pageSize,
				pageToken,
				allowStatuses: pageNumber === 1 ? options.allowStatuses : [],
			}),
		{
			path,
			maxPages: options.maxPages,
			tooManyResultsHint: options.tooManyResultsHint,
			pageLimit: options.pageLimit,
			limit: options.limit,
			tooManyResults: (message) => new NodeOperationError(ctx.getNode(), message),
		},
	);
	return { status, items, complete };
}
