// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeOperationError } from 'n8n-workflow';
import { mapGroupLink, type ApiGroupLink } from '../../nodes/Alfaview/domain/groupLinks';
import { NO_LINK_NAMES } from '../../nodes/Alfaview/domain/guestLinks';
import { staticDataRoot } from '../helpers/context';
import {
	groupLink,
	linkPages,
	nameRequests,
	OTHER_ROOM_ID,
	ROOM_ID,
	ROOM_NAME,
} from '../helpers/links';
import { errorOf, locator } from '../helpers/node';
import { idsOf, runPoll, storedData, storedSeen } from '../helpers/trigger';

const NOW = Date.parse('2026-09-25T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ROOM_PATH = `/v2/rooms/${ROOM_ID}/group-links`;

function linkCreated(id: string, ageDays: number, overrides: Partial<ApiGroupLink> = {}) {
	return groupLink({ id, createdAt: new Date(NOW - ageDays * DAY).toISOString(), ...overrides });
}

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('New Group Link', () => {
	it('records the links without name requests, then emits the new ones oldest first with names', async () => {
		const parameters = { event: 'newGroupLink', roomId: locator(ROOM_ID) };
		const root = staticDataRoot();
		await runPoll({
			parameters,
			requests: linkPages(ROOM_PATH, [[linkCreated('seen', 1)]]),
			staticData: root,
		});
		expect(storedSeen(root)).toEqual({ seen: NOW - DAY + 7 * DAY + HOUR });

		const items = await runPoll({
			parameters,
			requests: [
				...linkPages(ROOM_PATH, [
					[linkCreated('seen', 1), linkCreated('new', 0.5), linkCreated('old', 9)],
				]),
				...nameRequests(),
			],
			staticData: root,
		});
		expect(idsOf(items)).toEqual(['new']);
		expect(items?.[0]).toEqual({
			...mapGroupLink(linkCreated('new', 0.5), NO_LINK_NAMES, 'Europe/Berlin'),
			roomName: ROOM_NAME,
			permissionGroupName: 'Guest',
		});
		expect(items?.[0]).not.toHaveProperty('joinLink');
	});

	it('shows the validity in the time zone of the workflow, also in a manual run', async () => {
		const items = await runPoll({
			parameters: { event: 'newGroupLink', roomId: locator(ROOM_ID) },
			mode: 'manual',
			requests: [...linkPages(ROOM_PATH, [[linkCreated('a', 1)]]), ...nameRequests()],
			timezone: 'Australia/Sydney',
		});
		expect(items?.[0]).toMatchObject({
			validFromLocal: '2026-10-07 19:45 Australia/Sydney',
			validUntilLocal: '2026-10-07 21:15 Australia/Sydney',
		});
	});

	it('watches all rooms with an origin filter in any case', async () => {
		const parameters = { event: 'newGroupLink', originContains: 'N8N' };
		const root = staticDataRoot();
		await runPoll({ parameters, requests: linkPages('/v2/group-links', [[]]), staticData: root });
		expect(storedData(root)?.configKey).toBe(
			'["newGroupLink","credential-1","company-1","","n8n"]',
		);

		const items = await runPoll({
			parameters,
			requests: [
				...linkPages('/v2/group-links', [
					[
						linkCreated('from-n8n', 0, { origin: 'n8n', roomId: OTHER_ROOM_ID }),
						linkCreated('from-zapier', 0, { origin: 'Zapier' }),
					],
				]),
				...nameRequests([OTHER_ROOM_ID]),
			],
			staticData: root,
		});
		expect(items?.map((item) => [item.id, item.roomName])).toEqual([
			['from-n8n', `Room ${OTHER_ROOM_ID}`],
		]);
	});

	it('explains the missing user permissions when the company-wide list answers 403', async () => {
		const error = await errorOf(
			runPoll({
				parameters: { event: 'newGroupLink' },
				requests: [
					{
						method: 'GET',
						path: '/v2/group-links',
						qs: { limit: '500' },
						respond: { status: 403, body: { title: 'Forbidden', status: 403 } },
					},
				],
			}),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(
			'Watching all rooms needs the user permissions List Rooms and Room Admin. Choose a room instead.',
		);
	});

	it('returns the newest 3 links whatever their age, with names, in a manual run', async () => {
		const items = await runPoll({
			parameters: { event: 'newGroupLink', roomId: locator(ROOM_ID) },
			mode: 'manual',
			requests: [
				...linkPages(ROOM_PATH, [
					[linkCreated('a', 40), linkCreated('b', 30), linkCreated('c', 20), linkCreated('d', 50)],
				]),
				...nameRequests(),
			],
		});
		expect(idsOf(items)).toEqual(['c', 'b', 'a']);
		expect(items?.[0]).toMatchObject({ roomName: ROOM_NAME });
	});
});
