// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeApiError, NodeOperationError, type INodeProperties } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import { ATTENDANCE_DENIED_MESSAGE } from '../../nodes/Alfaview/domain/attendance';
import { dateTimeField } from '../../nodes/Alfaview/fields';
import { attendance as attendanceResource } from '../../nodes/Alfaview/resources/attendance';
import { attendanceRequest, attendances, GUEST_USER_ID, session } from '../helpers/attendance';
import { unrecognizedDateTime } from '../helpers/errors';
import { GUEST_LINK_ID, guestLink, ROOM_ID } from '../helpers/links';
import { errorOf, locator, runNode } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';

const NOW = Date.parse('2026-10-07T12:00:00.000Z');
const LINK_PATH = `/v2/guest-links/${GUEST_LINK_ID}`;
const VALID_FROM = '2026-10-07T08:45:00.000Z';
const VALID_UNTIL = '2026-10-07T10:15:00.000Z';

/**
 * The Guest Link Attendance output of the fixtures: Jane attended for 41 minutes. The window is
 * also given as local time in Europe/Berlin.
 */
const ATTENDANCE_OUTPUT = {
	id: GUEST_LINK_ID,
	guestLinkId: GUEST_LINK_ID,
	roomId: ROOM_ID,
	emailAddress: 'jane.doe@example.com',
	displayName: 'Jane Doe',
	windowFrom: VALID_FROM,
	windowFromLocal: '2026-10-07 10:45 Europe/Berlin',
	windowTo: VALID_UNTIL,
	windowToLocal: '2026-10-07 12:15 Europe/Berlin',
	minimumMinutes: 0,
	attended: true,
	totalMinutes: 41,
	sessionCount: 2,
	firstJoinedAt: '2026-10-07T08:58:10.000Z',
	lastLeftAt: '2026-10-07T09:47:33.000Z',
	stillConnected: false,
};

const NO_SHOW = {
	...ATTENDANCE_OUTPUT,
	attended: false,
	totalMinutes: 0,
	sessionCount: 0,
	firstJoinedAt: null,
	lastLeftAt: null,
	stillConnected: false,
};

const linkRead = (
	respond: ExpectedRequest['respond'] = { status: 200, body: guestLink() },
	path = LINK_PATH,
): ExpectedRequest => ({ method: 'GET', path, respond });

