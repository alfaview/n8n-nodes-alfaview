// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The lookups of one execution: the room names and the permission groups, which the items of the
// execution share. A failed read is not cached.
import problem403 from './fixtures/core/problem-403.json';
import problem404 from './fixtures/core/problem-404.json';
import { createLookups } from '../nodes/Alfaview/lookups';
import { executeContext } from './helpers/context';
import { permissionGroupsRequest, room, ROOM_ID, ROOM_NAME } from './helpers/links';
import type { ExpectedRequest } from './helpers/requests';

const GUEST_ID = 'd2b3c4d5-e6f7-5081-9a2b-c3d4e5f6a7b8';

function roomAnswer(respond: ExpectedRequest['respond'], roomId = ROOM_ID): ExpectedRequest {
	return { method: 'GET', path: `/v2/rooms/${roomId}`, respond };
}

describe('roomName', () => {
	it('reads a room once per execution and answers later calls from the cache, in any case', async () => {
		const ctx = executeContext({ requests: [roomAnswer({ status: 200, body: room() })] });
		const lookups = createLookups();
		expect(await lookups.roomName(ctx, ROOM_ID)).toBe(ROOM_NAME);
		expect(await lookups.roomName(ctx, ROOM_ID.toUpperCase())).toBe(ROOM_NAME);
		expect(ctx.helpers.httpRequestWithAuthentication).toHaveBeenCalledTimes(1);
	});

	it('shares nothing between two executions', async () => {
		const ctx = executeContext({
			requests: [
				roomAnswer({ status: 200, body: room() }),
				roomAnswer({ status: 404, body: problem404 }),
			],
		});
		expect(await createLookups().roomName(ctx, ROOM_ID)).toBe(ROOM_NAME);
		expect(await createLookups().roomName(ctx, ROOM_ID)).toBeNull();
	});

	it.each([403, 404, 500, 503, 401, 429])(
		'gives null for %i and does not cache it, so a finished operation does not fail on the name',
		async (status) => {
			const ctx = executeContext({
				requests: [
					roomAnswer({ status, body: status === 403 ? problem403 : { title: 'x', status } }),
					roomAnswer({ status: 200, body: room() }),
				],
			});
			const lookups = createLookups();
			expect(await lookups.roomName(ctx, ROOM_ID)).toBeNull();
			expect(await lookups.roomName(ctx, ROOM_ID)).toBe(ROOM_NAME);
		},
	);

	it('gives null for a network error', async () => {
		const ctx = executeContext({ requests: [roomAnswer({ networkError: 'socket hang up' })] });
		expect(await createLookups().roomName(ctx, ROOM_ID)).toBeNull();
	});

	it('gives null for a room without a name and does not cache it', async () => {
		const ctx = executeContext({
			requests: [
				roomAnswer({ status: 200, body: room(ROOM_ID, { displayName: '' }) }),
				roomAnswer({ status: 200, body: room() }),
			],
		});
		const lookups = createLookups();
		expect(await lookups.roomName(ctx, ROOM_ID)).toBeNull();
		expect(await lookups.roomName(ctx, ROOM_ID)).toBe(ROOM_NAME);
	});

	it('gives null for an empty answer and does not cache it', async () => {
		const ctx = executeContext({
			requests: [roomAnswer({ status: 200 }), roomAnswer({ status: 200, body: room() })],
		});
		const lookups = createLookups();
		expect(await lookups.roomName(ctx, ROOM_ID)).toBeNull();
		expect(await lookups.roomName(ctx, ROOM_ID)).toBe(ROOM_NAME);
	});

	it.each([null, undefined, '', '  '])('gives null without a request for %p', async (roomId) => {
		const ctx = executeContext();
		expect(await createLookups().roomName(ctx, roomId)).toBeNull();
	});
});

describe('permissionGroups', () => {
	it('reads the groups once per execution', async () => {
		const ctx = executeContext({ requests: [permissionGroupsRequest()] });
		const lookups = createLookups();
		const first = await lookups.permissionGroups(ctx);
		expect(first.map((group) => group.name)).toEqual([
			'Admin',
			'Moderator',
			'Participant',
			'Spectator',
			'Guest',
		]);
		expect(await lookups.permissionGroups(ctx)).toBe(first);
	});

	it('lets an error through and reads again on the next call', async () => {
		const ctx = executeContext({
			requests: [
				{
					method: 'GET',
					path: '/v2/permission-groups',
					respond: { status: 403, body: problem403 },
				},
				permissionGroupsRequest(),
			],
		});
		const lookups = createLookups();
		await expect(lookups.permissionGroups(ctx)).rejects.toMatchObject({ httpCode: '403' });
		expect(await lookups.permissionGroups(ctx)).toHaveLength(5);
	});
});

describe('permissionGroupNames', () => {
	it('maps every lowercase group ID to its name, from the one cached read', async () => {
		const ctx = executeContext({ requests: [permissionGroupsRequest()] });
		const lookups = createLookups();
		const names = await lookups.permissionGroupNames(ctx);
		expect(names.size).toBe(5);
		expect(names.get(GUEST_ID)).toBe('Guest');
		expect(await lookups.permissionGroups(ctx)).toHaveLength(5);
	});

	it('gives lowercase keys for uppercase IDs', async () => {
		const ctx = executeContext({
			requests: [
				{
					method: 'GET',
					path: '/v2/permission-groups',
					respond: { status: 200, body: [{ id: GUEST_ID.toUpperCase(), name: 'Guest' }] },
				},
			],
		});
		expect((await createLookups().permissionGroupNames(ctx)).get(GUEST_ID)).toBe('Guest');
	});

	it.each([
		['a 503', { status: 503, body: { title: 'x', status: 503 } }],
		['a network error', { networkError: 'socket hang up' }],
	] as const)('gives an empty map after %s and does not cache it', async (_case, respond) => {
		const ctx = executeContext({
			requests: [
				{ method: 'GET', path: '/v2/permission-groups', respond },
				permissionGroupsRequest(),
			],
		});
		const lookups = createLookups();
		expect((await lookups.permissionGroupNames(ctx)).size).toBe(0);
		expect((await lookups.permissionGroupNames(ctx)).size).toBe(5);
	});
});
