// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New Attendance Report. The node drops the events that it has seen before it reads
// their attendance, reports at most MAX_EVENTS_PER_POLL unseen events per poll, and leaves a
// failed event unseen, so the next poll tries it again.
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem500 from '../fixtures/core/problem-500.json';
import {
	ATTENDANCE_DENIED_MESSAGE,
	MAX_EVENTS_PER_POLL,
	RETENTION_LIMIT_MS,
} from '../../nodes/Alfaview/domain/attendance';
import type { ApiGuestLink } from '../../nodes/Alfaview/domain/guestLinks';
import {
	ADVISOR_USER_ID,
	attendanceRequest,
	attendances,
	linkIdFor,
	session,
	userIdFor,
} from '../helpers/attendance';
import { pollContext, staticDataRoot, type PollContextOptions } from '../helpers/context';
import {
	GUEST_LINK_ID,
	guestLink,
	linkPages,
	OTHER_ROOM_ID,
	ROOM_ID,
	ROOM_NAME,
	roomRequest,
} from '../helpers/links';
import { errorOf, locator } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';
import { idsOf, poll, runPoll, storedData, storedSeen } from '../helpers/trigger';

const NOW = Date.parse('2026-10-07T20:15:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const LINKS_PATH = `/v2/rooms/${ROOM_ID}/guest-links`;
const WEBINAR_FROM = '2026-10-07T16:30:00.000Z';
const WEBINAR_TO = '2026-10-07T19:30:00.000Z';
const WEBINAR_ID = `${ROOM_ID}|${WEBINAR_FROM}|${WEBINAR_TO}`;
const APPOINTMENT_FROM = '2026-10-07T08:45:00.000Z';
const APPOINTMENT_TO = '2026-10-07T10:15:00.000Z';
const APPOINTMENT_ID = `${ROOM_ID}|${APPOINTMENT_FROM}|${APPOINTMENT_TO}`;
const WEBINAR = 'Webinar 2026-10-07';

const iso = (time: number) => new Date(time).toISOString();

/** Returns a webinar registrant's link, with the userId of its guest. */
function webinarLink(n: number, emailAddress: string, displayName: string): ApiGuestLink {
	return guestLink({
		id: linkIdFor(n),
		userId: userIdFor(n),
		emailAddress,
		displayName,
		origin: WEBINAR,
		validFrom: '2026-10-07T16:30:00Z',
		validUntil: '2026-10-07T19:30:00Z',
	});
}

function linkValid(
	n: number,
	from: number | string,
	until: number | string,
	overrides: Partial<ApiGuestLink> = {},
): ApiGuestLink {
	return guestLink({
		id: linkIdFor(n),
		userId: userIdFor(n),
		validFrom: typeof from === 'number' ? iso(from) : from,
		validUntil: typeof until === 'number' ? iso(until) : until,
		...overrides,
	});
}

/** Returns the links of the webinar: Jane twice (registered twice), John and Max. */
const webinarLinks = () => [
	webinarLink(1, 'jane.doe@example.com', 'Jane Doe'),
	webinarLink(2, 'john.roe@example.com', 'John Roe'),
	webinarLink(3, 'max.mustermann@example.com', 'Max Mustermann'),
	webinarLink(4, 'JANE.DOE@example.com', 'Jane Doe'),
];

/**
 * Returns the webinar attendance: Jane attends 86 minutes with her first link, John 5 minutes,
 * and an advisor moderates.
 */
const webinarAttendance = () => [
	{
		userId: userIdFor(1),
		attendances: [session('2026-10-07T16:58:40Z', '2026-10-07T18:25:02Z', 'Jane Doe')],
	},
	{
		userId: userIdFor(2),
		attendances: [session('2026-10-07T17:00:00Z', '2026-10-07T17:05:00Z', 'John')],
	},
	{
		userId: ADVISOR_USER_ID,
		attendances: [session('2026-10-07T16:20:00Z', '2026-10-07T19:40:00Z', 'Anna')],
	},
];

/** Returns links that never form a ready event at NOW. */
const linksThatAreNotReady = () => [
	linkValid(5, '2026-10-07T19:00:00Z', '2026-10-07T19:50:00Z'),
	linkValid(6, '2026-10-07T21:00:00Z', '2026-10-07T22:00:00Z'),
	linkValid(7, '0001-01-01T00:00:00Z', '0001-01-01T00:00:00Z'),
	linkValid(8, '2026-10-05T10:00:00Z', '2026-10-05T12:00:00Z'),
	linkValid(9, '2026-10-06T10:00:00Z', '2026-10-07T12:01:00Z'),
	// Ready by its times, but without the userId of its guest.
	linkValid(10, '2026-10-07T16:30:00Z', '2026-10-07T19:30:00Z', { userId: '' }),
];

const failedAttendance = (
	roomId: string,
	from: string,
	to: string,
	status: number,
	body: object,
): ExpectedRequest => ({
	method: 'GET',
	path: `/v2/rooms/${roomId}/attendances`,
	qs: { from, to },
	respond: { status, body },
});

const parameters = (extra: Record<string, unknown> = {}) => ({
	event: 'newAttendanceReport',
	roomId: locator(ROOM_ID),
	...extra,
});

/** Returns a static data root after the baseline poll on `links`. */
async function afterBaseline(links: ApiGuestLink[], extra: Record<string, unknown> = {}) {
	const root = staticDataRoot();
	expect(
		await runPoll({
			parameters: parameters(extra),
			requests: linkPages(LINKS_PATH, [links]),
			staticData: root,
		}),
	).toBeNull();
	return root;
}

/** Runs one poll in a context whose logger the test can read, and returns items and warnings. */
async function pollWithLogger(options: PollContextOptions) {
	const ctx = pollContext(options);
	const items = await poll(ctx);
	return { items, warnings: ctx.logger.warn.mock.calls.map((call) => call[0]) };
}

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('New Attendance Report', () => {
	it('records the ready events at the baseline without attendance requests', async () => {
		const root = await afterBaseline([...webinarLinks(), guestLink(), ...linksThatAreNotReady()]);
		expect(storedSeen(root)).toEqual({
			[WEBINAR_ID]: Date.parse(WEBINAR_TO) + 49 * HOUR,
			[APPOINTMENT_ID]: Date.parse(APPOINTMENT_TO) + 49 * HOUR,
		});
	});

	it('reports each new event with every guest, counted per person, oldest event first', async () => {
		const root = await afterBaseline(linksThatAreNotReady());
		const items = await runPoll({
			parameters: parameters(),
			requests: [
				...linkPages(LINKS_PATH, [[...webinarLinks(), guestLink(), ...linksThatAreNotReady()]]),
				attendanceRequest(ROOM_ID, WEBINAR_FROM, WEBINAR_TO, webinarAttendance()),
				attendanceRequest(ROOM_ID, APPOINTMENT_FROM, APPOINTMENT_TO, attendances()),
				roomRequest(),
			],
			staticData: root,
		});
		expect(idsOf(items)).toEqual([APPOINTMENT_ID, WEBINAR_ID]);
		expect(items?.[1]).toEqual({
			id: WEBINAR_ID,
			roomId: ROOM_ID,
			roomName: ROOM_NAME,
			origin: WEBINAR,
			eventStart: WEBINAR_FROM,
			eventEnd: WEBINAR_TO,
			minimumMinutes: 0,
			invitedCount: 3,
			attendedCount: 2,
			noShowCount: 1,
			attendedEmails: 'jane.doe@example.com,john.roe@example.com',
			noShowEmails: 'max.mustermann@example.com',
			guests: [
				{
					guestLinkId: linkIdFor(1),
					emailAddress: 'jane.doe@example.com',
					displayName: 'Jane Doe',
					origin: WEBINAR,
					attended: true,
					status: 'attended',
					totalMinutes: 86,
					firstJoinedAt: '2026-10-07T16:58:40.000Z',
					lastLeftAt: '2026-10-07T18:25:02.000Z',
				},
				{
					guestLinkId: linkIdFor(4),
					emailAddress: 'JANE.DOE@example.com',
					displayName: 'Jane Doe',
					origin: WEBINAR,
					attended: false,
					status: 'no_show',
					totalMinutes: 0,
					firstJoinedAt: null,
					lastLeftAt: null,
				},
				{
					guestLinkId: linkIdFor(2),
					emailAddress: 'john.roe@example.com',
					displayName: 'John Roe',
					origin: WEBINAR,
					attended: true,
					status: 'attended',
					totalMinutes: 5,
					firstJoinedAt: '2026-10-07T17:00:00.000Z',
					lastLeftAt: '2026-10-07T17:05:00.000Z',
				},
				{
					guestLinkId: linkIdFor(3),
					emailAddress: 'max.mustermann@example.com',
					displayName: 'Max Mustermann',
					origin: WEBINAR,
					attended: false,
					status: 'no_show',
					totalMinutes: 0,
					firstJoinedAt: null,
					lastLeftAt: null,
				},
			],
		});
		expect(items?.[0]).toMatchObject({
			id: APPOINTMENT_ID,
			attendedEmails: 'jane.doe@example.com',
			guests: [expect.objectContaining({ guestLinkId: GUEST_LINK_ID, totalMinutes: 41 })],
		});
	});

	it('matches each guest by the userId of its link alone, also one of another layout', async () => {
		// Byte 10 of this userId is 0x2f, not 0x18. John's link holds the userId of the guest of
		// link 3, so the match must use the userId that a link holds, not the link ID.
		const otherLayout = '5d6e7f80-91a2-5b3c-8d4e-2f5a6b7c8d9e';
		const links = [
			{ ...webinarLink(1, 'jane.doe@example.com', 'Jane Doe'), userId: otherLayout.toUpperCase() },
			{ ...webinarLink(2, 'john.roe@example.com', 'John Roe'), userId: userIdFor(3) },
		];
		const root = await afterBaseline([]);
		const items = await runPoll({
			parameters: parameters(),
			requests: [
				...linkPages(LINKS_PATH, [links]),
				attendanceRequest(ROOM_ID, WEBINAR_FROM, WEBINAR_TO, [
					...webinarAttendance(),
					{
						userId: otherLayout,
						attendances: [session('2026-10-07T17:00:00Z', '2026-10-07T17:12:00Z', 'Jane Doe')],
					},
					{
						userId: userIdFor(3),
						attendances: [session('2026-10-07T17:00:00Z', '2026-10-07T17:07:00Z', 'John')],
					},
				]),
				roomRequest(),
			],
			staticData: root,
		});
		const guests = (items?.[0]?.guests ?? []) as { guestLinkId: string; totalMinutes: number }[];
		expect(guests.map((guest) => [guest.guestLinkId, guest.totalMinutes])).toEqual([
			[linkIdFor(1), 12],
			[linkIdFor(2), 7],
		]);
	});

	it('does not record a new baseline when only Minimum Minutes changes', async () => {
		const root = await afterBaseline([], { minimumMinutes: 0 });
		const items = await runPoll({
			parameters: parameters({ minimumMinutes: 6 }),
			requests: [
				...linkPages(LINKS_PATH, [webinarLinks()]),
				attendanceRequest(ROOM_ID, WEBINAR_FROM, WEBINAR_TO, webinarAttendance()),
				roomRequest(),
			],
			staticData: root,
		});
		expect(items?.[0]).toMatchObject({
			minimumMinutes: 6,
			attendedCount: 1,
			noShowEmails: 'john.roe@example.com,max.mustermann@example.com',
		});
		expect(storedData(root)?.configKey).toBe(
			`["newAttendanceReport","credential-1","company-1","${ROOM_ID}",""]`,
		);
	});

	it('keeps only events whose origin contains the filter, which is part of the configuration', async () => {
		const root = await afterBaseline([], { originContains: ' Webinar ' });
		expect(storedData(root)?.configKey).toBe(
			`["newAttendanceReport","credential-1","company-1","${ROOM_ID}","webinar"]`,
		);
		const items = await runPoll({
			parameters: parameters({ originContains: ' Webinar ' }),
			requests: [
				...linkPages(LINKS_PATH, [[...webinarLinks(), guestLink()]]),
				attendanceRequest(ROOM_ID, WEBINAR_FROM, WEBINAR_TO, webinarAttendance()),
				roomRequest(),
			],
			staticData: root,
		});
		expect(idsOf(items)).toEqual([WEBINAR_ID]);
	});

	it(`reports at most ${MAX_EVENTS_PER_POLL} unseen events per poll, the newest, and the others on the next poll`, async () => {
		const links = Array.from({ length: MAX_EVENTS_PER_POLL + 1 }, (_, index) =>
			linkValid(100 + index, NOW - 2 * HOUR - index * 2 * HOUR, NOW - HOUR - index * 2 * HOUR),
		);
		const attendanceOf = (link: ApiGuestLink) =>
			attendanceRequest(
				ROOM_ID,
				iso(Date.parse(link.validFrom ?? '')),
				iso(Date.parse(link.validUntil ?? '')),
				[],
			);
		const root = await afterBaseline([]);

		const first = await runPoll({
			parameters: parameters(),
			requests: [
				...linkPages(LINKS_PATH, [links]),
				...links.slice(0, MAX_EVENTS_PER_POLL).map(attendanceOf),
				roomRequest(),
			],
			staticData: root,
		});
		expect(
			first?.map((report) => (report.guests as { guestLinkId: string }[])[0].guestLinkId),
		).toEqual(
			links
				.slice(0, MAX_EVENTS_PER_POLL)
				.map((link) => link.id)
				.reverse(),
		);

		const second = await runPoll({
			parameters: parameters(),
			requests: [
				...linkPages(LINKS_PATH, [links]),
				attendanceOf(links[MAX_EVENTS_PER_POLL]),
				roomRequest(),
			],
			staticData: root,
		});
		expect(second).toHaveLength(1);
		expect(Object.keys(storedSeen(root) ?? {})).toHaveLength(MAX_EVENTS_PER_POLL + 1);
	});

	it('skips an event whose attendance request fails, logs it, and reports it on a later poll', async () => {
		const root = await afterBaseline([]);
		const links = [...webinarLinks(), guestLink()];

		const first = await pollWithLogger({
			parameters: parameters(),
			requests: [
				...linkPages(LINKS_PATH, [links]),
				failedAttendance(ROOM_ID, WEBINAR_FROM, WEBINAR_TO, 503, problem500),
				attendanceRequest(ROOM_ID, APPOINTMENT_FROM, APPOINTMENT_TO, attendances()),
				roomRequest(),
			],
			staticData: root,
		});
		expect(idsOf(first.items)).toEqual([APPOINTMENT_ID]);
		expect(first.warnings).toEqual([
			`New Attendance Report skipped the event in room ${ROOM_ID} from ${WEBINAR_FROM} to ${WEBINAR_TO} and tries it again on the next poll: alfaview had a temporary problem (HTTP 503). Try again later.`,
		]);
		expect(Object.keys(storedSeen(root) ?? {})).toEqual([APPOINTMENT_ID]);

		const second = await runPoll({
			parameters: parameters(),
			requests: [
				...linkPages(LINKS_PATH, [links]),
				attendanceRequest(ROOM_ID, WEBINAR_FROM, WEBINAR_TO, webinarAttendance()),
				roomRequest(),
			],
			staticData: root,
		});
		expect(idsOf(second)).toEqual([WEBINAR_ID]);
	});

	it('asks once per room for the name, also when alfaview does not return it', async () => {
		const root = await afterBaseline([]);
		const items = await runPoll({
			parameters: parameters(),
			requests: [
				...linkPages(LINKS_PATH, [[...webinarLinks(), guestLink()]]),
				attendanceRequest(ROOM_ID, WEBINAR_FROM, WEBINAR_TO, webinarAttendance()),
				attendanceRequest(ROOM_ID, APPOINTMENT_FROM, APPOINTMENT_TO, attendances()),
				{
					method: 'GET',
					path: `/v2/rooms/${ROOM_ID}`,
					respond: { status: 404, body: problem404 },
				},
			],
			staticData: root,
		});
		expect(items?.map((report) => report.roomName)).toEqual([null, null]);
	});

	it('fails with the error of the first event when every event fails, and again on the next poll', async () => {
		const root = await afterBaseline([]);
		const failingPoll = () =>
			pollWithLogger({
				parameters: parameters(),
				requests: [
					...linkPages(LINKS_PATH, [[...webinarLinks(), guestLink()]]),
					failedAttendance(ROOM_ID, WEBINAR_FROM, WEBINAR_TO, 403, problem403),
					failedAttendance(ROOM_ID, APPOINTMENT_FROM, APPOINTMENT_TO, 500, problem500),
				],
				staticData: root,
			});

		for (let attempt = 0; attempt < 2; attempt += 1) {
			const error = await errorOf(failingPoll());
			expect(error).toBeInstanceOf(NodeApiError);
			expect(error).toMatchObject({ message: ATTENDANCE_DENIED_MESSAGE, httpCode: '403' });
			expect(storedSeen(root)).toEqual({});
		}
	});

	it('returns nothing without attendance requests when no event is new', async () => {
		const root = await afterBaseline(webinarLinks());
		expect(
			await runPoll({
				parameters: parameters(),
				requests: linkPages(LINKS_PATH, [[...webinarLinks(), ...linksThatAreNotReady()]]),
				staticData: root,
			}),
		).toBeNull();
	});

	it('watches all rooms when no room is chosen, with the name of each room', async () => {
		const otherRoomLink = linkValid(20, WEBINAR_FROM, WEBINAR_TO, {
			roomId: OTHER_ROOM_ID.toUpperCase(),
		});
		const allRooms = { event: 'newAttendanceReport' };
		const root = staticDataRoot();
		await runPoll({
			parameters: allRooms,
			requests: linkPages('/v2/guest-links', [[]]),
			staticData: root,
		});

		const items = await runPoll({
			parameters: allRooms,
			requests: [
				...linkPages('/v2/guest-links', [
					[webinarLink(1, 'jane.doe@example.com', 'Jane Doe'), otherRoomLink],
				]),
				attendanceRequest(ROOM_ID, WEBINAR_FROM, WEBINAR_TO, webinarAttendance()),
				attendanceRequest(OTHER_ROOM_ID, WEBINAR_FROM, WEBINAR_TO, []),
				roomRequest(ROOM_ID),
				roomRequest(OTHER_ROOM_ID),
			],
			staticData: root,
		});
		expect(items?.map((report) => [report.id, report.roomName, report.attendedCount])).toEqual([
			[WEBINAR_ID, ROOM_NAME, 1],
			[`${OTHER_ROOM_ID}|${WEBINAR_FROM}|${WEBINAR_TO}`, `Room ${OTHER_ROOM_ID}`, 0],
		]);
	});

	it('emits the reports of several rooms oldest Valid Until first, not in the order of the room IDs', async () => {
		// ROOM_ID (0b7c...) sorts before OTHER_ROOM_ID (1c8d...), but its event ended later.
		const earlyFrom = '2026-10-07T09:00:00.000Z';
		const earlyTo = '2026-10-07T10:00:00.000Z';
		const lateFrom = '2026-10-07T11:00:00.000Z';
		const lateTo = '2026-10-07T12:00:00.000Z';
		const allRooms = { event: 'newAttendanceReport' };
		const root = staticDataRoot();
		await runPoll({
			parameters: allRooms,
			requests: linkPages('/v2/guest-links', [[]]),
			staticData: root,
		});

		const items = await runPoll({
			parameters: allRooms,
			requests: [
				...linkPages('/v2/guest-links', [
					[
						linkValid(21, earlyFrom, earlyTo, { roomId: OTHER_ROOM_ID }),
						linkValid(22, lateFrom, lateTo),
					],
				]),
				attendanceRequest(ROOM_ID, lateFrom, lateTo, []),
				attendanceRequest(OTHER_ROOM_ID, earlyFrom, earlyTo, []),
				roomRequest(ROOM_ID),
				roomRequest(OTHER_ROOM_ID),
			],
			staticData: root,
		});
		expect(idsOf(items)).toEqual([
			`${OTHER_ROOM_ID}|${earlyFrom}|${earlyTo}`,
			`${ROOM_ID}|${lateFrom}|${lateTo}`,
		]);
	});

	it('explains the missing user permissions when the company-wide list answers 404', async () => {
		const error = await errorOf(
			runPoll({
				parameters: { event: 'newAttendanceReport' },
				requests: [
					{
						method: 'GET',
						path: '/v2/guest-links',
						qs: { limit: '500' },
						respond: { status: 404, body: { title: 'Not Found', status: 404 } },
					},
				],
			}),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(
			'Watching all rooms needs the user permissions List Rooms and Room Admin. Choose a room instead.',
		);
	});

	it('reaches back 39 days and returns the newest 3 events in a manual run, with the same skip rule', async () => {
		const links = [0, 1, 2, 3].map((index) =>
			linkValid(200 + index, NOW - (5 + index) * DAY, NOW - (5 + index) * DAY + HOUR),
		);
		const tooOld = linkValid(299, NOW - RETENTION_LIMIT_MS - 1, NOW - RETENTION_LIMIT_MS + HOUR);
		const window = (link: ApiGuestLink) =>
			[iso(Date.parse(link.validFrom ?? '')), iso(Date.parse(link.validUntil ?? ''))] as const;

		const { items, warnings } = await pollWithLogger({
			parameters: parameters(),
			mode: 'manual',
			requests: [
				...linkPages(LINKS_PATH, [[tooOld, ...links]]),
				attendanceRequest(ROOM_ID, ...window(links[0]), []),
				failedAttendance(ROOM_ID, ...window(links[1]), 500, problem500),
				attendanceRequest(ROOM_ID, ...window(links[2]), []),
				roomRequest(),
			],
		});
		expect(
			items?.map((report) => (report.guests as { guestLinkId: string }[])[0].guestLinkId),
		).toEqual([links[0].id, links[2].id]);
		expect(warnings).toHaveLength(1);
	});

	it('checks Minimum Minutes before any request', async () => {
		const error = await errorOf(runPoll({ parameters: parameters({ minimumMinutes: -5 }) }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('Minimum Minutes to Count as Attended must be 0 or more.');
	});
});
