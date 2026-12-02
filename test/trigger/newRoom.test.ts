// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New Room. The common poll rules are in poll.test.ts, and this file holds the rules of
// the event.
import roomFixture from '../fixtures/rooms/room.json';
import { mapRoom, type ApiRoom } from '../../nodes/Alfaview/domain/rooms';
import { staticDataRoot } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import type { ExpectedRequest } from '../helpers/requests';
import { idsOf, runPoll, storedData, storedSeen } from '../helpers/trigger';

const NOW = Date.parse('2026-09-25T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function room(id: string, ageDays: number, type = 'room'): ApiRoom {
	return {
		...(fixture(roomFixture) as ApiRoom),
		id,
		type,
		displayName: `Room ${id}`,
		createdAt: new Date(NOW - ageDays * DAY).toISOString(),
	};
}

/** Returns the requests of the pages of `GET /v2/rooms`, 50 rooms per page. */
function roomPages(roomType: string, pages: ApiRoom[][]): ExpectedRequest[] {
	return pages.map(
		(data, index): ExpectedRequest => ({
			method: 'GET',
			path: '/v2/rooms',
			qs:
				index === 0
					? { roomTypes: roomType, limit: '50' }
					: { roomTypes: roomType, limit: '50', pageToken: `page-${index + 1}` },
			respond: {
				status: 200,
				body: index < pages.length - 1 ? { data, nextPageToken: `page-${index + 2}` } : { data },
			},
		}),
	);
}

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('New Room', () => {
	it('reads every page and emits the rooms created in the last 7 days, oldest first, as Room', async () => {
		const root = staticDataRoot();
		const parameters = { event: 'newRoom' };
		expect(
			await runPoll({
				parameters,
				requests: roomPages('room', [[room('seen', 3)]]),
				staticData: root,
			}),
		).toBeNull();
		expect(storedSeen(root)).toEqual({ seen: NOW - 3 * DAY + 7 * DAY + HOUR });

		const newest = room('r-1d', 1);
		const items = await runPoll({
			parameters,
			requests: roomPages('room', [
				[room('old', 10), room('r-2d', 2), room('seen', 3)],
				[newest, room('r-8d', 8)],
			]),
			staticData: root,
		});
		expect(idsOf(items)).toEqual(['r-2d', 'r-1d']);
		expect(items?.[1]).toEqual(mapRoom(newest));
	});

	it('watches departments with Room or Department set to Department', async () => {
		const root = staticDataRoot();
		const parameters = { event: 'newRoom', roomType: 'department' };
		await runPoll({ parameters, requests: roomPages('department', [[]]), staticData: root });
		const items = await runPoll({
			parameters,
			requests: roomPages('department', [[room('d-1', 1, 'department')]]),
			staticData: root,
		});
		expect(idsOf(items)).toEqual(['d-1']);
		expect(storedData(root)?.configKey).toBe('["newRoom","credential-1","company-1","department"]');
	});

	it('keeps the store when Room or Department changes only in case', async () => {
		const root = staticDataRoot();
		await runPoll({
			parameters: { event: 'newRoom', roomType: 'room' },
			requests: roomPages('room', [[]]),
			staticData: root,
		});
		const items = await runPoll({
			parameters: { event: 'newRoom', roomType: 'ROOM' },
			requests: roomPages('room', [[room('r-1', 1)]]),
			staticData: root,
		});
		expect(idsOf(items)).toEqual(['r-1']);
	});

	it('returns the newest 3 rooms whatever their age in a manual run', async () => {
		const items = await runPoll({
			parameters: { event: 'newRoom' },
			mode: 'manual',
			requests: roomPages('room', [[room('a', 40), room('b', 30), room('c', 20), room('d', 50)]]),
		});
		expect(idsOf(items)).toEqual(['c', 'b', 'a']);
		expect(items?.[0]).toEqual(mapRoom(room('c', 20)));
	});
});
