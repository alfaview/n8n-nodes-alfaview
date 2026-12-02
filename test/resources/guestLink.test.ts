// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeApiError, NodeOperationError, type IHttpRequestOptions } from 'n8n-workflow';
import problem401 from '../fixtures/core/problem-401.json';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem422 from '../fixtures/core/problem-422.json';
import problem500 from '../fixtures/core/problem-500.json';
import {
	CLEANUP_PAGE_LIMIT,
	createdButNotReadMessage,
	DELETE_CONCURRENCY,
	deleteLinks,
	MEETING_ROOM_MESSAGE,
	MISSING_ORIGIN_MESSAGE,
	NOT_FOUND_MESSAGE,
	PAST_VALID_UNTIL_MESSAGE,
	UNCERTAIN_CREATE_MESSAGE,
} from '../../nodes/Alfaview/resources/guestLink';
import { executeContext } from '../helpers/context';
import { unrecognizedDateTime } from '../helpers/errors';
import {
	createdGuestLinks,
	GUEST_GROUP_ID,
	GUEST_LINK_ID,
	guestLink,
	linkPages,
	nameRequests,
	OTHER_ROOM_ID,
	permissionGroupsRequest,
	room,
	ROOM_ID,
	ROOM_NAME,
	roomRequest,
	SPECTATOR_GROUP_ID,
} from '../helpers/links';
import { errorOf, execute, locator, runNode } from '../helpers/node';
import { checkRequestContract, networkError, type ExpectedRequest } from '../helpers/requests';

const LINK_PATH = `/v2/guest-links/${GUEST_LINK_ID}`;
const ROOM_LINKS_PATH = `/v2/rooms/${ROOM_ID}/guest-links`;
const HOUR = 60 * 60 * 1000;

/**
 * The Guest Link output of the guest link fixture, with the names of the room and the group and
 * the local times in Europe/Berlin.
 */
const GUEST_LINK_OUTPUT = {
	id: GUEST_LINK_ID,
	roomId: ROOM_ID,
	roomName: ROOM_NAME,
	emailAddress: 'jane.doe@example.com',
	displayName: 'Jane Doe',
	joinUrl: `https://app.alfaview.com/#/join/0123456789ABCDEFGHIJKLMNOP/${ROOM_ID}/Hj7kL9zX2cV4bN6mQ8wE0rT1yU3iO5pA`,
	locale: 'de-DE',
	validFrom: '2026-10-07T08:45:00.000Z',
	validFromLocal: '2026-10-07 10:45 Europe/Berlin',
	validUntil: '2026-10-07T10:15:00.000Z',
	validUntilLocal: '2026-10-07 12:15 Europe/Berlin',
	permissionGroupId: GUEST_GROUP_ID,
	permissionGroupName: 'Guest',
	dialInAllowed: false,
	dialInCode: null,
	origin: 'Zapier',
	createdAt: '2026-09-25T10:00:00.000Z',
	createdBy: '6c1d9e4f-2a7b-5c3d-9e8f-0a1b2c3d4e5f',
};

/** The local times of the guest link fixture in New York, the other zone of these tests. */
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
	runNode({ parameters: { resource: 'guestLink', operation, ...parameters }, requests, timezone });

const linkRead = (
	respond: ExpectedRequest['respond'] = { status: 200, body: guestLink() },
	path = LINK_PATH,
): ExpectedRequest => ({ method: 'GET', path, respond });

const ids = (outputs: { id?: unknown }[]) => outputs.map((output) => output.id);

afterEach(() => {
	jest.useRealTimers();
});

