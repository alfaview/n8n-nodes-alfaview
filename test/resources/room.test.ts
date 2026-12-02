// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem500 from '../fixtures/core/problem-500.json';
import roomTypesFixture from '../fixtures/rooms/room-types.json';
import roomFixture from '../fixtures/rooms/room.json';
import { mapRoom, type ApiRoom } from '../../nodes/Alfaview/domain/rooms';
import { createdButNotReadMessage } from '../../nodes/Alfaview/resources/room';
import { executeContext } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import { ROOM_ID } from '../helpers/links';
import { errorOf, execute, locator, runNode } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';

const PARENT_ID = '8e1f2a3b-4c5d-5e6f-8a7b-9c0d1e2f3a4b';
const ROOM_PATH = `/v2/rooms/${ROOM_ID}`;

/** The keys of the Room output, as documented. */
const ROOM_KEYS = [
	'id',
	'displayName',
	'type',
	'parentId',
	'waitingRoomEnabled',
	'waitingRoomWelcomeNote',
	'passcodeRequired',
	'managed',
	'sort',
	'createdAt',
	'createdBy',
	'quotas',
	'features',
	'subrooms',
];

const room = (overrides: Partial<ApiRoom> = {}): ApiRoom => ({
	...(fixture(roomFixture) as ApiRoom),
	...overrides,
});

const roomRead = (respond: ExpectedRequest['respond'] = { status: 200, body: room() }) => ({
	method: 'GET' as const,
	path: ROOM_PATH,
	respond,
});

const run = (
	operation: string,
	parameters: Record<string, unknown>,
	requests: ExpectedRequest[] = [],
) => runNode({ parameters: { resource: 'room', operation, ...parameters }, requests });

/**
 * Returns the requests of `GET /v2/rooms?roomTypes=`, one per page. The first request has no page
 * token, and the request of page n takes the token `page-<n>`.
 */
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

const roomNamed = (id: string, displayName: string) => room({ id, displayName });

