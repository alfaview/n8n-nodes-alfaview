// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The n8n parts of the room module: the field labels, the feature state reader and the room
// requests.
import { NodeApiError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import permissionsFixture from '../fixtures/rooms/permissions.json';
import roomTypesFixture from '../fixtures/rooms/room-types.json';
import roomFixture from '../fixtures/rooms/room.json';
import subroomsFixture from '../fixtures/rooms/subrooms.json';
import {
	FEATURE_KEYS,
	FEATURE_LABELS,
	getRoom,
	getUserPermissions,
	listRooms,
	listRoomTypes,
	listSubrooms,
	PERMISSION_INPUT_ORDER,
	PERMISSION_KEYS,
	PERMISSION_LABELS,
	readFeatureState,
	type ApiRoom,
} from '../../nodes/Alfaview/domain/rooms';
import { executeContext } from '../helpers/context';
import { inputErrorOf } from '../helpers/errors';
import { fixture } from '../helpers/fixtures';
import type { ExpectedRequest } from '../helpers/requests';

const ROOM_ID = '0b7c5d2e-91a4-5f3b-8e27-0f4a6c9d1e22';
const USER_ID = '6c1d9e4f-2a7b-5c3d-9e8f-0a1b2c3d4e5f';

const room = () => fixture(roomFixture) as ApiRoom;

const ctxWith = (requests: ExpectedRequest[]) => executeContext({ requests });

describe('labels', () => {
	it('labels the features and permissions in Title Case, as n8n fields need', () => {
		expect(FEATURE_LABELS).toMatchObject({
			disableCameraOff: 'Prevent Turning the Camera Off',
			sixteenByNineVideos: '16:9 Videos',
			blockWebclient: 'Hide Browser Join Button',
		});
		expect(PERMISSION_LABELS).toMatchObject({
			screen: 'Share Screen',
			upload: 'Upload Files',
			promote: 'Change Permissions of Others',
		});
		expect(Object.keys(FEATURE_LABELS)).toEqual([...FEATURE_KEYS]);
		expect([...PERMISSION_INPUT_ORDER].sort()).toEqual([...PERMISSION_KEYS].sort());
	});
});

describe('input readers', () => {
	it('reads a feature state: the API values and On and Off, in any case', () => {
		expect(readFeatureState('On', 'Raise Hands')).toBe('enabled');
		expect(readFeatureState('OFF', 'Raise Hands')).toBe('disabled');
		expect(readFeatureState('default', 'Raise Hands')).toBe('default');
		expect(readFeatureState('Enabled', 'Raise Hands')).toBe('enabled');
		expect(readFeatureState('disabled', 'Raise Hands')).toBe('disabled');
		expect(readFeatureState('', 'Raise Hands')).toBeUndefined();
		expect(inputErrorOf(() => readFeatureState('maybe', 'Hide Browser Join Button'))).toBe(
			'Hide Browser Join Button must be On, Off or Default.',
		);
		expect(inputErrorOf(() => readFeatureState('constructor', 'Raise Hands'))).toBe(
			'Raise Hands must be On, Off or Default.',
		);
	});
});

describe('room requests', () => {
	it('getRoom reads GET /v2/rooms/{id} with the ID encoded and in lowercase', async () => {
		const ctx = ctxWith([
			{ method: 'GET', path: '/v2/rooms/room%2F1', respond: { status: 200, body: room() } },
			{ method: 'GET', path: `/v2/rooms/${ROOM_ID}`, respond: { status: 200, body: room() } },
		]);
		expect((await getRoom(ctx, 'room/1')).id).toBe(ROOM_ID);
		expect((await getRoom(ctx, ROOM_ID.toUpperCase())).id).toBe(ROOM_ID);
	});

	it('getRoom fails with a NodeApiError when the body is not a room', async () => {
		const ctx = ctxWith([
			{
				method: 'GET',
				path: `/v2/rooms/${ROOM_ID}`,
				respond: { status: 200, body: { displayName: 'no id' } },
			},
		]);
		const promise = getRoom(ctx, ROOM_ID);
		await expect(promise).rejects.toBeInstanceOf(NodeApiError);
		await expect(promise).rejects.toMatchObject({ message: 'alfaview did not return the room.' });
	});

	it('getRoom shows a 404 without allowNotFound', async () => {
		const ctx = ctxWith([
			{ method: 'GET', path: `/v2/rooms/${ROOM_ID}`, respond: { status: 404, body: problem404 } },
		]);
		await expect(getRoom(ctx, ROOM_ID)).rejects.toMatchObject({
			httpCode: '404',
			message:
				"alfaview could not find the room. It was deleted, or the API key's user cannot see it.",
		});
	});

	it('getRoom with allowNotFound gives undefined for a 404, and the room otherwise', async () => {
		const ctx = ctxWith([
			{ method: 'GET', path: `/v2/rooms/${ROOM_ID}`, respond: { status: 404, body: problem404 } },
			{ method: 'GET', path: `/v2/rooms/${ROOM_ID}`, respond: { status: 200, body: room() } },
		]);
		expect(await getRoom(ctx, ROOM_ID.toUpperCase(), { allowNotFound: true })).toBeUndefined();
		expect((await getRoom(ctx, ROOM_ID, { allowNotFound: true }))?.id).toBe(ROOM_ID);
	});

	it('getRoom with allowNotFound still shows other errors and a body that is not a room', async () => {
		const ctx = ctxWith([
			{ method: 'GET', path: `/v2/rooms/${ROOM_ID}`, respond: { status: 403, body: problem403 } },
			{ method: 'GET', path: `/v2/rooms/${ROOM_ID}`, respond: { status: 200, body: 'null' } },
		]);
		await expect(getRoom(ctx, ROOM_ID, { allowNotFound: true })).rejects.toMatchObject({
			httpCode: '403',
		});
		await expect(getRoom(ctx, ROOM_ID, { allowNotFound: true })).rejects.toMatchObject({
			message: 'alfaview did not return the room.',
		});
	});

	it('listRoomTypes reads the room types of the plan, with the nameless entry', async () => {
		const ctx = ctxWith([
			{
				method: 'GET',
				path: '/v2/room-types',
				respond: { status: 200, body: fixture(roomTypesFixture) },
			},
		]);
		expect(await listRoomTypes(ctx)).toEqual(roomTypesFixture);
	});

	it('listRoomTypes gives none for null and leaves out entries without a text name', async () => {
		const ctx = ctxWith([
			{ method: 'GET', path: '/v2/room-types', respond: { status: 200, body: 'null' } },
			{
				method: 'GET',
				path: '/v2/room-types',
				respond: {
					status: 200,
					body: [
						{ name: 'Advisory', maxActiveParticipants: 10 },
						{ maxActiveParticipants: 5 },
						{ name: 7 },
						null,
						'text',
					],
				},
			},
		]);
		expect(await listRoomTypes(ctx)).toEqual([]);
		expect(await listRoomTypes(ctx)).toEqual([{ name: 'Advisory', maxActiveParticipants: 10 }]);
	});

	it('listRoomTypes fails when the body is not a list, and shows alfaview errors', async () => {
		const ctx = ctxWith([
			{ method: 'GET', path: '/v2/room-types', respond: { status: 200, body: { data: [] } } },
			{ method: 'GET', path: '/v2/room-types', respond: { status: 403, body: problem403 } },
		]);
		await expect(listRoomTypes(ctx)).rejects.toMatchObject({
			message: 'alfaview sent an unexpected room type response.',
		});
		await expect(listRoomTypes(ctx)).rejects.toMatchObject({ httpCode: '403' });
	});

	it('listRooms reads all pages of one room type and drops entries without an ID', async () => {
		const ctx = ctxWith([
			{
				method: 'GET',
				path: '/v2/rooms',
				qs: { roomTypes: 'department', limit: '50' },
				respond: {
					status: 200,
					body: { data: [{ id: 'd1' }, { displayName: 'broken' }], nextPageToken: 't2' },
				},
			},
			{
				method: 'GET',
				path: '/v2/rooms',
				qs: { roomTypes: 'department', limit: '50', pageToken: 't2' },
				respond: { status: 200, body: { data: [{ id: 'd2' }] } },
			},
		]);
		expect((await listRooms(ctx, 'department')).map((entry) => entry.id)).toEqual(['d1', 'd2']);
	});

	it('listRooms stops at a limit without reading further pages', async () => {
		const ctx = ctxWith([
			{
				method: 'GET',
				path: '/v2/rooms',
				qs: { roomTypes: 'room', limit: '50' },
				respond: { status: 200, body: { data: [{ id: 'r1' }, { id: 'r2' }], nextPageToken: 't2' } },
			},
		]);
		expect((await listRooms(ctx, 'room', { limit: 1 })).map((entry) => entry.id)).toEqual(['r1']);
	});

	it('listSubrooms reads the breakout rooms of the room with the ID in lowercase', async () => {
		const ctx = ctxWith([
			{
				method: 'GET',
				path: `/v2/rooms/${ROOM_ID}/subrooms`,
				respond: { status: 200, body: fixture(subroomsFixture) },
			},
		]);
		expect(await listSubrooms(ctx, ROOM_ID.toUpperCase())).toEqual(subroomsFixture);
	});

	it('listSubrooms gives no breakout rooms for null and leaves out entries without an ID', async () => {
		const ctx = ctxWith([
			{
				method: 'GET',
				path: `/v2/rooms/${ROOM_ID}/subrooms`,
				respond: { status: 200, body: 'null' },
			},
			{
				method: 'GET',
				path: `/v2/rooms/${ROOM_ID}/subrooms`,
				respond: {
					status: 200,
					body: [{ id: 's-1', sort: 1 }, { id: '', sort: 2 }, { sort: 3 }, null, 'text'],
				},
			},
		]);
		expect(await listSubrooms(ctx, ROOM_ID)).toEqual([]);
		expect(await listSubrooms(ctx, ROOM_ID)).toEqual([{ id: 's-1', sort: 1 }]);
	});

	it('listSubrooms fails when the body is not a list, and shows alfaview errors', async () => {
		const ctx = ctxWith([
			{
				method: 'GET',
				path: `/v2/rooms/${ROOM_ID}/subrooms`,
				respond: { status: 200, body: { data: [] } },
			},
			{
				method: 'GET',
				path: `/v2/rooms/${ROOM_ID}/subrooms`,
				respond: { status: 404, body: problem404 },
			},
		]);
		await expect(listSubrooms(ctx, ROOM_ID)).rejects.toMatchObject({
			message: 'alfaview sent an unexpected breakout room response.',
		});
		await expect(listSubrooms(ctx, ROOM_ID)).rejects.toMatchObject({ httpCode: '404' });
	});

	it('getUserPermissions returns the entry of the user, whatever the case of the ID', async () => {
		const ctx = ctxWith([
			{
				method: 'GET',
				path: `/v2/rooms/${ROOM_ID}/permissions`,
				respond: { status: 200, body: fixture(permissionsFixture) },
			},
		]);
		expect(await getUserPermissions(ctx, ROOM_ID, USER_ID.toUpperCase())).toMatchObject({
			admin: false,
			voice: true,
			promote: false,
		});
	});

	it('getUserPermissions returns undefined when the user has no entry', async () => {
		const ctx = ctxWith([
			{
				method: 'GET',
				path: `/v2/rooms/${ROOM_ID}/permissions`,
				respond: { status: 200, body: { userPermissions: null } },
			},
		]);
		expect(await getUserPermissions(ctx, ROOM_ID, USER_ID)).toBeUndefined();
	});

	it('getUserPermissions returns undefined for an empty answer and skips empty entries', async () => {
		const permissionsPath = `/v2/rooms/${ROOM_ID}/permissions`;
		const ctx = ctxWith([
			{ method: 'GET', path: permissionsPath, respond: { status: 200 } },
			{
				method: 'GET',
				path: permissionsPath,
				respond: {
					status: 200,
					body: {
						userPermissions: [
							null,
							{ permissions: { admin: true } },
							{ participantId: USER_ID, permissions: { join: true } },
						],
					},
				},
			},
		]);
		expect(await getUserPermissions(ctx, ROOM_ID, USER_ID)).toBeUndefined();
		expect(await getUserPermissions(ctx, ROOM_ID, USER_ID)).toEqual({ join: true });
	});
});
