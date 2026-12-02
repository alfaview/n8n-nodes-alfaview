// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The page requests of the node on the page loop of nodes/Alfaview/shared/pagination.ts, and the
// limit of a Get Many.

import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import roomsPage1 from '../fixtures/core/rooms-page-1.json';
import roomsPage2 from '../fixtures/core/rooms-page-2.json';
import {
	fetchAllPages,
	fetchPage,
	type AllPagesOptions,
	type PageOptions,
} from '../../nodes/Alfaview/transport/pagination';
import { executeContext } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import { linkPages, ROOM_ID } from '../helpers/links';
import type { ExpectedRequest } from '../helpers/requests';

type Item = { id: string };

const idsOf = (items: Item[]) => items.map((item) => item.id);

function readPage(path: string, options: PageOptions, requests: ExpectedRequest[]) {
	return fetchPage<Item>(executeContext({ requests }), path, options);
}

function readAll(path: string, options: AllPagesOptions, requests: ExpectedRequest[]) {
	return fetchAllPages<Item>(executeContext({ requests }), path, options);
}

/** A page body with the given IDs, and `nextPageToken` when one is given. */
function page(ids: string[], nextPageToken?: string) {
	return { data: ids.map((id) => ({ id })), ...(nextPageToken ? { nextPageToken } : {}) };
}

/** `count` pages of one item each, tokens t1, t2, ..., the last with a token too. */
function onePerPage(path: string, count: number, extra: Record<string, string> = {}) {
	return Array.from(
		{ length: count },
		(_, index): ExpectedRequest => ({
			method: 'GET',
			path,
			qs: index === 0 ? { ...extra, limit: '1' } : { ...extra, limit: '1', pageToken: `t${index}` },
			respond: { status: 200, body: page([`i${index}`], `t${index + 1}`) },
		}),
	);
}

describe('fetchPage', () => {
	it('sends limit and pageToken and returns the items and the next token', async () => {
		const result = await readPage(
			'/v2/rooms',
			{ qs: { roomTypes: 'room' }, pageSize: 50, pageToken: 'abc' },
			[
				{
					method: 'GET',
					path: '/v2/rooms',
					qs: { roomTypes: 'room', limit: '50', pageToken: 'abc' },
					respond: { status: 200, body: fixture(roomsPage1) },
				},
			],
		);
		expect(idsOf(result.items)).toEqual(idsOf(roomsPage1.data));
		expect(result.nextPageToken).toBe('c2Vjb25kLXBhZ2U');
		expect(result.status).toBe(200);
	});

	it('returns a null token when alfaview sends none, and omits pageToken on the first page', async () => {
		const result = await readPage('/v2/rooms', { pageSize: 50 }, [
			{
				method: 'GET',
				path: '/v2/rooms',
				qs: { limit: '50' },
				respond: { status: 200, body: fixture(roomsPage2) },
			},
		]);
		expect(result.items).toHaveLength(1);
		expect(result.nextPageToken).toBeNull();
	});

	it('treats data: null as an empty page and an empty token as none', async () => {
		expect(
			await readPage('/v2/rooms', { pageSize: 50 }, [
				{
					method: 'GET',
					path: '/v2/rooms',
					qs: { limit: '50' },
					respond: { status: 200, body: { data: null, nextPageToken: '' } },
				},
			]),
		).toEqual({ status: 200, items: [], nextPageToken: null });
	});

	it('leaves out entries without a text ID', async () => {
		const result = await readPage('/v2/rooms/r1/guest-links', { pageSize: 500 }, [
			{
				method: 'GET',
				path: '/v2/rooms/r1/guest-links',
				qs: { limit: '500' },
				respond: { status: 200, body: { data: [null, { id: 7 }, 'x', { id: 'ok' }] } },
			},
		]);
		expect(result.items).toEqual([{ id: 'ok' }]);
	});

	it('returns an allowed error status without items', async () => {
		expect(
			await readPage('/v2/guest-links', { pageSize: 500, allowStatuses: [403, 404] }, [
				{
					method: 'GET',
					path: '/v2/guest-links',
					qs: { limit: '500' },
					respond: { status: 404, body: problem404 },
				},
			]),
		).toEqual({ status: 404, items: [], nextPageToken: null });
	});

	it('throws the mapped error for other statuses', async () => {
		const promise = readPage('/v2/rooms/r1/guest-links', { pageSize: 500 }, [
			{
				method: 'GET',
				path: '/v2/rooms/r1/guest-links',
				qs: { limit: '500' },
				respond: { status: 403, body: problem403 },
			},
		]);
		await expect(promise).rejects.toMatchObject({ httpCode: '403' });
	});

	it.each([
		['a bare array', [1, 2]],
		['data that is not an array', { data: { id: 'r1' } }],
		['an empty body', ''],
	])('fails with a NodeApiError for %s', async (_case, body) => {
		const promise = readPage('/v2/rooms', { pageSize: 50 }, [
			{ method: 'GET', path: '/v2/rooms', qs: { limit: '50' }, respond: { status: 200, body } },
		]);
		await expect(promise).rejects.toBeInstanceOf(NodeApiError);
		await expect(promise).rejects.toMatchObject({
			message: 'alfaview sent an unexpected response for /v2/rooms.',
		});
	});

	it.each([0, -1, 1.5])('refuses page size %p before any request', async (pageSize) => {
		await expect(readPage('/v2/rooms', { pageSize }, [])).rejects.toThrow(
			'pageSize must be a positive integer',
		);
	});
});

