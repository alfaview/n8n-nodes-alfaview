// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem409 from '../fixtures/core/problem-409.json';
import permissionsFixture from '../fixtures/rooms/permissions.json';
import { PERMISSION_KEYS } from '../../nodes/Alfaview/domain/rooms';
import { executeContext } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import { permissionGroupsRequest, ROOM_ID, SPECTATOR_GROUP_ID } from '../helpers/links';
import { errorOf, execute, locator, runNode } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';

const USER_ID = '6c1d9e4f-2a7b-5c3d-9e8f-0a1b2c3d4e5f';
const PARTICIPANT_GROUP_ID = 'e3f4a5b6-c7d8-5e9f-8a0b-1c2d3e4f5a6b';
const PERMISSIONS_PATH = `/v2/rooms/${ROOM_ID}/permissions`;
const USER_PERMISSION_PATH = `${PERMISSIONS_PATH}/${USER_ID}`;

/** The Room Permission output of the user in the permission fixture. */
const STORED_OUTPUT = {
	roomId: ROOM_ID,
	userId: USER_ID,
	admin: false,
	voice: true,
	video: true,
	promote: false,
	join: true,
	screen: true,
	vip: false,
	chat: true,
	upload: true,
};

const run = (
	operation: string,
	parameters: Record<string, unknown>,
	requests: ExpectedRequest[] = [],
) =>
	runNode({
		parameters: {
			resource: 'roomPermission',
			operation,
			roomId: locator(ROOM_ID),
			userId: locator(USER_ID),
			...parameters,
		},
		requests,
	});

const permissionRead = (body: unknown = fixture(permissionsFixture)): ExpectedRequest => ({
	method: 'GET',
	path: PERMISSIONS_PATH,
	respond: { status: 200, body },
});

const post = (permissions: object, respond: ExpectedRequest['respond'] = { status: 204 }) => ({
	method: 'POST' as const,
	path: PERMISSIONS_PATH,
	body: { participantId: USER_ID, permissions },
	respond,
});

/** The permissions of the Participant group of the permission group fixture. */
const PARTICIPANT_GROUP_PERMISSIONS = {
	admin: false,
	voice: true,
	video: true,
	promote: false,
	join: true,
	screen: true,
	vip: false,
	chat: true,
	upload: true,
};