describe('Guest Link > Create', () => {
	const NOW = Date.parse('2026-09-25T12:00:00.000Z');

	const REQUIRED = {
		roomId: locator(ROOM_ID),
		emailAddress: 'jane.doe@example.com',
		displayName: 'Jane Doe',
		locale: 'de-DE',
	};

	const defaultBody = (timezone = 'Europe/Berlin', origin = 'n8n') => ({
		create: [
			{
				emailAddress: 'jane.doe@example.com',
				displayName: 'Jane Doe',
				locale: 'de-DE',
				permissionGroupId: GUEST_GROUP_ID,
				dialInAllowed: false,
				sendEmail: false,
			},
		],
		origin,
		timezone,
	});

	const post = (body: object, respond: ExpectedRequest['respond']): ExpectedRequest => ({
		method: 'POST',
		path: ROOM_LINKS_PATH,
		body,
		respond,
	});

	/**
	 * Returns the create, answered with `answer`: by default the new link, as the API spec gives
	 * it.
	 */
	const saved = (body: object, answer: unknown[] = createdGuestLinks()) =>
		post(body, { status: 201, body: answer });

	/**
	 * Returns the group read for the Guest group, the create and the room name read. The create
	 * answer holds the new link, so the operation reads nothing back: the fake refuses every other
	 * request.
	 */
	const defaultRequests = (body: object): ExpectedRequest[] => [
		permissionGroupsRequest(),
		saved(body),
		roomRequest(),
	];

	/** Create answers without a join URL, so the operation reads the link back by its ID. */
	const WITHOUT_JOIN_URL: [string, unknown[]][] = [
		['only the ID', [{ id: GUEST_LINK_ID }]],
		['a blank join URL', [{ ...createdGuestLinks()[0], joinUrl: ' ' }]],
	];

	beforeEach(() => {
		jest.useFakeTimers({ now: NOW });
	});

	it('creates one link with the defaults (group Guest, no email, origin n8n, the workflow time zone) and takes it from the answer', async () => {
		const output = await run('create', REQUIRED, defaultRequests(defaultBody()));
		expect(output).toEqual([GUEST_LINK_OUTPUT]);
		expect(Object.keys(output[0])).toEqual(Object.keys(GUEST_LINK_OUTPUT));
	});

	it('sends no invitation email when an expression gives an empty text', async () => {
		await run('create', { ...REQUIRED, sendEmail: '' }, defaultRequests(defaultBody()));
	});

	it('sends every optional field in UTC, with text values converted and the time zone name fixed', async () => {
		await run(
			'create',
			{
				roomId: locator(` ${ROOM_ID} `, 'id'),
				emailAddress: ' jane.doe@example.com ',
				displayName: ' Jane Doe ',
				locale: 'EN-us',
				sendEmail: 'yes',
				additionalFields: {
					validFrom: '2026-10-07T10:45:00+02:00',
					validUntil: '2026-10-07T12:15:00+02:00',
					permissionGroupId: SPECTATOR_GROUP_ID,
					timezone: 'europe/vienna',
					origin: ' Webinar 2026-10-07 ',
					dialInAllowed: 'true',
				},
			},
			[
				saved({
					create: [
						{
							emailAddress: 'jane.doe@example.com',
							displayName: 'Jane Doe',
							locale: 'en-US',
							permissionGroupId: SPECTATOR_GROUP_ID,
							dialInAllowed: true,
							sendEmail: true,
							validFrom: '2026-10-07T08:45:00.000Z',
							validUntil: '2026-10-07T10:15:00.000Z',
						},
					],
					origin: 'Webinar 2026-10-07',
					timezone: 'Europe/Vienna',
				}),
				...nameRequests(),
			],
		);
	});

	it('uses the workflow time zone for the email and for dates without an offset', async () => {
		const body = defaultBody('America/New_York');
		await run(
			'create',
			{ ...REQUIRED, additionalFields: { validUntil: '2026-10-07 06:15' } },
			defaultRequests({
				...body,
				create: [{ ...body.create[0], validUntil: '2026-10-07T10:15:00.000Z' }],
			}),
			'America/New_York',
		);
	});

	it.each([
		['roomId', locator(''), 'Room'],
		['emailAddress', ' ', 'Email Address'],
		['displayName', '', 'Display Name'],
		['locale', ' ', 'Language'],
	])('requires %s before any request', async (name, value, label) => {
		const error = await errorOf(run('create', { ...REQUIRED, [name]: value }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(`${label} is required.`);
	});

	it('refuses a language other than German or English', async () => {
		const error = await errorOf(run('create', { ...REQUIRED, locale: 'fr-FR' }));
		expect(error.message).toBe('Language must be German (de-DE) or English (en-US).');
	});

	it('refuses a Valid Until in the past before any request, even when it is also before Valid From', async () => {
		const error = await errorOf(
			run('create', {
				...REQUIRED,
				additionalFields: { validFrom: '2026-09-25T13:00:00Z', validUntil: '2026-09-25T11:00:00Z' },
			}),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(PAST_VALID_UNTIL_MESSAGE);
		expect(PAST_VALID_UNTIL_MESSAGE).toBe(
			'Valid Until is in the past, so the guest could not join. Check the event time.',
		);
	});

	it('refuses a Valid Until before Valid From, then an Origin longer than 256 characters', async () => {
		const reversed = await errorOf(
			run('create', {
				...REQUIRED,
				additionalFields: {
					validFrom: '2026-10-07T12:00:00Z',
					validUntil: '2026-10-07T10:00:00Z',
					origin: 'x'.repeat(300),
				},
			}),
		);
		expect(reversed.message).toBe('Valid Until must be after Valid From.');

		const tooLong = await errorOf(
			run('create', { ...REQUIRED, additionalFields: { origin: 'x'.repeat(257) } }),
		);
		expect(tooLong.message).toBe('Origin must be at most 256 characters.');
	});

	it.each([
		[{ sendEmail: 'maybe' }, 'Send Invitation Email must be true or false.'],
		[
			{ additionalFields: { timezone: 'Mars/Base', validFrom: 'tomorrow' } },
			'Time Zone is not a valid time zone. Use a name such as Europe/Berlin.',
		],
		[{ additionalFields: { dialInAllowed: 'sometimes' } }, 'Allow Dial-In must be true or false.'],
		[{ additionalFields: { validFrom: 'tomorrow' } }, unrecognizedDateTime('Valid From')],
		[
			{ additionalFields: { validUntil: '2027-03-28 02:30' } },
			'Valid Until: 2027-03-28 02:30 does not exist in Europe/Berlin, because the clocks go forward at that time. Use a later time, or give the time with an offset.',
		],
		[{ additionalFields: { permissionGroupId: {} } }, 'Permission Group must be text.'],
	])('refuses %p before any request', async (parameters, message) => {
		const error = await errorOf(run('create', { ...REQUIRED, ...parameters }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	/** Returns the default body with Valid From and Valid Until, and `timezone` for the email. */
	const validityBody = (timezone: string, validFrom: string, validUntil: string) => {
		const body = defaultBody(timezone);
		return { ...body, create: [{ ...body.create[0], validFrom, validUntil }] };
	};

	it('reads Valid From and Valid Until in the Time Zone field, whatever the workflow has, sends it for the email and shows the output in it', async () => {
		const [output] = await run(
			'create',
			{
				...REQUIRED,
				additionalFields: {
					timezone: 'America/New_York',
					validFrom: '2026-10-07 04:45',
					validUntil: '07.10.2026 06:15',
				},
			},
			defaultRequests(
				validityBody('America/New_York', '2026-10-07T08:45:00.000Z', '2026-10-07T10:15:00.000Z'),
			),
			'Asia/Tokyo',
		);
		expect(output).toMatchObject(NEW_YORK_TIMES);
	});

	it('sends Local for the email as it is, and reads and shows the validity in the workflow zone', async () => {
		const [output] = await run(
			'create',
			{
				...REQUIRED,
				additionalFields: {
					timezone: 'Local',
					validFrom: '2026-10-07 04:45',
					validUntil: '2026-10-07 06:15',
				},
			},
			defaultRequests(
				validityBody('Local', '2026-10-07T08:45:00.000Z', '2026-10-07T10:15:00.000Z'),
			),
			'America/New_York',
		);
		expect(output).toMatchObject(NEW_YORK_TIMES);
	});

	it('reads and shows the validity in Europe/Berlin and sends it for the email when the workflow gives DEFAULT', async () => {
		const output = await run(
			'create',
			{
				...REQUIRED,
				additionalFields: { validFrom: '2026-10-07 10:45', validUntil: '2026-10-07 12:15' },
			},
			defaultRequests(
				validityBody('Europe/Berlin', '2026-10-07T08:45:00.000Z', '2026-10-07T10:15:00.000Z'),
			),
			'DEFAULT',
		);
		expect(output).toEqual([GUEST_LINK_OUTPUT]);
	});

	it('asks for a permission group when the company has no group named Guest', async () => {
		const error = await errorOf(
			run('create', REQUIRED, [
				{
					...permissionGroupsRequest(),
					respond: { status: 200, body: [{ id: SPECTATOR_GROUP_ID, name: 'Spectator' }] },
				},
			]),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('Choose a permission group. This company has no group named Guest.');
	});

	it.each([500, 503])(
		'warns that the link may have been saved when alfaview answers %i, and reads nothing back',
		async (status) => {
			const error = await errorOf(
				run('create', { ...REQUIRED, additionalFields: { permissionGroupId: GUEST_GROUP_ID } }, [
					post(defaultBody(), { status, body: problem500 }),
				]),
			);
			expect(error).toBeInstanceOf(NodeApiError);
			expect(error).toMatchObject({ message: UNCERTAIN_CREATE_MESSAGE, httpCode: String(status) });
			expect(UNCERTAIN_CREATE_MESSAGE).toBe(
				"alfaview reported an error while saving the guest link. The link may still have been created, and the invitation email may not have been sent. Check the room's guest links, or use Guest Link > Find or Create, before you retry this execution.",
			);
		},
	);

	describe('after alfaview saved the link', () => {
		const INPUT = { ...REQUIRED, additionalFields: { permissionGroupId: GUEST_GROUP_ID } };

		it('returns the link with null names when the name lookups fail, so nobody retries', async () => {
			const output = await run('create', INPUT, [
				saved(defaultBody()),
				{ ...permissionGroupsRequest(), respond: { status: 503, body: problem500 } },
				{ ...roomRequest(), respond: { status: 502, body: problem500 } },
			]);
			expect(output).toEqual([{ ...GUEST_LINK_OUTPUT, roomName: null, permissionGroupName: null }]);
		});

		it.each(WITHOUT_JOIN_URL)(
			'reads the link back when the create answer has %s',
			async (_case, answer) => {
				const output = await run('create', INPUT, [
					saved(defaultBody(), answer),
					linkRead(),
					...nameRequests(),
				]);
				expect(output).toEqual([GUEST_LINK_OUTPUT]);
			},
		);

		describe.each(WITHOUT_JOIN_URL)('when the create answer has %s', (_answerCase, answer) => {
			it.each([
				['503', { status: 503, body: problem500 }],
				['401', { status: 401, body: problem401 }],
				['429', { status: 429, body: '' }],
				['a network error', { networkError: 'socket hang up' }],
			] as [string, ExpectedRequest['respond']][])(
				'names the saved link and warns against a retry when reading it back gives %s',
				async (_case, respond) => {
					const error = await errorOf(
						run('create', INPUT, [saved(defaultBody(), answer), linkRead(respond)]),
					);
					expect(error).toBeInstanceOf(NodeApiError);
					expect(error.message).toBe(createdButNotReadMessage(GUEST_LINK_ID));
					expect(error.message).toBe(
						`alfaview created the guest link ${GUEST_LINK_ID}, but reading it back failed. Do not retry this execution: a retry creates a second guest link and can send a second invitation email. Use Guest Link > Get with this ID to get the join URL.`,
					);
				},
			);
		});
	});

	it('shows the alfaview validation error', async () => {
		const error = await errorOf(
			run('create', { ...REQUIRED, additionalFields: { permissionGroupId: GUEST_GROUP_ID } }, [
				post(defaultBody(), { status: 422, body: problem422 }),
			]),
		);
		expect(error).toMatchObject({ httpCode: '422' });
		expect(error.message).toContain(
			'create[0].emailAddress: expected string to be RFC 5322 email.',
		);
	});

	it('fails when alfaview returns no ID', async () => {
		const error = await errorOf(
			run('create', { ...REQUIRED, additionalFields: { permissionGroupId: GUEST_GROUP_ID } }, [
				post(defaultBody(), { status: 201, body: [] }),
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe('alfaview did not return the ID of the new guest link.');
	});

	it('reads the permission groups and the room name once for two input items', async () => {
		const ctx = executeContext({
			items: [{}, {}],
			parameters: { resource: 'guestLink', operation: 'create', ...REQUIRED },
			requests: [...defaultRequests(defaultBody()), saved(defaultBody())],
		});
		const items = await execute(ctx);
		expect(items.map((item) => item.json)).toEqual([GUEST_LINK_OUTPUT, GUEST_LINK_OUTPUT]);
		expect(items.map((item) => item.pairedItem)).toEqual([{ item: 0 }, { item: 1 }]);
	});
});

describe('Guest Link > Delete', () => {
	const DELETE_PATH = `${ROOM_LINKS_PATH}/${GUEST_LINK_ID}`;

	const remove = (parameters: Record<string, unknown>, requests: ExpectedRequest[] = []) =>
		run(
			'delete',
			{ roomId: locator(ROOM_ID), guestLinkId: locator(GUEST_LINK_ID), ...parameters },
			requests,
		);

	it('reads the link for its room, then deletes it there', async () => {
		expect(
			await remove({}, [
				linkRead(),
				{ method: 'DELETE', path: DELETE_PATH, respond: { status: 204 } },
			]),
		).toEqual([{ id: GUEST_LINK_ID, deleted: true }]);
	});

	it('deletes when the chosen room is the room of the link, in any case', async () => {
		await remove({ roomId: locator(ROOM_ID.toUpperCase(), 'id') }, [
			linkRead(),
			{ method: 'DELETE', path: DELETE_PATH, respond: { status: 204 } },
		]);
	});

	it('fails without a delete when alfaview answers 404, because a hidden link that still works answers 404 too', async () => {
		const error = await errorOf(remove({}, [linkRead({ status: 404, body: problem404 })]));
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ message: NOT_FOUND_MESSAGE, httpCode: '404' });
		expect(NOT_FOUND_MESSAGE).toBe(
			"alfaview could not find the guest link, so this operation deleted nothing. The link is already deleted, or this credential cannot see it: in a meeting room, only the meeting's creator can see its guest links.",
		);
	});

	it('refuses a link of another room than the chosen one, without deleting it', async () => {
		const error = await errorOf(remove({ roomId: locator(OTHER_ROOM_ID) }, [linkRead()]));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('This guest link belongs to another room.');
	});

	it('refuses a link without a room', async () => {
		const error = await errorOf(
			remove({}, [linkRead({ status: 200, body: guestLink({ roomId: undefined }) })]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe('alfaview did not return the room of the guest link.');
	});

	it('shows the alfaview error of the delete', async () => {
		const error = await errorOf(
			remove({}, [
				linkRead(),
				{ method: 'DELETE', path: DELETE_PATH, respond: { status: 403, body: problem403 } },
			]),
		);
		expect(error).toMatchObject({ httpCode: '403' });
	});

	it.each([
		[{ roomId: locator(' ') }, 'Room is required.'],
		[{ guestLinkId: locator('') }, 'Guest Link is required.'],
	])('requires %p before any request', async (parameters, message) => {
		const error = await errorOf(remove(parameters));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});
});

describe('Guest Link > Delete Expired', () => {
	const NOW = Date.parse('2026-09-25T12:00:00.000Z');
	const deletePath = (id: string) => `${ROOM_LINKS_PATH}/${id}`;
	const deleteRequest = (
		id: string,
		respond: ExpectedRequest['respond'] = { status: 204 },
	): ExpectedRequest => ({ method: 'DELETE', path: deletePath(id), respond });

	/**
	 * Returns a guest link whose Valid Until is `hoursAgo` hours before NOW (negative: in the
	 * future).
	 */
	const linkUntil = (id: string, hoursAgo: number, origin = 'Webinar 2026-09-20') =>
		guestLink({ id, origin, validUntil: new Date(NOW - hoursAgo * HOUR).toISOString() });

	const deleteExpired = (parameters: Record<string, unknown>, requests: ExpectedRequest[] = []) =>
		run('deleteExpired', { roomId: locator(ROOM_ID), ...parameters }, requests);

	beforeEach(() => {
		jest.useFakeTimers({ now: NOW });
	});

	it('deletes the links whose Valid Until is at least 48 hours ago and keeps the others', async () => {
		const output = await deleteExpired({}, [
			roomRequest(),
			...linkPages(ROOM_LINKS_PATH, [
				[linkUntil('expired-72h', 72), linkUntil('recent-47h', 47)],
				[
					linkUntil('expired-48h', 48),
					linkUntil('future', -24),
					guestLink({ id: 'unbounded', validUntil: '0001-01-01T00:00:00Z' }),
					guestLink({ id: 'no-validity', validUntil: undefined }),
				],
			]),
			deleteRequest('expired-72h'),
			deleteRequest('expired-48h'),
		]);
		expect(output).toEqual([
			{ roomId: ROOM_ID, roomName: ROOM_NAME, deletedCount: 2, allLinksRead: true },
		]);
	});

	it('uses the chosen hours and keeps links whose origin does not contain the filter', async () => {
		const [output] = await deleteExpired({ expiredAtLeastHours: '1', originContains: 'WEBINAR' }, [
			roomRequest(),
			...linkPages(ROOM_LINKS_PATH, [
				[
					linkUntil('webinar-2h', 2, 'Webinar 2026-09-25'),
					linkUntil('calendly-2h', 2, 'Booking bridge 0123456789abcdef'),
					linkUntil('webinar-half-hour', 0.5, 'Webinar 2026-09-25'),
				],
			]),
			deleteRequest('webinar-2h'),
		]);
		expect(output).toMatchObject({ deletedCount: 1, allLinksRead: true });
	});

	it('refuses meeting rooms before listing any link, because alfaview emails every guest there', async () => {
		const error = await errorOf(
			deleteExpired({}, [
				{ ...roomRequest(), respond: { status: 200, body: room(ROOM_ID, { type: 'meeting' }) } },
			]),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(MEETING_ROOM_MESSAGE);
		expect(MEETING_ROOM_MESSAGE).toBe(
			'Guest links in meeting rooms cannot be deleted in bulk, because alfaview emails every guest. Use Guest Link > Delete.',
		);
	});

	it.each([
		[0, 'Expired at Least (Hours) must be between 1 and 8760.'],
		[8761, 'Expired at Least (Hours) must be between 1 and 8760.'],
		['two', 'Expired at Least (Hours) must be a whole number.'],
	])('refuses %p hours before any request', async (hours, message) => {
		const error = await errorOf(deleteExpired({ expiredAtLeastHours: hours }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it('uses 48 hours when an expression gives an empty text', async () => {
		const [output] = await deleteExpired({ expiredAtLeastHours: '' }, [
			roomRequest(),
			...linkPages(ROOM_LINKS_PATH, [[linkUntil('recent-47h', 47)]]),
		]);
		expect(output).toMatchObject({ deletedCount: 0 });
	});

	it('requires a room before any request', async () => {
		const error = await errorOf(deleteExpired({ roomId: locator('') }));
		expect(error.message).toBe('Room is required.');
	});

	it('shows the not-found error for a room that does not exist', async () => {
		const error = await errorOf(
			deleteExpired({}, [{ ...roomRequest(), respond: { status: 404, body: problem404 } }]),
		);
		expect(error).toMatchObject({ httpCode: '404' });
	});

	it('keeps the limits of 20 pages per run and 5 deletes at a time', () => {
		expect(CLEANUP_PAGE_LIMIT).toBe(20);
		expect(DELETE_CONCURRENCY).toBe(5);
	});

	it(`reads at most ${CLEANUP_PAGE_LIMIT} pages per run and says that links are left to read`, async () => {
		const pages = Array.from({ length: CLEANUP_PAGE_LIMIT + 1 }, (_, index) => [
			linkUntil(`expired-${index}`, 100),
		]);
		// Page 21 is not requested: the list is cut after page 20, which announces a next page.
		const listed = linkPages(ROOM_LINKS_PATH, pages).slice(0, CLEANUP_PAGE_LIMIT);
		const output = await deleteExpired({}, [
			roomRequest(),
			...listed,
			...pages.slice(0, CLEANUP_PAGE_LIMIT).map(([link]) => deleteRequest(link.id)),
		]);
		expect(output).toEqual([
			{
				roomId: ROOM_ID,
				roomName: ROOM_NAME,
				deletedCount: CLEANUP_PAGE_LIMIT,
				allLinksRead: false,
			},
		]);
	});

	it(`says that every link was read when page ${CLEANUP_PAGE_LIMIT} is the last one`, async () => {
		const pages = Array.from({ length: CLEANUP_PAGE_LIMIT }, (_, index) => [
			linkUntil(`recent-${index}`, 1),
		]);
		const [output] = await deleteExpired({}, [roomRequest(), ...linkPages(ROOM_LINKS_PATH, pages)]);
		expect(output).toMatchObject({ deletedCount: 0, allLinksRead: true });
	});

	it('names the number of deleted links and keeps the status when a delete fails', async () => {
		const error = await errorOf(
			deleteExpired({}, [
				roomRequest(),
				...linkPages(ROOM_LINKS_PATH, [[linkUntil('expired-a', 72)]]),
				deleteRequest('expired-a', { status: 500, body: problem500 }),
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message:
				'alfaview had a temporary problem (HTTP 500). Try again later. 0 links were deleted before the error.',
			httpCode: '500',
		});
	});

	it('uses the singular for one deleted link', async () => {
		const error = await errorOf(
			deleteExpired({}, [
				roomRequest(),
				...linkPages(ROOM_LINKS_PATH, [[linkUntil('expired-a', 72), linkUntil('expired-b', 72)]]),
				deleteRequest('expired-a'),
				deleteRequest('expired-b', { status: 403, body: problem403 }),
			]),
		);
		expect(error.message).toBe(
			"The API key's user is not allowed to do this (missing room join permissions). Give that user the needed room or user permission. 1 link was deleted before the error.",
		);
		expect(error).toMatchObject({ httpCode: '403' });
	});

	it('adds the count also to an error without a status, such as a network error', async () => {
		const error = await errorOf(
			deleteExpired({}, [
				roomRequest(),
				...linkPages(ROOM_LINKS_PATH, [[linkUntil('expired-a', 72)]]),
				deleteRequest('expired-a', { networkError: 'socket hang up' }),
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe(
			`${networkError('socket hang up').message} 0 links were deleted before the error.`,
		);
	});
});

describe('deleteLinks', () => {
	type Pending = { url: string; resolve: () => void; reject: (error: unknown) => void };

	/**
	 * Returns an action node context whose requests the test answers by hand. Each request goes
	 * through the contract check against the API spec.
	 */
	function manualContext() {
		const ctx = executeContext();
		const pending: Pending[] = [];
		const urls: string[] = [];
		ctx.helpers.httpRequestWithAuthentication = jest.fn(
			(_credentialType: string, options: IHttpRequestOptions) =>
				new Promise((resolve, reject) => {
					checkRequestContract(options, ['authorization']);
					const url = options.url ?? '';
					urls.push(url);
					pending.push({
						url,
						resolve: () => resolve({ body: '', headers: {}, statusCode: 204, statusMessage: 'OK' }),
						reject,
					});
				}),
		) as unknown as typeof ctx.helpers.httpRequestWithAuthentication;
		return { ctx, pending, urls };
	}

	/** Lets every promise that can go on do so. */
	async function settle(): Promise<void> {
		for (let round = 0; round < 50; round += 1) await Promise.resolve();
	}

	const linkIds = (count: number) => Array.from({ length: count }, (_, index) => `link-${index}`);

	it(`keeps at most ${DELETE_CONCURRENCY} deletes in flight and deletes every link`, async () => {
		const { ctx, pending, urls } = manualContext();
		const done = deleteLinks(ctx, ROOM_ID, linkIds(12));

		let maxInFlight = 0;
		while (urls.length < 12 || pending.length > 0) {
			await settle();
			maxInFlight = Math.max(maxInFlight, pending.length);
			pending.shift()?.resolve();
		}
		expect(await done).toBe(12);
		expect(maxInFlight).toBe(DELETE_CONCURRENCY);
		expect(urls[0]).toBe(`https://apis.alfaview.com${ROOM_LINKS_PATH}/link-0`);
		expect(new Set(urls).size).toBe(12);
	});

	it('starts no delete after a failure and counts the deletes that finished', async () => {
		const { ctx, pending, urls } = manualContext();
		const done = deleteLinks(ctx, ROOM_ID, linkIds(8));
		await settle();
		expect(pending).toHaveLength(DELETE_CONCURRENCY);

		const [first, ...others] = pending.splice(0);
		first.reject(networkError('socket hang up'));
		for (const request of others) request.resolve();

		const error = await errorOf(done);
		expect(error.message).toMatch(/ 4 links were deleted before the error\.$/);
		expect(urls).toHaveLength(DELETE_CONCURRENCY);
	});

	it('reports the first failure when several deletes fail', async () => {
		const { ctx, pending } = manualContext();
		const done = deleteLinks(ctx, ROOM_ID, linkIds(5));
		await settle();

		const [first, second, ...others] = pending.splice(0);
		first.reject(networkError('socket hang up'));
		second.reject(networkError('connection reset'));
		for (const request of others) request.resolve();

		const error = await errorOf(done);
		expect(error.message).toBe(
			`${networkError('socket hang up').message} 3 links were deleted before the error.`,
		);
	});

	it('sends nothing for an empty list', async () => {
		const { ctx, urls } = manualContext();
		expect(await deleteLinks(ctx, ROOM_ID, [])).toBe(0);
		expect(urls).toEqual([]);
	});
});

describe('Guest Link > Find or Create', () => {
	const NOW = Date.parse('2026-10-07T09:00:00.000Z');
	const JANE = 'jane.doe@example.com';
	const ORIGIN = 'Webinar 2026-10-07';

	const INPUT = {
		roomId: locator(ROOM_ID),
		emailAddress: ` ${JANE.toUpperCase()} `,
		displayName: 'Jane Doe',
		locale: 'de-DE',
		origin: ` ${ORIGIN} `,
	};

	/** Returns a link of Jane with the origin of the input, created on `createdAt`. */
	const janeLink = (
		id: string,
		createdAt: string,
		overrides: Parameters<typeof guestLink>[0] = {},
	) => guestLink({ id, createdAt, origin: ORIGIN, ...overrides });

	const findOrCreate = (parameters: Record<string, unknown>, requests: ExpectedRequest[] = []) =>
		run('findOrCreate', { ...INPUT, ...parameters }, requests);

	beforeEach(() => {
		jest.useFakeTimers({ now: NOW });
	});

	it('finds the newest valid link of the email address with exactly the origin, across pages, and creates nothing', async () => {
		const output = await findOrCreate({}, [
			...linkPages(ROOM_LINKS_PATH, [
				[
					janeLink('older', '2026-09-20T10:00:00Z'),
					janeLink('other-person', '2026-09-30T10:00:00Z', { emailAddress: 'max@example.com' }),
					janeLink('no-email', '2026-09-30T11:00:00Z', { emailAddress: undefined }),
				],
				[
					janeLink('newer', '2026-09-25T10:00:00Z', { emailAddress: 'Jane.Doe@Example.com' }),
					janeLink('other-case', '2026-09-26T10:00:00Z', { origin: 'webinar 2026-10-07' }),
					janeLink('longer', '2026-09-27T10:00:00Z', { origin: `${ORIGIN} repeat` }),
					janeLink('expired', '2026-09-28T10:00:00Z', { validUntil: '2026-10-07T08:59:59Z' }),
				],
			]),
			...nameRequests(),
		]);
		expect(ids(output)).toEqual(['newer']);
		expect(output[0]).toEqual({
			...GUEST_LINK_OUTPUT,
			id: 'newer',
			emailAddress: 'Jane.Doe@Example.com',
			origin: ORIGIN,
		});
	});

	it('finds a link without Valid Until', async () => {
		const output = await findOrCreate({}, [
			...linkPages(ROOM_LINKS_PATH, [
				[janeLink('unbounded', '2026-09-20T10:00:00Z', { validUntil: '0001-01-01T00:00:00Z' })],
			]),
			...nameRequests(),
		]);
		expect(ids(output)).toEqual(['unbounded']);
	});

	it('creates the link with the same inputs and the Origin when no link matches', async () => {
		const output = await findOrCreate({ sendEmail: true }, [
			...linkPages(ROOM_LINKS_PATH, [
				[janeLink('expired', '2026-09-28T10:00:00Z', { validUntil: '2026-10-06T10:00:00Z' })],
			]),
			permissionGroupsRequest(),
			{
				method: 'POST',
				path: ROOM_LINKS_PATH,
				body: {
					create: [
						{
							emailAddress: JANE.toUpperCase(),
							displayName: 'Jane Doe',
							locale: 'de-DE',
							permissionGroupId: GUEST_GROUP_ID,
							dialInAllowed: false,
							sendEmail: true,
						},
					],
					origin: ORIGIN,
					timezone: 'Europe/Berlin',
				},
				respond: { status: 201, body: createdGuestLinks() },
			},
			roomRequest(),
		]);
		expect(output).toEqual([GUEST_LINK_OUTPUT]);
	});

	it('shows the validity in the Time Zone field whether it finds or creates the link', async () => {
		const additionalFields = { timezone: 'America/New_York' };
		const [found] = await findOrCreate({ additionalFields }, [
			...linkPages(ROOM_LINKS_PATH, [[janeLink('newer', '2026-09-25T10:00:00Z')]]),
			...nameRequests(),
		]);
		expect(found).toMatchObject({ id: 'newer', ...NEW_YORK_TIMES });

		const [created] = await findOrCreate({ additionalFields }, [
			...linkPages(ROOM_LINKS_PATH, [[]]),
			permissionGroupsRequest(),
			{
				method: 'POST',
				path: ROOM_LINKS_PATH,
				body: {
					create: [
						{
							emailAddress: JANE.toUpperCase(),
							displayName: 'Jane Doe',
							locale: 'de-DE',
							permissionGroupId: GUEST_GROUP_ID,
							dialInAllowed: false,
							sendEmail: false,
						},
					],
					origin: ORIGIN,
					timezone: 'America/New_York',
				},
				respond: { status: 201, body: createdGuestLinks() },
			},
			roomRequest(),
		]);
		expect(created).toMatchObject({ id: GUEST_LINK_ID, ...NEW_YORK_TIMES });
	});

	it.each([[''], ['  '], [undefined]])(
		'requires the Origin %p before any request',
		async (origin) => {
			const error = await errorOf(findOrCreate({ origin }));
			expect(error).toBeInstanceOf(NodeOperationError);
			expect(error.message).toBe(MISSING_ORIGIN_MESSAGE);
			expect(MISSING_ORIGIN_MESSAGE).toBe(
				'Set Origin, so a retried execution finds this link instead of creating a second one.',
			);
		},
	);

	it('runs the checks of Create first, before any request', async () => {
		const error = await errorOf(
			findOrCreate({ origin: '', additionalFields: { validUntil: '2026-10-07T08:00:00Z' } }),
		);
		expect(error.message).toBe(PAST_VALID_UNTIL_MESSAGE);
		expect((await errorOf(findOrCreate({ origin: 'x'.repeat(257) }))).message).toBe(
			'Origin must be at most 256 characters.',
		);
	});

	it('fails with the not-found error, without a create, when alfaview does not find the room', async () => {
		const error = await errorOf(
			findOrCreate({}, [
				{
					method: 'GET',
					path: ROOM_LINKS_PATH,
					qs: { limit: '500' },
					respond: { status: 404, body: problem404 },
				},
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the room. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});

	it('asks to delete old links when the room has more than 50 pages of links', async () => {
		const pages = Array.from({ length: 51 }, (_, index) => [
			janeLink(`l-${index}`, '2026-09-20T10:00:00Z', { emailAddress: 'max@example.com' }),
		]);
		const error = await errorOf(findOrCreate({}, linkPages(ROOM_LINKS_PATH, pages)));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(
			'alfaview returned more than 50 pages of guest links. Delete old links with Guest Link > Delete Expired.',
		);
	});
});

describe('Guest Link > Get', () => {
	it('reads the link with the names of its room and permission group, without reading the Room field', async () => {
		const output = await run(
			'get',
			{ roomId: locator('not-read'), guestLinkId: locator(GUEST_LINK_ID) },
			[linkRead(), ...nameRequests()],
		);
		expect(output).toEqual([GUEST_LINK_OUTPUT]);
	});

	it('shows the validity in the time zone of the workflow', async () => {
		const [output] = await run(
			'get',
			{ guestLinkId: locator(GUEST_LINK_ID) },
			[linkRead(), ...nameRequests()],
			'America/New_York',
		);
		expect(output).toMatchObject(NEW_YORK_TIMES);
	});

	it('gives a null Language for a link whose language alfaview answers as unknown', async () => {
		const output = await run('get', { guestLinkId: locator(GUEST_LINK_ID) }, [
			linkRead({ status: 200, body: guestLink({ locale: 'unknown' }) }),
			...nameRequests(),
		]);
		expect(output).toEqual([{ ...GUEST_LINK_OUTPUT, locale: null }]);
	});

	it('fails with the not-found error for a link that alfaview does not find', async () => {
		const error = await errorOf(
			run('get', { guestLinkId: locator(GUEST_LINK_ID, 'id') }, [
				linkRead({ status: 404, body: problem404 }),
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the guest link. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});

	it('requires a guest link before any request', async () => {
		expect((await errorOf(run('get', { roomId: locator(ROOM_ID) }))).message).toBe(
			'Guest Link is required.',
		);
	});
});

describe('Guest Link > Get Many', () => {
	const NOW = Date.parse('2026-10-07T09:00:00.000Z');

	const link = (id: string, createdAt: string, overrides: Parameters<typeof guestLink>[0] = {}) =>
		guestLink({ id, createdAt, ...overrides });

	const getMany = (
		parameters: Record<string, unknown>,
		requests: ExpectedRequest[],
		timezone?: string,
	) => run('getAll', { roomId: locator(ROOM_ID), ...parameters }, requests, timezone);

	beforeEach(() => {
		jest.useFakeTimers({ now: NOW });
	});

	it('shows the validity of the links in the time zone of the workflow', async () => {
		const [output] = await getMany(
			{},
			[...linkPages(ROOM_LINKS_PATH, [[link('a', '2026-09-20T10:00:00Z')]]), ...nameRequests()],
			'America/New_York',
		);
		expect(output).toMatchObject(NEW_YORK_TIMES);
	});

	it('returns every valid link of the room across pages, newest first, with names', async () => {
		const output = await getMany({ returnAll: true }, [
			...linkPages(ROOM_LINKS_PATH, [
				[
					link('older', '2026-09-20T10:00:00Z'),
					link('max', '2026-09-30T10:00:00Z', { emailAddress: 'max@example.com' }),
				],
				[link('newer', '2026-09-25T10:00:00Z')],
			]),
			...nameRequests(),
		]);
		expect(ids(output)).toEqual(['max', 'newer', 'older']);
		expect(output[2]).toEqual({
			...GUEST_LINK_OUTPUT,
			id: 'older',
			createdAt: '2026-09-20T10:00:00.000Z',
		});
	});

	it('keeps the links of the email address in any case, and exactly the origin', async () => {
		const output = await getMany(
			{ filters: { emailAddress: ' JANE.DOE@example.com ', origin: ' Webinar 2026-10-07 ' } },
			[
				...linkPages(ROOM_LINKS_PATH, [
					[
						link('exact', '2026-09-20T10:00:00Z', { origin: 'Webinar 2026-10-07' }),
						link('other-case', '2026-09-21T10:00:00Z', { origin: 'webinar 2026-10-07' }),
						link('longer', '2026-09-22T10:00:00Z', { origin: 'Webinar 2026-10-07 repeat' }),
						link('max', '2026-09-23T10:00:00Z', {
							emailAddress: 'max@example.com',
							origin: 'Webinar 2026-10-07',
						}),
						link('no-email', '2026-09-24T10:00:00Z', {
							emailAddress: undefined,
							origin: 'Webinar 2026-10-07',
						}),
					],
				]),
				...nameRequests(),
			],
		);
		expect(ids(output)).toEqual(['exact']);
	});

	it('leaves out links whose Valid Until has passed, unless expired links are included', async () => {
		const pages = [
			[
				link('expired', '2026-09-01T10:00:00Z', { validUntil: '2026-10-07T08:59:59Z' }),
				link('valid', '2026-09-02T10:00:00Z', { validUntil: '2026-10-07T09:00:00Z' }),
				link('unbounded', '2026-09-03T10:00:00Z', { validUntil: '0001-01-01T00:00:00Z' }),
			],
		];
		expect(
			ids(await getMany({}, [...linkPages(ROOM_LINKS_PATH, pages), ...nameRequests()])),
		).toEqual(['unbounded', 'valid']);
		expect(
			ids(
				await getMany({ filters: { includeExpired: true } }, [
					...linkPages(ROOM_LINKS_PATH, pages),
					...nameRequests(),
				]),
			),
		).toEqual(['unbounded', 'valid', 'expired']);
	});

	it('applies the limit after the sort', async () => {
		const output = await getMany({ limit: 2 }, [
			...linkPages(ROOM_LINKS_PATH, [
				Array.from({ length: 12 }, (_, index) =>
					link(
						`link-${String(index).padStart(2, '0')}`,
						`2026-09-${String(index + 1).padStart(2, '0')}T10:00:00Z`,
					),
				),
			]),
			...nameRequests(),
		]);
		expect(ids(output)).toEqual(['link-11', 'link-10']);
	});

	it('searches all rooms when no room is chosen', async () => {
		const output = await getMany({ roomId: locator('') }, [
			...linkPages('/v2/guest-links', [
				[link('elsewhere', '2026-09-20T10:00:00Z', { roomId: OTHER_ROOM_ID })],
			]),
			...nameRequests([OTHER_ROOM_ID]),
		]);
		expect(output.map((entry) => [entry.id, entry.roomName])).toEqual([
			['elsewhere', `Room ${OTHER_ROOM_ID}`],
		]);
	});

	it.each([403, 404])(
		'explains the missing user permissions when all rooms answer %i',
		async (status) => {
			const error = await errorOf(
				getMany({ roomId: locator('') }, [
					{
						method: 'GET',
						path: '/v2/guest-links',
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

	it('gives no item when alfaview does not find the chosen room', async () => {
		expect(
			await getMany({}, [
				{
					method: 'GET',
					path: ROOM_LINKS_PATH,
					qs: { limit: '500' },
					respond: { status: 404, body: problem404 },
				},
			]),
		).toEqual([]);
	});

	it('shows a missing permission in the chosen room instead of reporting no match', async () => {
		const error = await errorOf(
			getMany({}, [
				{
					method: 'GET',
					path: ROOM_LINKS_PATH,
					qs: { limit: '500' },
					respond: { status: 403, body: problem403 },
				},
			]),
		);
		expect(error).toMatchObject({ httpCode: '403' });
	});

	it('gives no item and reads no names when nothing matches', async () => {
		expect(
			await getMany(
				{ filters: { emailAddress: 'nobody@example.com' } },
				linkPages(ROOM_LINKS_PATH, [[link('one', '2026-09-20T10:00:00Z')]]),
			),
		).toEqual([]);
	});

	it.each([
		[{ filters: { emailAddress: ['a'] } }, 'Email Address must be text.'],
		[{ filters: { includeExpired: 'maybe' } }, 'Include Expired Links must be true or false.'],
		[{ roomId: { __rl: true, mode: 'id', value: {} } }, 'Room must be text.'],
	])('refuses %p before any request', async (parameters, message) => {
		const error = await errorOf(getMany(parameters, []));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});
});

describe('Guest Link > Update', () => {
	const update = (
		parameters: Record<string, unknown>,
		requests: ExpectedRequest[] = [],
		timezone?: string,
	) =>
		run(
			'update',
			{ roomId: locator(ROOM_ID), guestLinkId: locator(GUEST_LINK_ID), ...parameters },
			requests,
			timezone,
		);

	/** Returns the read of the current link, the update, the read back and the name reads. */
	const updateRequests = (
		body: object,
		current = guestLink(),
		updated = guestLink(),
	): ExpectedRequest[] => [
		linkRead({ status: 200, body: current }),
		{ method: 'PATCH', path: LINK_PATH, body, respond: { status: 204 } },
		linkRead({ status: 200, body: updated }),
		...nameRequests(),
	];

	it('sends the new validity with the current name, no email and the workflow time zone, then reads the link back', async () => {
		const moved = guestLink({
			validFrom: '2026-10-08T08:45:00Z',
			validUntil: '2026-10-08T10:15:00Z',
		});
		const output = await update(
			{
				roomId: locator('not-read'),
				updateFields: { validFrom: '2026-10-08T10:45:00+02:00', validUntil: '2026-10-08 12:15' },
			},
			updateRequests(
				{
					validFrom: '2026-10-08T08:45:00.000Z',
					validUntil: '2026-10-08T10:15:00.000Z',
					displayName: 'Jane Doe',
					sendEmail: false,
					timezone: 'Europe/Berlin',
				},
				guestLink(),
				moved,
			),
		);
		expect(output).toEqual([
			{
				...GUEST_LINK_OUTPUT,
				validFrom: '2026-10-08T08:45:00.000Z',
				validFromLocal: '2026-10-08 10:45 Europe/Berlin',
				validUntil: '2026-10-08T10:15:00.000Z',
				validUntilLocal: '2026-10-08 12:15 Europe/Berlin',
			},
		]);
	});

	it('sends every set field, a new name instead of the current one, and the chosen email settings', async () => {
		await update(
			{
				sendEmail: true,
				updateFields: {
					displayName: ' Jane Roe ',
					emailAddress: 'jane.roe@example.com',
					locale: 'en-us',
					permissionGroupId: SPECTATOR_GROUP_ID,
					dialInAllowed: 'no',
				},
				options: { timezone: 'europe/vienna' },
			},
			updateRequests({
				displayName: 'Jane Roe',
				emailAddress: 'jane.roe@example.com',
				locale: 'en-US',
				permissionGroupId: SPECTATOR_GROUP_ID,
				dialInAllowed: false,
				sendEmail: true,
				timezone: 'Europe/Vienna',
			}),
		);
	});

	it('sends set fields with sendEmail even when they equal the current values, so alfaview emails the guest again', async () => {
		await update(
			{
				sendEmail: 'yes',
				updateFields: { validFrom: '2026-10-07T08:45:00Z', validUntil: '2026-10-07T10:15:00Z' },
			},
			updateRequests({
				validFrom: '2026-10-07T08:45:00.000Z',
				validUntil: '2026-10-07T10:15:00.000Z',
				displayName: 'Jane Doe',
				sendEmail: true,
				timezone: 'Europe/Berlin',
			}),
		);
	});

	it('sends an empty name when the link has none and no new one is set, and no email for an empty text', async () => {
		const nameless = guestLink({ displayName: undefined });
		const [output] = await update(
			{ sendEmail: '', updateFields: { locale: 'en-US' } },
			updateRequests(
				{ locale: 'en-US', displayName: '', sendEmail: false, timezone: 'America/New_York' },
				nameless,
				nameless,
			),
			'America/New_York',
		);
		expect(output.displayName).toBeNull();
	});

	it('reads the validity in the Time Zone option, whatever the workflow has, sends it for the email and shows the output in it', async () => {
		const [output] = await update(
			{
				updateFields: { validFrom: '2026-10-07 04:45', validUntil: '07.10.2026 06:15' },
				options: { timezone: 'America/New_York' },
			},
			updateRequests({
				validFrom: '2026-10-07T08:45:00.000Z',
				validUntil: '2026-10-07T10:15:00.000Z',
				displayName: 'Jane Doe',
				sendEmail: false,
				timezone: 'America/New_York',
			}),
			'Asia/Tokyo',
		);
		expect(output).toMatchObject(NEW_YORK_TIMES);
	});

	it('reads the validity in the time zone of the workflow when the option is empty or Local', async () => {
		const body = (timezone: string) => ({
			validFrom: '2026-10-07T08:45:00.000Z',
			displayName: 'Jane Doe',
			sendEmail: false,
			timezone,
		});
		await update(
			{ updateFields: { validFrom: '2026-10-07 04:45' }, options: { timezone: '' } },
			updateRequests(body('America/New_York')),
			'America/New_York',
		);
		await update(
			{ updateFields: { validFrom: '2026-10-07 04:45' }, options: { timezone: 'local' } },
			updateRequests(body('Local')),
			'America/New_York',
		);
		await update(
			{ updateFields: { validFrom: '2026-10-07 10:45' } },
			updateRequests(body('Europe/Berlin')),
			'DEFAULT',
		);
	});

	it('refuses an update without a field to change before any request', async () => {
		const error = await errorOf(
			update({ sendEmail: true, options: { timezone: 'Europe/Berlin' } }),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('Choose at least one field to change.');
	});

	it.each([
		[
			{ guestLinkId: locator(''), updateFields: { displayName: 'Jane' } },
			'Guest Link is required.',
		],
		[{ updateFields: { locale: 'fr-FR' } }, 'Language must be German (de-DE) or English (en-US).'],
		[
			{ updateFields: { validUntil: '2026-13-01T00:00:00Z' } },
			'Valid Until: 2026-13-01T00:00:00Z is out of range. Check the year, the day, the month, the time and the offset.',
		],
		[
			{ updateFields: { displayName: 'Jane' }, sendEmail: 'maybe' },
			'Send Update Email must be true or false.',
		],
		[
			{ updateFields: { validFrom: 'tomorrow' }, options: { timezone: 'Mars/Base' } },
			'Time Zone is not a valid time zone. Use a name such as Europe/Berlin.',
		],
		[
			{ options: { timezone: 'Mars/Base' } },
			'Time Zone is not a valid time zone. Use a name such as Europe/Berlin.',
		],
	])('refuses %p before any request', async (parameters, message) => {
		const error = await errorOf(update(parameters));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it('reports a guest link that no longer exists', async () => {
		const error = await errorOf(
			update({ updateFields: { displayName: 'Jane Roe' } }, [
				linkRead({ status: 404, body: problem404 }),
			]),
		);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the guest link. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});

	it('shows the alfaview validation error of the update', async () => {
		const error = await errorOf(
			update({ updateFields: { validUntil: '2026-10-01T00:00:00Z' } }, [
				linkRead(),
				{
					method: 'PATCH',
					path: LINK_PATH,
					body: {
						validUntil: '2026-10-01T00:00:00.000Z',
						displayName: 'Jane Doe',
						sendEmail: false,
						timezone: 'Europe/Berlin',
					},
					respond: {
						status: 422,
						body: {
							title: 'Unprocessable Entity',
							status: 422,
							detail: 'validation failed',
							errors: [
								{ message: 'validUntil must be after validFrom', location: 'body.validUntil' },
							],
						},
					},
				},
			]),
		);
		expect(error.message).toBe(
			'alfaview could not process the input: validation failed. validUntil: validUntil must be after validFrom.',
		);
	});
});