describe('Room > Create', () => {
	const create = (parameters: Record<string, unknown>, requests: ExpectedRequest[] = []) =>
		run('create', parameters, requests);

	const createRequests = (body: object): ExpectedRequest[] => [
		{ method: 'POST', path: '/v2/rooms', body, respond: { status: 201, body: { id: ROOM_ID } } },
		roomRead(),
	];

	it('sends the required fields, then reads the room back', async () => {
		const output = await create(
			{ displayName: 'Advisory Room Anna Example', type: 'room', waitingRoomEnabled: false },
			createRequests({
				displayName: 'Advisory Room Anna Example',
				type: 'room',
				waitingRoomEnabled: false,
			}),
		);
		expect(output).toEqual([mapRoom(room())]);
		expect(Object.keys(output[0])).toEqual(ROOM_KEYS);
	});

	it('sends every optional field, with text values converted', async () => {
		await create(
			{
				displayName: ' Advisory Room Anna Example ',
				type: 'room',
				waitingRoomEnabled: 'yes',
				parentId: locator(PARENT_ID, 'id'),
				additionalFields: {
					waitingRoomWelcomeNote: 'Welcome. Your advisor will let you in shortly.',
					passcodeRequired: 'false',
					activeParticipants: '10',
					spectatorOnlyParticipants: 0,
					maxVideoTilesPerPage: '9',
				},
			},
			createRequests({
				displayName: 'Advisory Room Anna Example',
				type: 'room',
				waitingRoomEnabled: true,
				waitingRoomWelcomeNote: 'Welcome. Your advisor will let you in shortly.',
				parentId: PARENT_ID,
				passcodeRequired: false,
				quotas: { activeParticipants: 10, spectatorOnlyParticipants: 0, maxVideoTilesPerPage: 9 },
			}),
		);
	});

	it('leaves out empty optional fields and sends waitingRoomEnabled false when it is missing', async () => {
		await create(
			{
				displayName: 'Team Room',
				parentId: locator(''),
				additionalFields: { waitingRoomWelcomeNote: '  ', passcodeRequired: '' },
			},
			createRequests({ displayName: 'Team Room', type: 'room', waitingRoomEnabled: false }),
		);
	});

	it('sends waitingRoomEnabled false when an expression gives an empty text', async () => {
		await create(
			{ displayName: 'Team Room', waitingRoomEnabled: '', additionalFields: 'not a collection' },
			createRequests({ displayName: 'Team Room', type: 'room', waitingRoomEnabled: false }),
		);
	});

	it('creates a department without a waiting room', async () => {
		await create(
			{ displayName: 'Sales', type: 'department', waitingRoomEnabled: false },
			createRequests({ displayName: 'Sales', type: 'department', waitingRoomEnabled: false }),
		);
	});

	it.each([
		['waiting room', { waitingRoomEnabled: true }],
		['welcome note', { additionalFields: { waitingRoomWelcomeNote: 'Hello' } }],
	])('refuses a department with a %s before any request', async (_case, extra) => {
		const error = await errorOf(create({ displayName: 'Sales', type: 'department', ...extra }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(
			'Departments cannot have a waiting room. Set Enable Waiting Room to false and leave Waiting Room Welcome Note empty.',
		);
		expect(error).toMatchObject({ context: { itemIndex: 0 } });
	});

	it.each([
		[{ activeParticipants: 10 }],
		[{ activeParticipants: 10, spectatorOnlyParticipants: 5 }],
		[{ maxVideoTilesPerPage: 9 }],
	])('refuses %p before any request: all three quota fields or none', async (quotas) => {
		const error = await errorOf(create({ displayName: 'Room', additionalFields: quotas }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('Set all three quota fields or none.');
	});

	it.each([
		[{ displayName: '  ', type: 'meeting' }, 'Room Name is required.'],
		[{ displayName: 'Room', type: 'meeting' }, 'Room or Department must be Room or Department.'],
		[
			{ displayName: 'Room', waitingRoomEnabled: 'maybe' },
			'Enable Waiting Room must be true or false.',
		],
		[
			{ displayName: 'Room', additionalFields: { waitingRoomWelcomeNote: {} } },
			'Waiting Room Welcome Note must be text.',
		],
		[
			{ displayName: 'Room', parentId: { __rl: true, mode: 'id', value: {} } },
			'Parent Department must be text.',
		],
		[
			{ displayName: 'Room', additionalFields: { passcodeRequired: 'maybe' } },
			'Passcode Required must be true or false.',
		],
		[
			{
				displayName: 'Room',
				additionalFields: {
					activeParticipants: -1,
					spectatorOnlyParticipants: 0,
					maxVideoTilesPerPage: 9,
				},
			},
			'Active Participants Quota must be 0 or more.',
		],
	])('checks %p in order, before any request', async (parameters, message) => {
		const error = await errorOf(create(parameters));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it('shows the alfaview validation error with the field location', async () => {
		const error = await errorOf(
			create({ displayName: 'Room' }, [
				{
					method: 'POST',
					path: '/v2/rooms',
					body: { displayName: 'Room', type: 'room', waitingRoomEnabled: false },
					respond: {
						status: 422,
						body: {
							title: 'Unprocessable Entity',
							status: 422,
							detail: 'validation failed',
							errors: [{ message: 'quota exceeded', location: 'body.quotas.activeParticipants' }],
						},
					},
				},
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message:
				'alfaview could not process the input: validation failed. quotas.activeParticipants: quota exceeded.',
			httpCode: '422',
		});
	});

	it.each([
		['503', { status: 503, body: problem500 }],
		['429', { status: 429, body: '' }],
		['a network error', { networkError: 'socket hang up' }],
	] as [string, ExpectedRequest['respond']][])(
		'names the saved room and warns against a retry when reading it back gives %s',
		async (_case, respond) => {
			const error = await errorOf(
				create({ displayName: 'Room' }, [
					{
						method: 'POST',
						path: '/v2/rooms',
						body: { displayName: 'Room', type: 'room', waitingRoomEnabled: false },
						respond: { status: 201, body: { id: ROOM_ID } },
					},
					roomRead(respond),
				]),
			);
			expect(error).toBeInstanceOf(NodeApiError);
			expect(error.message).toBe(createdButNotReadMessage(ROOM_ID));
			expect(error.message).toBe(
				`alfaview created the room ${ROOM_ID}, but reading it back failed. Do not retry this execution: a retry creates a second room. Use Room > Get with this ID to read it.`,
			);
		},
	);

	it.each([
		['an answer without an ID', {}],
		['an empty answer', ''],
	])('fails for %s', async (_case, body) => {
		const error = await errorOf(
			create({ displayName: 'Room' }, [
				{
					method: 'POST',
					path: '/v2/rooms',
					body: { displayName: 'Room', type: 'room', waitingRoomEnabled: false },
					respond: { status: 201, body },
				},
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe('alfaview did not return the ID of the new room.');
	});

	it('creates one room per input item', async () => {
		const ctx = executeContext({
			items: [{}, {}],
			parameters: [
				{ resource: 'room', operation: 'create', displayName: 'First' },
				{ resource: 'room', operation: 'create', displayName: 'Second' },
			],
			requests: [
				...createRequests({ displayName: 'First', type: 'room', waitingRoomEnabled: false }),
				...createRequests({ displayName: 'Second', type: 'room', waitingRoomEnabled: false }),
			],
		});
		const items = await execute(ctx);
		expect(items.map((item) => item.pairedItem)).toEqual([{ item: 0 }, { item: 1 }]);
	});
});

describe('Room > Create with a room type of the plan', () => {
	const roomTypesRequest = (
		respond: ExpectedRequest['respond'] = { status: 200, body: fixture(roomTypesFixture) },
	): ExpectedRequest => ({ method: 'GET', path: '/v2/room-types', respond });

	const create = (additionalFields: Record<string, unknown>, requests: ExpectedRequest[] = []) =>
		run('create', { displayName: 'Room', additionalFields }, requests);

	it('reads the room types, then sends the maxima of the chosen type with 0 video tiles per page', async () => {
		const output = await create({ planRoomType: ' Advisory ' }, [
			roomTypesRequest(),
			{
				method: 'POST',
				path: '/v2/rooms',
				body: {
					displayName: 'Room',
					type: 'room',
					waitingRoomEnabled: false,
					quotas: { activeParticipants: 10, spectatorOnlyParticipants: 0, maxVideoTilesPerPage: 0 },
				},
				respond: { status: 201, body: { id: ROOM_ID } },
			},
			roomRead(),
		]);
		expect(output).toEqual([mapRoom(room())]);
	});

	it('matches the name in another case', async () => {
		await create({ planRoomType: 'WEBINAR' }, [
			roomTypesRequest(),
			{
				method: 'POST',
				path: '/v2/rooms',
				body: {
					displayName: 'Room',
					type: 'room',
					waitingRoomEnabled: false,
					quotas: {
						activeParticipants: 50,
						spectatorOnlyParticipants: 450,
						maxVideoTilesPerPage: 0,
					},
				},
				respond: { status: 201, body: { id: ROOM_ID } },
			},
			roomRead(),
		]);
	});

	it('refuses an unknown room type after the read and before the create', async () => {
		const error = await errorOf(create({ planRoomType: 'Townhall' }, [roomTypesRequest()]));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(
			'Your alfaview plan has no room type named Townhall. Choose one from the list.',
		);
	});

	it('refuses a room type without limits before the create', async () => {
		const error = await errorOf(
			create({ planRoomType: 'Advisory' }, [
				roomTypesRequest({
					status: 200,
					body: [{ name: 'Advisory', maxActiveParticipants: 10, total: 1, used: 0 }],
				}),
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe('alfaview did not return the limits of the room type Advisory.');
	});

	it.each([
		[{ activeParticipants: 10 }],
		[{ spectatorOnlyParticipants: '0' }],
		[{ activeParticipants: 10, spectatorOnlyParticipants: 0, maxVideoTilesPerPage: 9 }],
	])('refuses %p together with a room type of the plan, before any request', async (quotas) => {
		const error = await errorOf(create({ planRoomType: 'Advisory', ...quotas }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(
			'Choose Plan Room Type or set Active Participants Quota and Spectator Quota, not both.',
		);
	});

	it('refuses Video Tiles per Page together with a room type of the plan, before any request', async () => {
		const error = await errorOf(create({ planRoomType: 'Advisory', maxVideoTilesPerPage: 9 }));
		expect(error.message).toBe('Leave Video Tiles per Page empty when you choose Plan Room Type.');
	});

	it('refuses a department with a waiting room before reading the room types', async () => {
		const error = await errorOf(
			run('create', {
				displayName: 'Sales',
				type: 'department',
				waitingRoomEnabled: true,
				additionalFields: { planRoomType: 'Advisory' },
			}),
		);
		expect(error.message).toMatch(/^Departments cannot have a waiting room\./);
	});

	it('shows an error of the room type read with the general mapping, before the create', async () => {
		const error = await errorOf(
			create({ planRoomType: 'Advisory' }, [roomTypesRequest({ status: 403, body: problem403 })]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ httpCode: '403' });
		expect(error.message).toMatch(/^The API key's user is not allowed to do this/);
	});
});

describe('Room > Delete', () => {
	it('deletes the room and outputs the delete result', async () => {
		const output = await run('delete', { roomId: locator(ROOM_ID) }, [
			{ method: 'DELETE', path: ROOM_PATH, respond: { status: 204 } },
		]);
		expect(output).toEqual([{ id: ROOM_ID, deleted: true }]);
	});

	it('sends an ID of the ID mode in lowercase and encoded, and outputs it as entered', async () => {
		expect(
			await run('delete', { roomId: locator(` ${ROOM_ID.toUpperCase()} `, 'id') }, [
				{ method: 'DELETE', path: ROOM_PATH, respond: { status: 204 } },
			]),
		).toEqual([{ id: ROOM_ID.toUpperCase(), deleted: true }]);
		expect(
			await run('delete', { roomId: locator('a/b', 'id') }, [
				{ method: 'DELETE', path: '/v2/rooms/a%2Fb', respond: { status: 204 } },
			]),
		).toEqual([{ id: 'a/b', deleted: true }]);
	});

	it('shows a permission error', async () => {
		const error = await errorOf(
			run('delete', { roomId: locator(ROOM_ID) }, [
				{ method: 'DELETE', path: ROOM_PATH, respond: { status: 403, body: problem403 } },
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message:
				"The API key's user is not allowed to do this (missing room join permissions). Give that user the needed room or user permission.",
			httpCode: '403',
		});
	});

	it('requires a room before any request', async () => {
		const error = await errorOf(run('delete', { roomId: locator('') }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('Room is required.');
	});
});

describe('Room > Get', () => {
	it('reads the room', async () => {
		const output = await run('get', { roomId: locator(ROOM_ID) }, [roomRead()]);
		expect(output).toEqual([mapRoom(room())]);
		expect(Object.keys(output[0])).toEqual(ROOM_KEYS);
	});

	it('fails with the not-found error for a room that alfaview does not find', async () => {
		const error = await errorOf(
			run('get', { roomId: locator(ROOM_ID) }, [roomRead({ status: 404, body: problem404 })]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the room. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});

	it('requires a room before any request', async () => {
		expect((await errorOf(run('get', {}))).message).toBe('Room is required.');
	});
});

describe('Room > Get Many', () => {
	const getMany = (parameters: Record<string, unknown>, requests: ExpectedRequest[]) =>
		run('getAll', parameters, requests);

	const names = (outputs: { displayName?: unknown }[]) =>
		outputs.map((output) => output.displayName);

	it('without Room Name and with Return All, reads every page in the order of the API', async () => {
		const outputs = await getMany({ returnAll: true }, [
			...roomPages('room', [[roomNamed('r1', 'Webinar')], [roomNamed('r2', 'Advisory')]]),
		]);
		expect(names(outputs)).toEqual(['Webinar', 'Advisory']);
		expect(outputs[0]).toEqual(mapRoom(roomNamed('r1', 'Webinar')));
	});

	it('without Room Name, stops reading at the limit', async () => {
		const first = [roomNamed('r1', 'C'), roomNamed('r2', 'A'), roomNamed('r3', 'B')];
		const [page] = roomPages('room', [first, [roomNamed('r4', 'D')]]);
		const outputs = await getMany({ returnAll: false, limit: 2 }, [page]);
		expect(names(outputs)).toEqual(['C', 'A']);
	});

	it.each([[{}], [{ limit: '' }]])('uses the limit 50 for %p', async (parameters) => {
		const many = Array.from({ length: 60 }, (_, index) => roomNamed(`r${index}`, `Room ${index}`));
		const outputs = await getMany(parameters, roomPages('room', [many]));
		expect(outputs).toHaveLength(50);
	});

	it('with Room Name, returns exact matches first, then names that contain it, case-insensitive', async () => {
		const outputs = await getMany(
			{ returnAll: true, filters: { displayName: ' Advisory Room ' } },
			roomPages('room', [
				[roomNamed('r1', 'Advisory Room Ben'), roomNamed('r2', 'advisory room')],
				[
					roomNamed('r3', 'Webinar Room'),
					roomNamed('r4', 'ADVISORY ROOM'),
					roomNamed('r5', 'Old Advisory Room Anna'),
				],
			]),
		);
		expect(names(outputs)).toEqual([
			'advisory room',
			'ADVISORY ROOM',
			'Advisory Room Ben',
			'Old Advisory Room Anna',
		]);
	});

	it('orders rooms with the same name by ID', async () => {
		const outputs = await getMany(
			{ filters: { displayName: 'team' } },
			roomPages('room', [[roomNamed('r-b', 'Team'), roomNamed('r-a', 'team')]]),
		);
		expect(outputs.map((output) => output.id)).toEqual(['r-a', 'r-b']);
	});

	it('with Room Name, leaves out rooms without a name', async () => {
		const outputs = await getMany(
			{ filters: { displayName: 'team' } },
			roomPages('room', [
				[room({ id: 'r-unnamed', displayName: undefined }), roomNamed('r-a', 'Team')],
			]),
		);
		expect(outputs.map((output) => output.id)).toEqual(['r-a']);
	});

	it('with Room Name, reads every page and applies the limit after the sort', async () => {
		const many = Array.from({ length: 15 }, (_, index) =>
			roomNamed(
				`r${String(14 - index).padStart(2, '0')}`,
				`Room ${String(14 - index).padStart(2, '0')}`,
			),
		);
		const outputs = await getMany(
			{ limit: 10, filters: { displayName: 'room' } },
			roomPages('room', [many.slice(0, 8), many.slice(8)]),
		);
		expect(outputs).toHaveLength(10);
		expect(names(outputs)[0]).toBe('Room 00');
		expect(names(outputs)[9]).toBe('Room 09');
	});

	it('gives no item when nothing matches', async () => {
		expect(
			await getMany(
				{ filters: { displayName: 'Advisory' } },
				roomPages('room', [[roomNamed('r1', 'Webinar Room')]]),
			),
		).toEqual([]);
	});

	it('searches departments when Room or Department is Department', async () => {
		const outputs = await getMany(
			{ filters: { displayName: 'sales', roomType: 'department' } },
			roomPages('department', [[roomNamed('d1', 'Sales')]]),
		);
		expect(outputs.map((output) => output.id)).toEqual(['d1']);
	});

	it.each([
		[{ filters: { roomType: 'meeting' } }, 'Room or Department must be Room or Department.'],
		[{ filters: { displayName: ['a'] } }, 'Room Name must be text.'],
		[{ limit: 0 }, 'Limit must be 1 or more.'],
		[{ returnAll: 'maybe' }, 'Return All must be true or false.'],
	])('refuses %p before any request', async (parameters, message) => {
		const error = await errorOf(getMany(parameters, []));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it('shows alfaview errors', async () => {
		const error = await errorOf(
			getMany({}, [
				{
					method: 'GET',
					path: '/v2/rooms',
					qs: { roomTypes: 'room', limit: '50' },
					respond: {
						status: 422,
						body: { title: 'Unprocessable Entity', status: 422, detail: 'invalid page token' },
					},
				},
			]),
		);
		expect(error).toMatchObject({
			message: 'alfaview could not process the input: invalid page token.',
			httpCode: '422',
		});
	});
});

describe('Room > Update', () => {
	const updateRequests = (body: object): ExpectedRequest[] => [
		{ method: 'PATCH', path: ROOM_PATH, body, respond: { status: 204 } },
		roomRead(),
	];

	it('sends only the fields that are set, then reads the room back', async () => {
		const output = await run(
			'update',
			{
				roomId: locator(ROOM_ID),
				updateFields: {
					displayName: '',
					waitingRoomEnabled: 'no',
					waitingRoomWelcomeNote: 'Please wait.',
				},
			},
			updateRequests({ waitingRoomWelcomeNote: 'Please wait.', waitingRoomEnabled: false }),
		);
		expect(output).toEqual([mapRoom(room())]);
	});

	it('sends every field when all are set', async () => {
		await run(
			'update',
			{
				roomId: locator(` ${ROOM_ID} `, 'id'),
				updateFields: {
					displayName: 'Advisory Room Anna',
					waitingRoomEnabled: true,
					waitingRoomWelcomeNote: 'Welcome.',
					passcodeRequired: 'true',
				},
			},
			updateRequests({
				displayName: 'Advisory Room Anna',
				waitingRoomEnabled: true,
				waitingRoomWelcomeNote: 'Welcome.',
				passcodeRequired: true,
			}),
		);
	});

	it.each([[{}], [{ displayName: '  ' }]])(
		'refuses the Update Fields %p before any request: no field to change',
		async (updateFields) => {
			const error = await errorOf(run('update', { roomId: locator(ROOM_ID), updateFields }));
			expect(error).toBeInstanceOf(NodeOperationError);
			expect(error.message).toBe('Choose at least one field to change.');
		},
	);

	it('requires a room before the fields', async () => {
		const error = await errorOf(run('update', { updateFields: { displayName: 'New name' } }));
		expect(error.message).toBe('Room is required.');
	});

	it('names the room when alfaview cannot find it', async () => {
		const error = await errorOf(
			run('update', { roomId: locator(ROOM_ID), updateFields: { displayName: 'New name' } }, [
				{
					method: 'PATCH',
					path: ROOM_PATH,
					body: { displayName: 'New name' },
					respond: { status: 404, body: problem404 },
				},
			]),
		);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the room. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});
});
