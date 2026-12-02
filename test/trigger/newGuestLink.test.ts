// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New Guest Link. The names of rooms and permission groups are read only for the links
// that a poll emits.
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem404 from '../fixtures/core/problem-404.json';
import { mapGuestLink, NO_LINK_NAMES } from '../../nodes/Alfaview/domain/guestLinks';
import { staticDataRoot } from '../helpers/context';
import {
	guestLink,
	linkPages,
	nameRequests,
	OTHER_ROOM_ID,
	ROOM_ID,
	ROOM_NAME,
} from '../helpers/links';
import { errorOf, locator } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';
import { idsOf, runPoll, storedData, storedSeen } from '../helpers/trigger';

const NOW = Date.parse('2026-09-25T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ROOM_PATH = `/v2/rooms/${ROOM_ID}/guest-links`;

function linkCreated(id: string, ageDays: number, overrides: Parameters<typeof guestLink>[0] = {}) {
	return guestLink({ id, createdAt: new Date(NOW - ageDays * DAY).toISOString(), ...overrides });
}

const inRoom = (extra: Record<string, unknown> = {}) => ({
	event: 'newGuestLink',
	roomId: locator(ROOM_ID),
	...extra,
});

/**
 * Returns a static data root after the baseline poll with `parameters`, by default the room
 * without an origin filter.
 */
async function baseline(requests: ExpectedRequest[], parameters = inRoom()) {
	const root = staticDataRoot();
	expect(await runPoll({ parameters, requests, staticData: root })).toBeNull();
	return root;
}

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('New Guest Link', () => {
	it('records the links without name requests, then emits the new ones oldest first with names', async () => {
		const root = await baseline(linkPages(ROOM_PATH, [[linkCreated('seen', 2)]]));
		expect(storedSeen(root)).toEqual({ seen: NOW - 2 * DAY + 7 * DAY + HOUR });

		const items = await runPoll({
			parameters: inRoom(),
			requests: [
				...linkPages(ROOM_PATH, [
					[linkCreated('old', 10), linkCreated('two-days', 2), linkCreated('seen', 2)],
					[linkCreated('one-day', 1), linkCreated('eight-days', 8)],
				]),
				...nameRequests(),
			],
			staticData: root,
		});
		expect(idsOf(items)).toEqual(['two-days', 'one-day']);
		expect(items?.[1]).toEqual({
			...mapGuestLink(linkCreated('one-day', 1), NO_LINK_NAMES, 'Europe/Berlin'),
			roomName: ROOM_NAME,
			permissionGroupName: 'Guest',
		});
		expect(items?.[1]).not.toHaveProperty('accessKey');
	});

	it('gives a null Language for a new link whose language alfaview answers as unknown', async () => {
		const root = await baseline(linkPages(ROOM_PATH, [[linkCreated('seen', 2)]]));
		const items = await runPoll({
			parameters: inRoom(),
			requests: [
				...linkPages(ROOM_PATH, [
					[linkCreated('seen', 2), linkCreated('one-day', 1, { locale: 'unknown' })],
				]),
				...nameRequests(),
			],
			staticData: root,
		});
		expect(items).toEqual([
			{
				...mapGuestLink(linkCreated('one-day', 1), NO_LINK_NAMES, 'Europe/Berlin'),
				roomName: ROOM_NAME,
				permissionGroupName: 'Guest',
				locale: null,
			},
		]);
	});

	it('shows the validity in the time zone of the workflow, also in a manual run', async () => {
		const items = await runPoll({
			parameters: inRoom(),
			mode: 'manual',
			requests: [...linkPages(ROOM_PATH, [[linkCreated('a', 1)]]), ...nameRequests()],
			timezone: 'America/New_York',
		});
		expect(items?.[0]).toMatchObject({
			validFromLocal: '2026-10-07 04:45 America/New_York',
			validUntilLocal: '2026-10-07 06:15 America/New_York',
		});
	});

	it('sends no name request when nothing is new', async () => {
		const links = [[linkCreated('a', 1)]];
		const root = await baseline(linkPages(ROOM_PATH, links));
		expect(
			await runPoll({
				parameters: inRoom(),
				requests: linkPages(ROOM_PATH, links),
				staticData: root,
			}),
		).toBeNull();
	});

	it('keeps only links whose origin contains the filter, in any case', async () => {
		const parameters = inRoom({ originContains: ' booking BRIDGE ' });
		const root = await baseline(linkPages(ROOM_PATH, [[]]), parameters);
		expect(storedData(root)?.configKey).toBe(
			`["newGuestLink","credential-1","company-1","${ROOM_ID}","booking bridge"]`,
		);

		const items = await runPoll({
			parameters,
			requests: [
				...linkPages(ROOM_PATH, [
					[
						linkCreated('bridge-new', 1, { origin: 'Booking bridge 0123456789abcdef' }),
						linkCreated('zapier-newest', 0, { origin: 'Zapier' }),
						linkCreated('no-origin', 0, { origin: undefined }),
					],
				]),
				...nameRequests(),
			],
			staticData: root,
		});
		expect(idsOf(items)).toEqual(['bridge-new']);
	});

	it('keeps the store when Room and Origin Contains change only in case', async () => {
		const root = await baseline(linkPages(ROOM_PATH, [[]]), inRoom({ originContains: 'Webinar' }));
		const items = await runPoll({
			parameters: inRoom({
				roomId: locator(ROOM_ID.toUpperCase(), 'id'),
				originContains: 'WEBINAR',
			}),
			requests: [
				...linkPages(ROOM_PATH, [[linkCreated('new', 0, { origin: 'Webinar' })]]),
				...nameRequests(),
			],
			staticData: root,
		});
		expect(idsOf(items)).toEqual(['new']);
	});

	it('records a new baseline for another room or another origin filter', async () => {
		const root = await baseline(linkPages(ROOM_PATH, [[]]));
		const otherRoom = runPoll({
			parameters: inRoom({ roomId: locator(OTHER_ROOM_ID) }),
			requests: linkPages(`/v2/rooms/${OTHER_ROOM_ID}/guest-links`, [[linkCreated('x', 0)]]),
			staticData: root,
		});
		expect(await otherRoom).toBeNull();
		const otherOrigin = runPoll({
			parameters: inRoom({ roomId: locator(OTHER_ROOM_ID), originContains: 'x' }),
			requests: linkPages(`/v2/rooms/${OTHER_ROOM_ID}/guest-links`, [[linkCreated('x', 0)]]),
			staticData: root,
		});
		expect(await otherOrigin).toBeNull();
	});

	it('watches all rooms when no room is chosen, with the name of each room', async () => {
		const parameters = { event: 'newGuestLink', roomId: locator('') };
		const root = await baseline(linkPages('/v2/guest-links', [[]]), parameters);
		expect(storedData(root)?.configKey).toBe('["newGuestLink","credential-1","company-1","",""]');

		const items = await runPoll({
			parameters,
			requests: [
				...linkPages('/v2/guest-links', [
					[linkCreated('a', 1), linkCreated('b', 2, { roomId: OTHER_ROOM_ID })],
				]),
				...nameRequests([ROOM_ID, OTHER_ROOM_ID]),
			],
			staticData: root,
		});
		expect(items?.map((item) => [item.id, item.roomName])).toEqual([
			['b', `Room ${OTHER_ROOM_ID}`],
			['a', ROOM_NAME],
		]);
	});

	it.each([403, 404])(
		'explains the missing user permissions when the company-wide list answers %i',
		async (status) => {
			const error = await errorOf(
				runPoll({
					parameters: { event: 'newGuestLink' },
					requests: [
						{
							method: 'GET',
							path: '/v2/guest-links',
							qs: { limit: '500' },
							respond: { status, body: { title: 'x', status } },
						},
					],
				}),
			);
			expect(error).toBeInstanceOf(NodeOperationError);
			expect(error.message).toBe(
				'Watching all rooms needs the user permissions List Rooms and Room Admin. Choose a room instead.',
			);
		},
	);

	it('shows the NotFound error when the chosen room is gone', async () => {
		const error = await errorOf(
			runPoll({
				parameters: inRoom(),
				requests: [
					{
						method: 'GET',
						path: ROOM_PATH,
						qs: { limit: '500' },
						respond: { status: 404, body: problem404 },
					},
				],
			}),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toMatch(/^alfaview could not find the room\./);
	});

	it('stops with a hint to clean up for a very large company-wide list', async () => {
		const error = await errorOf(
			runPoll({
				parameters: { event: 'newGuestLink' },
				requests: linkPages(
					'/v2/guest-links',
					Array.from({ length: 51 }, (_, index) => [linkCreated(`link-${index}`, 1)]),
				),
				staticData: staticDataRoot(),
			}),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(
			'alfaview returned more than 50 pages of guest links. Delete old links with Guest Link > Delete Expired, or choose a room.',
		);
	});

	it('returns the newest 3 links whatever their age, with names, in a manual run', async () => {
		const items = await runPoll({
			parameters: inRoom(),
			mode: 'manual',
			requests: [
				...linkPages(ROOM_PATH, [
					[linkCreated('a', 40), linkCreated('b', 30), linkCreated('c', 20), linkCreated('d', 50)],
				]),
				...nameRequests(),
			],
		});
		expect(idsOf(items)).toEqual(['c', 'b', 'a']);
		expect(items?.[0]).toMatchObject({ roomName: ROOM_NAME, permissionGroupName: 'Guest' });
	});
});