describe('Room Permission > Add', () => {
	it("sends all nine permissions of the chosen group, then reads the user's entry back", async () => {
		const output = await run('add', { permissionGroupId: PARTICIPANT_GROUP_ID }, [
			permissionGroupsRequest(),
			post(PARTICIPANT_GROUP_PERMISSIONS),
			permissionRead(),
		]);
		expect(output).toEqual([STORED_OUTPUT]);
		expect(Object.keys(output[0])).toEqual(['roomId', 'userId', ...PERMISSION_KEYS]);
	});

	it('lets the Permissions override single permissions of the group, and outputs what was sent without a stored entry', async () => {
		const output = await run(
			'add',
			{
				permissionGroupId: SPECTATOR_GROUP_ID.toUpperCase(),
				permissions: { voice: 'yes', chat: false, admin: '' },
			},
			[
				permissionGroupsRequest(),
				post({
					admin: false,
					voice: true,
					video: false,
					promote: false,
					join: true,
					screen: false,
					vip: false,
					chat: false,
					upload: false,
				}),
				permissionRead({ userPermissions: [] }),
			],
		);
		expect(output[0]).toMatchObject({ voice: true, video: false, chat: false, join: true });
	});

	it('reads the permission groups once for all items of an execution', async () => {
		const parameters = {
			resource: 'roomPermission',
			operation: 'add',
			roomId: locator(ROOM_ID),
			userId: locator(USER_ID),
			permissionGroupId: PARTICIPANT_GROUP_ID,
		};
		const ctx = executeContext({
			items: [{}, {}],
			parameters,
			requests: [
				permissionGroupsRequest(),
				post(PARTICIPANT_GROUP_PERMISSIONS),
				permissionRead(),
				post(PARTICIPANT_GROUP_PERMISSIONS),
				permissionRead(),
			],
		});
		const items = await execute(ctx);
		expect(items.map((item) => item.pairedItem)).toEqual([{ item: 0 }, { item: 1 }]);
	});

	it('explains a 409 and points to Room Permission > Update', async () => {
		const error = await errorOf(
			run('add', { permissionGroupId: PARTICIPANT_GROUP_ID }, [
				permissionGroupsRequest(),
				post(PARTICIPANT_GROUP_PERMISSIONS, { status: 409, body: problem409 }),
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message: 'This user already has permissions in this room. Use Room Permission > Update.',
			httpCode: '409',
		});
	});

	it('refuses an unknown permission group before it writes anything', async () => {
		const error = await errorOf(
			run('add', { permissionGroupId: 'unknown-group' }, [permissionGroupsRequest()]),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(
			'alfaview has no permission group with this ID. Choose a group from the list.',
		);
	});

	it.each([
		[{ roomId: locator(''), userId: locator(''), permissionGroupId: '' }, 'Room is required.'],
		[{ userId: locator(''), permissionGroupId: '' }, 'User is required.'],
		[{ permissionGroupId: '' }, 'Permission Group is required.'],
		[
			{ permissionGroupId: PARTICIPANT_GROUP_ID, permissions: { voice: 'maybe' } },
			'Speak must be true or false.',
		],
	])('checks %p in order, before any request', async (parameters, message) => {
		const error = await errorOf(run('add', parameters));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});
});

describe('Room Permission > Update', () => {
	const patch = (body: object, respond: ExpectedRequest['respond'] = { status: 204 }) => ({
		method: 'PATCH' as const,
		path: USER_PERMISSION_PATH,
		body,
		respond,
	});

	it("sends only the set permissions, then reads the user's entry back", async () => {
		expect(
			await run('update', { updateFields: { admin: 'no', screen: 'yes', vip: '' } }, [
				patch({ admin: false, screen: true }),
				permissionRead(),
			]),
		).toEqual([STORED_OUTPUT]);
	});

	it('outputs the sent values and null for the rest when the read back has no entry', async () => {
		const [output] = await run('update', { updateFields: { chat: false } }, [
			patch({ chat: false }),
			permissionRead({}),
		]);
		expect(output).toMatchObject({ roomId: ROOM_ID, userId: USER_ID, chat: false, admin: null });
	});

	it.each([[{}], [{ join: '' }]])(
		'refuses the Update Fields %p before any request',
		async (updateFields) => {
			const error = await errorOf(run('update', { updateFields }));
			expect(error).toBeInstanceOf(NodeOperationError);
			expect(error.message).toBe('Choose at least one permission to change.');
		},
	);

	it('names the room permission when alfaview cannot find it', async () => {
		const error = await errorOf(
			run('update', { updateFields: { join: true } }, [
				patch({ join: true }, { status: 404, body: problem404 }),
			]),
		);
		expect(error.message).toBe(
			"alfaview could not find the room permission. It was deleted, or the API key's user cannot see it.",
		);
	});

	it('requires a user before any request', async () => {
		const error = await errorOf(
			run('update', { userId: locator(''), updateFields: { join: true } }),
		);
		expect(error.message).toBe('User is required.');
	});
});

describe('Room Permission > Remove', () => {
	it('deletes the permissions of the user in the room', async () => {
		expect(
			await run('remove', {}, [
				{ method: 'DELETE', path: USER_PERMISSION_PATH, respond: { status: 204 } },
			]),
		).toEqual([{ roomId: ROOM_ID, userId: USER_ID, removed: true }]);
	});

	it('shows a permission error', async () => {
		const error = await errorOf(
			run('remove', {}, [
				{
					method: 'DELETE',
					path: USER_PERMISSION_PATH,
					respond: { status: 403, body: problem403 },
				},
			]),
		);
		expect(error).toMatchObject({ httpCode: '403' });
	});

	it('requires a user before any request', async () => {
		expect((await errorOf(run('remove', { userId: locator('') }))).message).toBe(
			'User is required.',
		);
	});
});
