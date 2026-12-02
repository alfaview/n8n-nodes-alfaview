// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem401 from '../fixtures/core/problem-401.json';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem500 from '../fixtures/core/problem-500.json';
import {
	createdButNotReadMessage,
	NOT_FOUND_MESSAGE,
	PAST_VALID_UNTIL_MESSAGE,
	UNCERTAIN_CREATE_MESSAGE,
} from '../../nodes/Alfaview/resources/groupLink';
import { executeContext } from '../helpers/context';
import { unrecognizedDateTime } from '../helpers/errors';
import {
	GROUP_LINK_ID,
	groupLink,
	GUEST_GROUP_ID,
	linkPages,
	nameRequests,
	OTHER_ROOM_ID,
	permissionGroupsRequest,
	ROOM_ID,
	ROOM_NAME,
	roomRequest,
	SPECTATOR_GROUP_ID,
} from '../helpers/links';
import { errorOf, execute, locator, runNode } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';

const NOW = Date.parse('2026-09-25T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const LINK_PATH = `/v2/group-links/${GROUP_LINK_ID}`;
const ROOM_LINKS_PATH = `/v2/rooms/${ROOM_ID}/group-links`;

/**
 * The Group Link output of the group link fixture, with the names of the room and the group and
 * the local times in Europe/Berlin.
 */
const GROUP_LINK_OUTPUT = {
	id: GROUP_LINK_ID,
	roomId: ROOM_ID,
	roomName: ROOM_NAME,
	description: 'Open house',
	joinUrl: `https://app.alfaview.com/#/join/0123456789ABCDEFGHIJKLMNOP/${ROOM_ID}/Pq4wE6rT8yU0iO2pA3sD5fG7hJ9kL1zX`,
	permissionGroupId: GUEST_GROUP_ID,
	permissionGroupName: 'Guest',
	validFrom: '2026-10-07T08:45:00.000Z',
	validFromLocal: '2026-10-07 10:45 Europe/Berlin',
	validUntil: '2026-10-07T10:15:00.000Z',
	validUntilLocal: '2026-10-07 12:15 Europe/Berlin',
	dialInAllowed: false,
	dialInCode: null,
	origin: 'Zapier',
	createdAt: '2026-09-25T10:00:00.000Z',
	createdBy: '6c1d9e4f-2a7b-5c3d-9e8f-0a1b2c3d4e5f',
};

/** The local times of the group link fixture in New York, the other zone of these tests. */
const NEW_YORK_TIMES = {
	validFromLocal: '2026-10-07 04:45 America/New_York',
	validUntilLocal: '2026-10-07 06:15 America/New_York',
};

const run = (
	operation: string,
	parameters: Record<string, unknown>,
	requests: ExpectedRequest[] = [],
	timezone?: string,
) =>
	runNode({ parameters: { resource: 'groupLink', operation, ...parameters }, requests, timezone });

const linkRead = (
	respond: ExpectedRequest['respond'] = { status: 200, body: groupLink() },
): ExpectedRequest => ({ method: 'GET', path: LINK_PATH, respond });

const ids = (outputs: { id?: unknown }[]) => outputs.map((output) => output.id);

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('Group Link > Create', () => {
	const REQUIRED = {
		roomId: locator(ROOM_ID),
		description: 'Open house',
		permissionGroupId: GUEST_GROUP_ID,
	};

	const DEFAULT_BODY = {
		create: [
			{ description: 'Open house', permissionGroupId: GUEST_GROUP_ID, dialInAllowed: false },
		],
		origin: 'n8n',
	};

	const post = (body: object, respond: ExpectedRequest['respond']): ExpectedRequest => ({
		method: 'POST',
		path: ROOM_LINKS_PATH,
		body,
		respond,
	});

	const saved = (body: object = DEFAULT_BODY) =>
		post(body, { status: 201, body: [{ id: GROUP_LINK_ID }] });

	it('creates one group link with the defaults (no dial-in, origin n8n) and reads it back', async () => {
		const output = await run('create', REQUIRED, [saved(), linkRead(), ...nameRequests()]);
		expect(output).toEqual([GROUP_LINK_OUTPUT]);
		expect(Object.keys(output[0])).toEqual(Object.keys(GROUP_LINK_OUTPUT));
	});

	it('sends the validity in UTC, dial-in and the origin', async () => {
		await run(
			'create',
			{
				...REQUIRED,
				description: ' Open house ',
				additionalFields: {
					validFrom: '2026-10-07T10:45:00+02:00',
					validUntil: '2026-10-07 12:15',
					dialInAllowed: 'yes',
					origin: 'Open house 2026-10-07',
				},
			},
			[
				saved({
					create: [
						{
							description: 'Open house',
							permissionGroupId: GUEST_GROUP_ID,
							dialInAllowed: true,
							validFrom: '2026-10-07T08:45:00.000Z',
							validUntil: '2026-10-07T10:15:00.000Z',
						},
					],
					origin: 'Open house 2026-10-07',
				}),
				linkRead(),
				...nameRequests(),
			],
		);
	});

	it('reads a local validity in the time zone of the workflow and shows the output in it', async () => {
		const [output] = await run(
			'create',
			{
				...REQUIRED,
				additionalFields: { validFrom: '07.10.2026 04:45', validUntil: '2026-10-07 06:15' },
			},
			[
				saved({
					create: [
						{
							description: 'Open house',
							permissionGroupId: GUEST_GROUP_ID,
							dialInAllowed: false,
							validFrom: '2026-10-07T08:45:00.000Z',
							validUntil: '2026-10-07T10:15:00.000Z',
						},
					],
					origin: 'n8n',
				}),
				linkRead(),
				...nameRequests(),
			],
			'America/New_York',
		);
		expect(output).toMatchObject(NEW_YORK_TIMES);
	});

	it.each([
		['roomId', locator(''), 'Room'],
		['description', '', 'Description'],
		['permissionGroupId', ' ', 'Permission Group'],
	])('requires %s before any request', async (name, value, label) => {
		const error = await errorOf(run('create', { ...REQUIRED, [name]: value }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(`${label} is required.`);
	});

	it('refuses a Valid Until in the past, one before Valid From, and a long origin', async () => {
		const past = await errorOf(
			run('create', { ...REQUIRED, additionalFields: { validUntil: '2026-09-25T11:00:00Z' } }),
		);
		expect(past.message).toBe(PAST_VALID_UNTIL_MESSAGE);
		expect(PAST_VALID_UNTIL_MESSAGE).toBe(
			'Valid Until is in the past, so nobody could join with this link. Check the event time.',
		);
		const reversed = await errorOf(
			run('create', {
				...REQUIRED,
				additionalFields: { validFrom: '2026-10-07T12:00:00Z', validUntil: '2026-10-07T10:00:00Z' },
			}),
		);
		expect(reversed.message).toBe('Valid Until must be after Valid From.');
		const tooLong = await errorOf(
			run('create', { ...REQUIRED, additionalFields: { origin: 'x'.repeat(257) } }),
		);
		expect(tooLong.message).toBe('Origin must be at most 256 characters.');
	});

	it.each([500, 504])(
		'warns that the link may have been saved when alfaview answers %i',
		async (status) => {
			const error = await errorOf(
				run('create', REQUIRED, [post(DEFAULT_BODY, { status, body: problem500 })]),
			);
			expect(error).toBeInstanceOf(NodeApiError);
			expect(error).toMatchObject({ message: UNCERTAIN_CREATE_MESSAGE, httpCode: String(status) });
			expect(UNCERTAIN_CREATE_MESSAGE).toBe(
				"alfaview reported an error while saving the group link. The link may still have been created. Check the room's group links before you retry this execution.",
			);
		},
	);

	it('returns the link with null names when the name lookups fail after the create', async () => {
		const output = await run('create', REQUIRED, [
			saved(),
			linkRead(),
			{ ...permissionGroupsRequest(), respond: { status: 503, body: problem500 } },
			{ ...roomRequest(), respond: { status: 401, body: problem401 } },
		]);
		expect(output).toEqual([{ ...GROUP_LINK_OUTPUT, roomName: null, permissionGroupName: null }]);
	});

	it.each([503, 401])(
		'names the saved link and warns against a retry when reading it back gives %i',
		async (status) => {
			const error = await errorOf(
				run('create', REQUIRED, [saved(), linkRead({ status, body: { title: 'x', status } })]),
			);
			expect(error).toBeInstanceOf(NodeApiError);
			expect(error.message).toBe(createdButNotReadMessage(GROUP_LINK_ID));
			expect(error.message).toBe(
				`alfaview created the group link ${GROUP_LINK_ID}, but reading it back failed. Do not retry this execution: a retry creates a second group link. The link is in the room's group links in alfaview.`,
			);
		},
	);

	it('shows the alfaview error for a permission group it does not know', async () => {
		const error = await errorOf(
			run('create', REQUIRED, [
				post(DEFAULT_BODY, {
					status: 422,
					body: {
						title: 'Unprocessable Entity',
						status: 422,
						detail: 'permissionGroupID not found',
					},
				}),
			]),
		);
		expect(error.message).toBe(
			'alfaview could not process the input: permissionGroupID not found.',
		);
	});

	it('fails when alfaview returns no ID', async () => {
		const error = await errorOf(
			run('create', REQUIRED, [post(DEFAULT_BODY, { status: 201, body: [{}] })]),
		);
		expect(error.message).toBe('alfaview did not return the ID of the new group link.');
	});

	it('reads the names once for two input items', async () => {
		const ctx = executeContext({
			items: [{}, {}],
			parameters: { resource: 'groupLink', operation: 'create', ...REQUIRED },
			requests: [saved(), linkRead(), ...nameRequests(), saved(), linkRead()],
		});
		const items = await execute(ctx);
		expect(items.map((item) => item.json)).toEqual([GROUP_LINK_OUTPUT, GROUP_LINK_OUTPUT]);
	});
});

describe('Group Link > Delete', () => {
	const DELETE_PATH = `${ROOM_LINKS_PATH}/${GROUP_LINK_ID}`;

	const remove = (parameters: Record<string, unknown>, requests: ExpectedRequest[] = []) =>
		run(
			'delete',
			{ roomId: locator(ROOM_ID), groupLinkId: locator(GROUP_LINK_ID), ...parameters },
			requests,
		);

	it('reads the link for its room, then deletes it there', async () => {
		expect(
			await remove({}, [
				linkRead(),
				{ method: 'DELETE', path: DELETE_PATH, respond: { status: 204 } },
			]),
		).toEqual([{ id: GROUP_LINK_ID, deleted: true }]);
	});

	it('fails without a delete when alfaview answers 404', async () => {
		const error = await errorOf(remove({}, [linkRead({ status: 404, body: problem404 })]));
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ message: NOT_FOUND_MESSAGE, httpCode: '404' });
		expect(NOT_FOUND_MESSAGE).toBe(
			"alfaview could not find the group link, so this operation deleted nothing. The link is already deleted, or this credential cannot see it: in a meeting room, only the meeting's creator can see its group links.",
		);
	});

	it('refuses a link of another room than the chosen one, without deleting it', async () => {
		const error = await errorOf(remove({ roomId: locator(OTHER_ROOM_ID) }, [linkRead()]));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('This group link belongs to another room.');
	});

	it.each([
		[{ roomId: locator('') }, 'Room is required.'],
		[{ groupLinkId: locator(' ', 'id') }, 'Group Link is required.'],
	])('requires %p before any request', async (parameters, message) => {
		expect((await errorOf(remove(parameters))).message).toBe(message);
	});
});

describe('Group Link > Get', () => {
	it('reads the link with its names, without reading the Room field', async () => {
		const output = await run(
			'get',
			{ roomId: locator('not-read'), groupLinkId: locator(GROUP_LINK_ID) },
			[linkRead(), ...nameRequests()],
		);
		expect(output).toEqual([GROUP_LINK_OUTPUT]);
	});

	it('shows the validity in the time zone of the workflow', async () => {
		const [output] = await run(
			'get',
			{ groupLinkId: locator(GROUP_LINK_ID) },
			[linkRead(), ...nameRequests()],
			'America/New_York',
		);
		expect(output).toMatchObject(NEW_YORK_TIMES);
	});

	it('fails with the not-found error for a link that alfaview does not find', async () => {
		const error = await errorOf(
			run('get', { groupLinkId: locator(GROUP_LINK_ID) }, [
				linkRead({ status: 404, body: problem404 }),
			]),
		);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the group link. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});

	it('requires a group link before any request', async () => {
		expect((await errorOf(run('get', {}))).message).toBe('Group Link is required.');
	});
});

describe('Group Link > Get Many', () => {
	const created = (id: string, ageDays: number, overrides: Parameters<typeof groupLink>[0] = {}) =>
		groupLink({ id, createdAt: new Date(NOW - ageDays * DAY).toISOString(), ...overrides });

	const getMany = (
		parameters: Record<string, unknown>,
		requests: ExpectedRequest[],
		timezone?: string,
	) => run('getAll', { roomId: locator(ROOM_ID), ...parameters }, requests, timezone);

	it('shows the validity of the links in the time zone of the workflow', async () => {
		const [output] = await getMany(
			{},
			[...linkPages(ROOM_LINKS_PATH, [[created('one', 1)]]), ...nameRequests()],
			'America/New_York',
		);
		expect(output).toMatchObject(NEW_YORK_TIMES);
	});

	it('reads every page of the room and returns every group link, newest first, with names', async () => {
		const output = await getMany({ returnAll: true }, [
			...linkPages(ROOM_LINKS_PATH, [
				[created('old', 10), created('two-days', 2)],
				[created('one-day', 1)],
			]),
			...nameRequests(),
		]);
		expect(ids(output)).toEqual(['one-day', 'two-days', 'old']);
		expect(output[1]).toEqual({
			...GROUP_LINK_OUTPUT,
			id: 'two-days',
			createdAt: new Date(NOW - 2 * DAY).toISOString(),
		});
	});

	it('filters by origin, in any case, and searches all rooms without a room', async () => {
		const output = await getMany({ roomId: locator(''), filters: { originContains: 'WEBINAR' } }, [
			...linkPages('/v2/group-links', [
				[
					created('webinar', 1, { origin: 'Webinar 2026-10-07', roomId: OTHER_ROOM_ID }),
					created('other', 1, { origin: 'n8n' }),
				],
			]),
			...nameRequests([OTHER_ROOM_ID]),
		]);
		expect(output.map((entry) => [entry.id, entry.roomName])).toEqual([
			['webinar', `Room ${OTHER_ROOM_ID}`],
		]);
	});

	it('applies the limit after the sort', async () => {
		const output = await getMany({ limit: 1 }, [
			...linkPages(ROOM_LINKS_PATH, [[created('old', 3), created('new', 1)]]),
			...nameRequests(),
		]);
		expect(ids(output)).toEqual(['new']);
	});

	it.each([403, 404])(
		'explains the missing user permissions for %i without a room',
		async (status) => {
			const error = await errorOf(
				getMany({ roomId: locator('') }, [
					{
						method: 'GET',
						path: '/v2/group-links',
						qs: { limit: '500' },
						respond: { status, body: { title: 'x', status } },
					},
				]),
			);
			expect(error).toBeInstanceOf(NodeOperationError);
			expect(error.message).toBe(
				'Searching all rooms needs the user permissions List Rooms and Room Admin. Choose a room instead.',
			);
		},
	);

	it('asks to choose a room when the company-wide list is too long', async () => {
		const error = await errorOf(
			getMany(
				{ roomId: locator('') },
				linkPages(
					'/v2/group-links',
					Array.from({ length: 51 }, (_, index) => [created(`g-${index}`, 1)]),
				),
			),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(
			'alfaview returned more than 50 pages of group links. Choose a room.',
		);
	});

	it('gives no item when alfaview does not find the chosen room, and shows a missing permission there', async () => {
		const listRequest = (status: number, body: unknown): ExpectedRequest => ({
			method: 'GET',
			path: ROOM_LINKS_PATH,
			qs: { limit: '500' },
			respond: { status, body },
		});
		expect(await getMany({}, [listRequest(404, problem404)])).toEqual([]);
		const error = await errorOf(getMany({}, [listRequest(403, problem403)]));
		expect(error).toMatchObject({ httpCode: '403' });
	});

	it('gives no item and reads no names when nothing matches', async () => {
		expect(
			await getMany(
				{ filters: { originContains: 'webinar' } },
				linkPages(ROOM_LINKS_PATH, [[created('one', 1)]]),
			),
		).toEqual([]);
	});
});

describe('Group Link > Update', () => {
	const update = (
		updateFields: Record<string, unknown>,
		requests: ExpectedRequest[] = [],
		extra = {},
		timezone?: string,
	) =>
		run(
			'update',
			{ roomId: locator(ROOM_ID), groupLinkId: locator(GROUP_LINK_ID), updateFields, ...extra },
			requests,
			timezone,
		);

	/** Returns the update with exactly `body`, the read back and the name reads. */
	const updateRequests = (body: object, updated = groupLink()): ExpectedRequest[] => [
		{ method: 'PATCH', path: LINK_PATH, body, respond: { status: 204 } },
		linkRead({ status: 200, body: updated }),
		...nameRequests(),
	];

	it('reads a local validity in the time zone of the workflow and shows the output in it', async () => {
		const [output] = await update(
			{ validFrom: '2026-10-07 04:45', validUntil: '07.10.2026 06:15' },
			updateRequests({
				validFrom: '2026-10-07T08:45:00.000Z',
				validUntil: '2026-10-07T10:15:00.000Z',
			}),
			{},
			'America/New_York',
		);
		expect(output).toMatchObject(NEW_YORK_TIMES);
	});

	it('sends only the set fields, then reads the link back with its names', async () => {
		const changed = groupLink({
			description: 'Open house (moved)',
			validUntil: '2026-10-08T10:15:00Z',
		});
		const output = await update(
			{
				description: ' Open house (moved) ',
				validFrom: '',
				validUntil: '2026-10-08T12:15:00+02:00',
				permissionGroupId: null,
			},
			updateRequests(
				{ description: 'Open house (moved)', validUntil: '2026-10-08T10:15:00.000Z' },
				changed,
			),
		);
		expect(output).toEqual([
			{
				...GROUP_LINK_OUTPUT,
				description: 'Open house (moved)',
				validUntil: '2026-10-08T10:15:00.000Z',
				validUntilLocal: '2026-10-08 12:15 Europe/Berlin',
			},
		]);
	});

	it('sends every field that is set, with times in UTC', async () => {
		await update(
			{
				description: 'Webinar',
				validFrom: '2026-10-07T10:45:00+02:00',
				validUntil: '2026-10-07T12:15:00+02:00',
				permissionGroupId: SPECTATOR_GROUP_ID,
				dialInAllowed: 'no',
			},
			updateRequests({
				description: 'Webinar',
				validFrom: '2026-10-07T08:45:00.000Z',
				validUntil: '2026-10-07T10:15:00.000Z',
				permissionGroupId: SPECTATOR_GROUP_ID,
				dialInAllowed: false,
			}),
		);
	});

	it('ignores the Room field, which only feeds the list of the Group Link field', async () => {
		await update({ dialInAllowed: true }, updateRequests({ dialInAllowed: true }), {
			roomId: locator('not-read'),
		});
	});

	it.each([
		[{ description: '  ', dialInAllowed: '' }, 'Choose at least one field to change.'],
		[{ validFrom: 'tomorrow' }, unrecognizedDateTime('Valid From')],
		[
			{ validFrom: '05/10/2026 10:00' },
			'Valid From: 05/10/2026 is ambiguous. Use 05.10.2026 or 2026-10-05.',
		],
		[{ dialInAllowed: 'maybe' }, 'Allow Dial-In must be true or false.'],
	])('refuses %p before any request', async (updateFields, message) => {
		const error = await errorOf(update(updateFields));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it('requires a group link before the fields', async () => {
		const error = await errorOf(
			update({ description: 'Webinar' }, [], { groupLinkId: locator('') }),
		);
		expect(error.message).toBe('Group Link is required.');
	});

	it('returns the link with null names when the name lookups fail', async () => {
		const output = await update({ description: 'Webinar' }, [
			{
				method: 'PATCH',
				path: LINK_PATH,
				body: { description: 'Webinar' },
				respond: { status: 204 },
			},
			linkRead(),
			{ ...permissionGroupsRequest(), respond: { status: 503, body: problem500 } },
			{ ...roomRequest(), respond: { status: 404, body: problem404 } },
		]);
		expect(output).toEqual([{ ...GROUP_LINK_OUTPUT, roomName: null, permissionGroupName: null }]);
	});

	it('reports a group link that alfaview cannot find', async () => {
		const error = await errorOf(
			update({ description: 'Webinar' }, [
				{
					method: 'PATCH',
					path: LINK_PATH,
					body: { description: 'Webinar' },
					respond: { status: 404, body: problem404 },
				},
			]),
		);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the group link. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});

	it('fails normally when the read after the update fails, because a retry is safe', async () => {
		const error = await errorOf(
			update({ description: 'Webinar' }, [
				{
					method: 'PATCH',
					path: LINK_PATH,
					body: { description: 'Webinar' },
					respond: { status: 204 },
				},
				linkRead({ status: 503, body: problem500 }),
			]),
		);
		expect(error).toMatchObject({
			message: 'alfaview had a temporary problem (HTTP 503). Try again later.',
			httpCode: '503',
		});
	});
});