describe('fetchAllPages', () => {
	it('follows nextPageToken, keeps the query on every page and joins the items', async () => {
		const list = await readAll('/v2/rooms', { qs: { roomTypes: 'room' }, pageSize: 2 }, [
			{
				method: 'GET',
				path: '/v2/rooms',
				qs: { roomTypes: 'room', limit: '2' },
				respond: { status: 200, body: fixture(roomsPage1) },
			},
			{
				method: 'GET',
				path: '/v2/rooms',
				qs: { roomTypes: 'room', limit: '2', pageToken: 'c2Vjb25kLXBhZ2U' },
				respond: { status: 200, body: fixture(roomsPage2) },
			},
		]);
		expect(idsOf(list.items)).toEqual([...idsOf(roomsPage1.data), ...idsOf(roomsPage2.data)]);
		expect(list).toMatchObject({ status: 200, complete: true });
	});

	it('stops at an empty page even when it carries a token', async () => {
		const path = `/v2/rooms/${ROOM_ID}/guest-links`;
		const list = await readAll(path, { pageSize: 500 }, [
			...linkPages(path, [[{ id: 'a' }]]).map((request) => ({
				...request,
				respond: { status: 200, body: page(['a'], 'page-2') },
			})),
			{
				method: 'GET',
				path,
				qs: { limit: '500', pageToken: 'page-2' },
				respond: { status: 200, body: { data: [], nextPageToken: 'page-3' } },
			},
		]);
		expect(list).toEqual({ status: 200, items: [{ id: 'a' }], complete: true });
	});

	it('reads the extra empty page that follows a full last page', async () => {
		const list = await readAll('/v2/guest-links', { pageSize: 2 }, [
			{
				method: 'GET',
				path: '/v2/guest-links',
				qs: { limit: '2' },
				respond: { status: 200, body: page(['g1', 'g2'], 't1') },
			},
			{
				method: 'GET',
				path: '/v2/guest-links',
				qs: { limit: '2', pageToken: 't1' },
				respond: { status: 200, body: { data: [] } },
			},
		]);
		expect(idsOf(list.items)).toEqual(['g1', 'g2']);
	});

	it('throws TooManyResults with the hint when there are more than maxPages pages', async () => {
		const promise = readAll(
			'/v2/rooms/r1/guest-links',
			{
				pageSize: 1,
				maxPages: 2,
				tooManyResultsHint: 'Delete old links with Guest Link > Delete Expired, or choose a room.',
			},
			onePerPage('/v2/rooms/r1/guest-links', 3),
		);
		await expect(promise).rejects.toBeInstanceOf(NodeOperationError);
		await expect(promise).rejects.toMatchObject({
			message:
				'alfaview returned more than 2 pages of guest links. Delete old links with Guest Link > Delete Expired, or choose a room.',
		});
	});

	it('throws TooManyResults without a hint sentence when none is given', async () => {
		await expect(
			readAll('/v2/group-links', { pageSize: 1, maxPages: 1 }, onePerPage('/v2/group-links', 2)),
		).rejects.toMatchObject({ message: 'alfaview returned more than 1 pages of group links.' });
	});

	it('accepts exactly maxPages full pages followed by an empty page', async () => {
		const list = await readAll('/v2/rooms', { pageSize: 1, maxPages: 2 }, [
			...onePerPage('/v2/rooms', 2),
			{
				method: 'GET',
				path: '/v2/rooms',
				qs: { limit: '1', pageToken: 't2' },
				respond: { status: 200, body: { data: [] } },
			},
		]);
		expect(idsOf(list.items)).toEqual(['i0', 'i1']);
		expect(list.complete).toBe(true);
	});

	it('defaults to 50 pages', async () => {
		await expect(
			readAll('/v2/rooms', { pageSize: 1 }, onePerPage('/v2/rooms', 51)),
		).rejects.toMatchObject({ message: 'alfaview returned more than 50 pages of rooms.' });
	});

	it('returns an allowed status of the first page without items', async () => {
		expect(
			await readAll('/v2/guest-links', { pageSize: 500, allowStatuses: [403, 404] }, [
				{
					method: 'GET',
					path: '/v2/guest-links',
					qs: { limit: '500' },
					respond: { status: 403, body: problem403 },
				},
			]),
		).toEqual({ status: 403, items: [], complete: true });
	});

	it('allows the statuses only on the first page', async () => {
		const promise = readAll('/v2/guest-links', { pageSize: 500, allowStatuses: [404] }, [
			{
				method: 'GET',
				path: '/v2/guest-links',
				qs: { limit: '500' },
				respond: { status: 200, body: page(['a'], 'page-2') },
			},
			{
				method: 'GET',
				path: '/v2/guest-links',
				qs: { limit: '500', pageToken: 'page-2' },
				respond: { status: 404, body: problem404 },
			},
		]);
		await expect(promise).rejects.toMatchObject({ httpCode: '404' });
	});

	describe('limit', () => {
		it('stops once the limit is read and sends no further request', async () => {
			const list = await readAll('/v2/rooms', { pageSize: 2, limit: 3 }, [
				{
					method: 'GET',
					path: '/v2/rooms',
					qs: { limit: '2' },
					respond: { status: 200, body: page(['a', 'b'], 't1') },
				},
				{
					method: 'GET',
					path: '/v2/rooms',
					qs: { limit: '2', pageToken: 't1' },
					respond: { status: 200, body: page(['c', 'd'], 't2') },
				},
			]);
			expect(list).toEqual({
				status: 200,
				items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
				complete: false,
			});
		});

		it('reports more pages after a limit that ends exactly on a page', async () => {
			const list = await readAll('/v2/rooms', { pageSize: 2, limit: 2 }, [
				{
					method: 'GET',
					path: '/v2/rooms',
					qs: { limit: '2' },
					respond: { status: 200, body: page(['a', 'b'], 't1') },
				},
			]);
			expect(list).toEqual({ status: 200, items: [{ id: 'a' }, { id: 'b' }], complete: false });
		});

		it('is complete when the last page ends exactly at the limit', async () => {
			const list = await readAll('/v2/rooms', { pageSize: 2, limit: 2 }, [
				{
					method: 'GET',
					path: '/v2/rooms',
					qs: { limit: '2' },
					respond: { status: 200, body: page(['a', 'b']) },
				},
			]);
			expect(list).toEqual({ status: 200, items: [{ id: 'a' }, { id: 'b' }], complete: true });
		});

		it('is complete when the list ends before the limit', async () => {
			const list = await readAll('/v2/rooms', { pageSize: 2, limit: 5 }, [
				{
					method: 'GET',
					path: '/v2/rooms',
					qs: { limit: '2' },
					respond: { status: 200, body: page(['a']) },
				},
			]);
			expect(list).toEqual({ status: 200, items: [{ id: 'a' }], complete: true });
		});
	});

	describe('pageLimit', () => {
		const path = `/v2/rooms/${ROOM_ID}/guest-links`;

		it('stops after the page limit and reports that more pages exist', async () => {
			const list = await readAll(path, { pageSize: 500, pageLimit: 2 }, [
				...linkPages(path, [[{ id: 'a' }], [{ id: 'b' }], [{ id: 'c' }]]).slice(0, 2),
			]);
			expect(list).toEqual({ status: 200, items: [{ id: 'a' }, { id: 'b' }], complete: false });
		});

		it('is complete when page pageLimit is the last page', async () => {
			const list = await readAll(
				path,
				{ pageSize: 500, pageLimit: 2 },
				linkPages(path, [[{ id: 'a' }], [{ id: 'b' }]]),
			);
			expect(list).toEqual({ status: 200, items: [{ id: 'a' }, { id: 'b' }], complete: true });
		});

		it('is complete when the list has fewer pages than the limit', async () => {
			const list = await readAll(
				path,
				{ pageSize: 500, pageLimit: 20 },
				linkPages(path, [[{ id: 'a' }]]),
			);
			expect(list.complete).toBe(true);
		});

		it('reads 20 pages whose last has no token as complete', async () => {
			const pages = Array.from({ length: 20 }, (_, index) => [{ id: `link-${index}` }]);
			const list = await readAll(path, { pageSize: 500, pageLimit: 20 }, linkPages(path, pages));
			expect(list.items).toHaveLength(20);
			expect(list.complete).toBe(true);
		});
	});

	it('reads 50 full pages and the empty page after them', async () => {
		const path = `/v2/rooms/${ROOM_ID}/guest-links`;
		const pages: object[][] = Array.from({ length: 50 }, (_, index) => [{ id: `link-${index}` }]);
		pages.push([]);
		const list = await readAll(path, { pageSize: 500 }, linkPages(path, pages));
		expect(list.items).toHaveLength(50);
		expect(list.complete).toBe(true);
	});
});