const find = (
	parameters: Record<string, unknown> = {},
	requests: ExpectedRequest[] = [],
	timezone?: string,
) =>
	runNode({
		parameters: {
			resource: 'attendance',
			operation: 'getForGuestLink',
			roomId: locator(ROOM_ID),
			guestLinkId: locator(GUEST_LINK_ID),
			...parameters,
		},
		requests,
		timezone,
	});

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('Attendance > Get for Guest Link', () => {
	it("reads the attendance of the link's room in its validity and summarizes the guest's sessions", async () => {
		const output = await find({}, [
			linkRead(),
			attendanceRequest(ROOM_ID, VALID_FROM, VALID_UNTIL, attendances()),
		]);
		expect(output).toEqual([ATTENDANCE_OUTPUT]);
		expect(Object.keys(output[0])).toEqual(Object.keys(ATTENDANCE_OUTPUT));
	});

	it('uses From and To instead of the validity, in UTC, a time without an offset in the workflow time zone', async () => {
		const [output] = await find(
			{ options: { from: '2026-10-07T11:00:00+02:00', to: '2026-10-07 11:30' } },
			[
				linkRead(),
				attendanceRequest(
					ROOM_ID,
					'2026-10-07T09:00:00.000Z',
					'2026-10-07T09:30:00.000Z',
					attendances(),
				),
			],
		);
		expect(output).toEqual({
			...ATTENDANCE_OUTPUT,
			windowFrom: '2026-10-07T09:00:00.000Z',
			windowFromLocal: '2026-10-07 11:00 Europe/Berlin',
			windowTo: '2026-10-07T09:30:00.000Z',
			windowToLocal: '2026-10-07 11:30 Europe/Berlin',
			totalMinutes: 22,
		});
	});

	it('reads a local From and To in the time zone of the workflow and shows the window in it', async () => {
		const [output] = await find(
			{ options: { from: '07.10.2026 05:00', to: '2026-10-07 05:30' } },
			[
				linkRead(),
				attendanceRequest(
					ROOM_ID,
					'2026-10-07T09:00:00.000Z',
					'2026-10-07T09:30:00.000Z',
					attendances(),
				),
			],
			'America/New_York',
		);
		expect(output).toMatchObject({
			windowFrom: '2026-10-07T09:00:00.000Z',
			windowFromLocal: '2026-10-07 05:00 America/New_York',
			windowTo: '2026-10-07T09:30:00.000Z',
			windowToLocal: '2026-10-07 05:30 America/New_York',
		});
	});

	it('takes a missing bound from the validity of the link', async () => {
		const [output] = await find({ options: { from: '2026-10-07T09:00:00Z' } }, [
			linkRead(),
			attendanceRequest(ROOM_ID, '2026-10-07T09:00:00.000Z', VALID_UNTIL, attendances()),
		]);
		expect(output).toMatchObject({ windowFrom: '2026-10-07T09:00:00.000Z', windowTo: VALID_UNTIL });
	});

	it.each([
		['41', true],
		['42', false],
	])(
		'counts the guest as attended with %s minimum minutes: %p',
		async (minimumMinutes, attended) => {
			const [output] = await find({ minimumMinutes }, [
				linkRead(),
				attendanceRequest(ROOM_ID, VALID_FROM, VALID_UNTIL, attendances()),
			]);
			expect(output).toMatchObject({
				attended,
				totalMinutes: 41,
				minimumMinutes: Number(minimumMinutes),
			});
		},
	);

	it('gives exactly one item with attended false when the guest never joined', async () => {
		expect(
			await find({}, [
				linkRead(),
				attendanceRequest(ROOM_ID, VALID_FROM, VALID_UNTIL, [attendances()[0]]),
			]),
		).toEqual([NO_SHOW]);
	});

	it('counts an ongoing visit up to now', async () => {
		jest.setSystemTime(Date.parse('2026-10-07T09:30:00.000Z'));
		const [output] = await find({}, [
			linkRead(),
			attendanceRequest(ROOM_ID, VALID_FROM, VALID_UNTIL, [
				{
					userId: GUEST_USER_ID,
					attendances: [
						session('2026-10-07T08:58:10Z', '2026-10-07T09:12:10Z', 'Jane Doe'),
						session('2026-10-07T09:20:23Z', '0001-01-01T00:00:00Z', 'Jane Doe'),
					],
				},
			]),
		]);
		expect(output).toMatchObject({
			stillConnected: true,
			lastLeftAt: null,
			totalMinutes: 24,
			attended: true,
		});
	});

	it('finds the sessions for a guest link ID typed in capitals', async () => {
		const [output] = await find({ guestLinkId: locator(GUEST_LINK_ID.toUpperCase(), 'id') }, [
			linkRead(undefined, `/v2/guest-links/${GUEST_LINK_ID.toUpperCase()}`),
			attendanceRequest(ROOM_ID, VALID_FROM, VALID_UNTIL, attendances()),
		]);
		expect(output.totalMinutes).toBe(41);
	});

	it('gives no item when the guest link does not exist', async () => {
		expect(await find({}, [linkRead({ status: 404, body: problem404 })])).toEqual([]);
	});

	it.each([
		['an empty userId', { userId: '' }],
		['no userId', { userId: undefined }],
	])(
		'refuses a link with %s, which cannot be matched to attendance data, before the attendance request',
		async (_case, overrides) => {
			const error = await errorOf(
				find({}, [linkRead({ status: 200, body: guestLink(overrides) })]),
			);
			expect(error).toBeInstanceOf(NodeOperationError);
			expect(error.message).toBe('This guest link cannot be matched to attendance data.');
		},
	);

	it('matches the guest by the userId of the link alone, also one of another layout', async () => {
		// Byte 10 of this userId is 0x2f, not the guest kind 0x18, and the link ID is a version 4 UUID.
		const userId = '5d6e7f80-91a2-5b3c-8d4e-2f5a6b7c8d9e';
		const linkId = '3f2a9c1e-7b4d-4e21-a3c4-14b7e9d0f6a2';
		const [output] = await find({ guestLinkId: locator(linkId, 'id') }, [
			linkRead(
				{ status: 200, body: guestLink({ id: linkId, userId: userId.toUpperCase() }) },
				`/v2/guest-links/${linkId}`,
			),
			attendanceRequest(ROOM_ID, VALID_FROM, VALID_UNTIL, [
				...attendances(),
				{
					userId,
					attendances: [session('2026-10-07T09:00:00Z', '2026-10-07T09:05:00Z', 'Jane Doe')],
				},
			]),
		]);
		expect(output).toMatchObject({
			guestLinkId: linkId,
			attended: true,
			totalMinutes: 5,
			sessionCount: 1,
		});
	});

	it('asks for From and To when the link has no validity period', async () => {
		const unbounded = await errorOf(
			find({}, [
				linkRead({
					status: 200,
					body: guestLink({
						validFrom: '0001-01-01T00:00:00Z',
						validUntil: '0001-01-01T00:00:00Z',
					}),
				}),
			]),
		);
		expect(unbounded).toBeInstanceOf(NodeOperationError);
		expect(unbounded.message).toBe('This guest link has no validity period. Set From and To.');

		const halfOpen = await errorOf(
			find({ options: { from: '2026-10-07T09:00:00Z' } }, [
				linkRead({ status: 200, body: guestLink({ validUntil: undefined }) }),
			]),
		);
		expect(halfOpen.message).toBe('This guest link has no validity period. Set From and To.');
	});

	it.each([
		[{ from: '2026-10-07T10:00:00Z', to: '2026-10-07T09:00:00Z' }, 'To must be after From.'],
		[
			{ from: '2026-10-06T08:00:00Z', to: '2026-10-07T10:01:00Z' },
			'To must be at most 26 hours after From.',
		],
		[
			{ from: '2026-08-28T10:00:00Z', to: '2026-08-28T11:00:00Z' },
			'From is more than 39 days ago. alfaview removes the user IDs and names from attendance after 40 days.',
		],
	])('checks the window %p before the attendance request', async (options, message) => {
		const error = await errorOf(find({ options }, [linkRead()]));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it.each([
		[{ guestLinkId: locator('') }, 'Guest Link is required.'],
		[{ options: { from: 'yesterday' } }, unrecognizedDateTime('From')],
		[{ minimumMinutes: 'x' }, 'Minimum Minutes to Count as Attended must be a whole number.'],
		[{ minimumMinutes: -1 }, 'Minimum Minutes to Count as Attended must be 0 or more.'],
	])('checks %p before any request', async (parameters, message) => {
		const error = await errorOf(find(parameters));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it('does not read the Room field, which only feeds the list of the Guest Link field', async () => {
		await find({ roomId: locator('') }, [
			linkRead(),
			attendanceRequest(ROOM_ID, VALID_FROM, VALID_UNTIL, attendances()),
		]);
	});

	it('explains a 403 from the attendance request', async () => {
		const error = await errorOf(
			find({}, [
				linkRead(),
				{
					method: 'GET',
					path: `/v2/rooms/${ROOM_ID}/attendances`,
					qs: { from: VALID_FROM, to: VALID_UNTIL },
					respond: { status: 403, body: problem403 },
				},
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ message: ATTENDANCE_DENIED_MESSAGE, httpCode: '403' });
	});

	it('refuses a link without a room', async () => {
		const error = await errorOf(
			find({}, [linkRead({ status: 200, body: guestLink({ roomId: undefined }) })]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe('alfaview did not return the room of the guest link.');
	});

	it('says in the help of From why From must be less than 39 days ago', () => {
		const options = attendanceResource.fields.find((field) => field.name === 'options');
		const from = (options?.options as INodeProperties[] | undefined)?.find(
			(entry) => entry.name === 'from',
		);
		expect(from).toEqual(
			dateTimeField({
				displayName: 'From',
				name: 'from',
				description:
					"Leave empty to use the link's Valid From. Must be less than 39 days ago, because alfaview removes the user IDs and names from attendance after 40 days.",
			}),
		);
	});
});
