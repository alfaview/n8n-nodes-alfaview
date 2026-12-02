// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New Attendee in Room. The node drops the groups that it has seen before it reads the
// guest links and the room name.
import { NodeApiError, NodeOperationError, type IDataObject } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import {
	ATTENDANCE_DENIED_MESSAGE,
	type ApiUserAttendances,
} from '../../nodes/Alfaview/domain/attendance';
import { GUEST_SEEN_MS, newAttendee } from '../../nodes/AlfaviewTrigger/events/newAttendee';
import {
	ADVISOR_USER_ID,
	attendanceRequest,
	attendances,
	GUEST_USER_ID,
	linkIdFor,
	session,
	userIdFor,
	VISITOR_USER_ID,
} from '../helpers/attendance';
import { staticDataRoot } from '../helpers/context';
import {
	GUEST_LINK_ID,
	guestLink,
	linkPages,
	ROOM_ID,
	ROOM_NAME,
	roomRequest,
} from '../helpers/links';
import { errorOf, locator } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';
import { idsOf, runPoll, storedData, storedSeen } from '../helpers/trigger';

const NOW = Date.parse('2026-10-07T10:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const LINKS_PATH = `/v2/rooms/${ROOM_ID}/guest-links`;
const ANNA_TODAY = `${ADVISOR_USER_ID}:2026-10-07`;

/** Returns the attendance request of a poll at `now`: the last 24 hours. */
function attendanceAt(body: unknown, now = NOW): ExpectedRequest {
	return attendanceRequest(
		ROOM_ID,
		new Date(now - DAY).toISOString(),
		new Date(now).toISOString(),
		body,
	);
}

/** Guest One, the guest of `linkIdFor(1)`, in the room from 09:50 to 09:58. */
const guestOne: ApiUserAttendances = {
	userId: userIdFor(1),
	attendances: [session('2026-10-07T09:50:00Z', '2026-10-07T09:58:00Z', 'Guest One')],
};

const guestOneLink = () =>
	guestLink({
		id: linkIdFor(1),
		userId: userIdFor(1),
		emailAddress: 'one@example.com',
		displayName: 'Guest One',
	});

const parameters = (attendeeScope?: string) => ({
	event: 'newAttendee',
	roomId: locator(ROOM_ID),
	...(attendeeScope !== undefined ? { attendeeScope } : {}),
});

/** Returns a static data root after the baseline poll on `body`. */
async function afterBaseline(body: unknown, attendeeScope?: string) {
	const root = staticDataRoot();
	expect(
		await runPoll({
			parameters: parameters(attendeeScope),
			requests: [attendanceAt(body)],
			staticData: root,
		}),
	).toBeNull();
	return root;
}

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('New Attendee in Room', () => {
	it('records every group at the baseline with one request: guests for 40 days, others per day', async () => {
		const root = await afterBaseline(attendances());
		expect(storedSeen(root)).toEqual({
			[ANNA_TODAY]: Date.parse('2026-10-07T00:00:00.000Z') + 73 * HOUR,
			[GUEST_USER_ID]: NOW + 40 * DAY,
			[VISITOR_USER_ID]: NOW + 40 * DAY,
		});
		expect(storedData(root)?.configKey).toBe(
			`["newAttendee","credential-1","company-1","${ROOM_ID}","guest_links"]`,
		);
	});

	it('leaves out a guest whose sessions have no readable join time', async () => {
		const root = await afterBaseline([
			{ userId: userIdFor(3), attendances: [{ displayName: 'No time' }] },
			guestOne,
		]);
		expect(Object.keys(storedSeen(root) ?? {})).toEqual([userIdFor(1)]);
	});

	it('emits a new guest of a guest link with the link data, reading the links for the new guest only', async () => {
		const root = await afterBaseline(attendances());
		const items = await runPoll({
			parameters: parameters(),
			requests: [
				attendanceAt([...attendances(), guestOne]),
				...linkPages(LINKS_PATH, [[guestLink(), guestOneLink()]]),
				roomRequest(),
			],
			staticData: root,
		});
		expect(items).toEqual([
			{
				id: userIdFor(1),
				userId: userIdFor(1),
				attendeeType: 'guest_link',
				roomId: ROOM_ID,
				roomName: ROOM_NAME,
				displayName: 'Guest One',
				emailAddress: 'one@example.com',
				guestLinkId: linkIdFor(1),
				guestLinkOrigin: 'Zapier',
				firstJoinedAt: '2026-10-07T09:50:00.000Z',
				lastLeftAt: '2026-10-07T09:58:00.000Z',
				stillConnected: false,
				totalMinutes: 8,
				sessionCount: 1,
			},
		]);
		expect(storedSeen(root)?.[userIdFor(1)]).toBe(NOW + 40 * DAY);
	});

	it('with Everyone emits company users and group link guests too, oldest join first', async () => {
		const root = await afterBaseline([], 'everyone');
		const items = await runPoll({
			parameters: parameters('everyone'),
			requests: [
				attendanceAt(attendances()),
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
			staticData: root,
		});
		expect(idsOf(items)).toEqual([ANNA_TODAY, GUEST_USER_ID, VISITOR_USER_ID]);
		expect(items?.[0]).toMatchObject({
			userId: ADVISOR_USER_ID,
			attendeeType: 'other',
			displayName: 'Anna Example',
			stillConnected: true,
			totalMinutes: 70,
		});
		expect(items?.[1]).toMatchObject({ attendeeType: 'guest_link', guestLinkId: GUEST_LINK_ID });
		expect(items?.[2]).toMatchObject({ attendeeType: 'other', emailAddress: null });
	});

	it('leaves people without a link of the room unseen, so the next poll checks them again', async () => {
		const root = await afterBaseline([]);
		const first = await runPoll({
			parameters: parameters(),
			requests: [
				attendanceAt(attendances()),
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
			staticData: root,
		});
		expect(idsOf(first)).toEqual([GUEST_USER_ID]);
		expect(Object.keys(storedSeen(root) ?? {})).toEqual([GUEST_USER_ID]);

		const second = await runPoll({
			parameters: parameters(),
			requests: [attendanceAt(attendances()), ...linkPages(LINKS_PATH, [[guestLink()]])],
			staticData: root,
		});
		expect(second).toBeNull();
		expect(Object.keys(storedSeen(root) ?? {})).toEqual([GUEST_USER_ID]);
	});

	it('reads the guest link list also when no new userId has the layout of a guest', async () => {
		const annaOnly = [attendances()[0]];
		const root = await afterBaseline([], 'everyone');
		const items = await runPoll({
			parameters: parameters('everyone'),
			requests: [attendanceAt(annaOnly), ...linkPages(LINKS_PATH, [[guestLink()]]), roomRequest()],
			staticData: root,
		});
		expect(idsOf(items)).toEqual([ANNA_TODAY]);

		const guestsOnly = await afterBaseline([]);
		expect(
			await runPoll({
				parameters: parameters(),
				requests: [attendanceAt(annaOnly), ...linkPages(LINKS_PATH, [[guestLink()]])],
				staticData: guestsOnly,
			}),
		).toBeNull();
	});

	it('emits a guest whose userId has another layout with its link data, once per UTC day', async () => {
		// Byte 10 of this userId is 0x2f, not 0x18.
		const guestId = '5d6e7f80-91a2-5b3c-8d4e-2f5a6b7c8d9e';
		const root = await afterBaseline([]);
		const items = await runPoll({
			parameters: parameters(),
			requests: [
				attendanceAt([
					{
						userId: guestId,
						attendances: [session('2026-10-07T09:50:00Z', '2026-10-07T09:58:00Z')],
					},
				]),
				...linkPages(LINKS_PATH, [
					[guestLink({ id: linkIdFor(2), userId: guestId.toUpperCase() })],
				]),
				roomRequest(),
			],
			staticData: root,
		});
		expect(
			items?.map((item: IDataObject) => [item.id, item.attendeeType, item.guestLinkId]),
		).toEqual([[`${guestId}:2026-10-07`, 'guest_link', linkIdFor(2)]]);
	});

	it('gives a guest one item over several days, and other people one item per UTC day', async () => {
		const yesterday: ApiUserAttendances[] = [
			{
				userId: userIdFor(1),
				attendances: [session('2026-10-06T23:30:00Z', '2026-10-06T23:50:00Z')],
			},
			{
				userId: ADVISOR_USER_ID,
				attendances: [session('2026-10-06T22:30:00Z', '2026-10-06T23:10:00Z', 'Anna')],
			},
		];
		const root = await afterBaseline(yesterday, 'everyone');
		expect(storedSeen(root)?.[`${ADVISOR_USER_ID}:2026-10-06`]).toBe(
			Date.parse('2026-10-06T00:00:00.000Z') + 73 * HOUR,
		);

		const today: ApiUserAttendances[] = [
			{
				userId: userIdFor(1),
				attendances: [
					...yesterday[0].attendances,
					session('2026-10-07T00:10:00Z', '2026-10-07T00:20:00Z'),
				],
			},
			{
				userId: ADVISOR_USER_ID,
				attendances: [
					...yesterday[1].attendances,
					session('2026-10-07T07:00:00Z', '2026-10-07T07:30:00Z', 'Anna'),
				],
			},
		];
		const items = await runPoll({
			parameters: parameters('everyone'),
			requests: [attendanceAt(today), ...linkPages(LINKS_PATH, [[guestOneLink()]]), roomRequest()],
			staticData: root,
		});
		expect(items?.map((item: IDataObject) => [item.id, item.totalMinutes])).toEqual([
			[ANNA_TODAY, 30],
		]);
	});

	it('keeps a guest seen for 40 days after the last poll that lists the guest, and not again later', async () => {
		const root = await afterBaseline(attendances());
		const later = NOW + HOUR;
		jest.setSystemTime(later);
		const laterVisit: ApiUserAttendances = {
			userId: GUEST_USER_ID,
			attendances: [session('2026-10-07T10:30:00Z', '0001-01-01T00:00:00Z', 'Jane Doe')],
		};
		expect(
			await runPoll({
				parameters: parameters(),
				requests: [attendanceAt([...attendances(), laterVisit], later)],
				staticData: root,
			}),
		).toBeNull();
		expect(storedSeen(root)?.[GUEST_USER_ID]).toBe(later + 40 * DAY);
	});

	it('triggers again for a guest that it has not seen for more than 40 days, as its notice says', async () => {
		const notice = newAttendee.fields.find((field) => field.name === 'newAttendeeNotice');
		expect(notice?.displayName).toContain(
			'unless this trigger has not seen the guest for more than 40 days',
		);
		expect(GUEST_SEEN_MS).toBe(40 * DAY);

		const root = await afterBaseline([guestOne]);
		const expiry = NOW + 40 * DAY;
		expect(storedSeen(root)).toEqual({ [userIdFor(1)]: expiry });

		// The first poll after the expiry forgets the guest.
		jest.setSystemTime(expiry + 60 * 1000);
		expect(
			await runPoll({
				parameters: parameters(),
				requests: [attendanceAt([], expiry + 60 * 1000)],
				staticData: root,
			}),
		).toBeNull();
		expect(storedSeen(root)).toEqual({});

		const back = Date.parse('2026-11-17T10:00:00.000Z');
		expect(back).toBe(expiry + DAY);
		jest.setSystemTime(back);
		const items = await runPoll({
			parameters: parameters(),
			requests: [
				attendanceAt(
					[
						{
							userId: userIdFor(1),
							attendances: [session('2026-11-17T09:00:00Z', '2026-11-17T09:30:00Z', 'Guest One')],
						},
					],
					back,
				),
				...linkPages(LINKS_PATH, [[guestOneLink()]]),
				roomRequest(),
			],
			staticData: root,
		});
		expect(idsOf(items)).toEqual([userIdFor(1)]);
		expect(items?.[0]).toMatchObject({ guestLinkId: linkIdFor(1), totalMinutes: 30 });
	});

	it('records a new baseline when Attendees changes', async () => {
		const root = await afterBaseline(attendances());
		expect(
			await runPoll({
				parameters: parameters('everyone'),
				requests: [attendanceAt([...attendances(), guestOne])],
				staticData: root,
			}),
		).toBeNull();
		expect(storedData(root)?.configKey).toBe(
			`["newAttendee","credential-1","company-1","${ROOM_ID}","everyone"]`,
		);
	});

	it('returns the newest 3 attendees of the last 24 hours in a manual run, seen or not', async () => {
		const items = await runPoll({
			parameters: parameters('everyone'),
			mode: 'manual',
			requests: [
				attendanceAt([
					...attendances(),
					{
						userId: userIdFor(2),
						attendances: [session('2026-10-07T07:00:00Z', '2026-10-07T07:10:00Z')],
					},
				]),
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
		});
		expect(idsOf(items)).toEqual([VISITOR_USER_ID, GUEST_USER_ID, ANNA_TODAY]);
		expect(items?.[0]).toMatchObject({ roomName: ROOM_NAME });
	});

	it('returns nothing in a manual run when nobody was in the room', async () => {
		expect(
			await runPoll({ parameters: parameters(), mode: 'manual', requests: [attendanceAt([])] }),
		).toBeNull();
	});

	it('explains a 403 from the attendance request', async () => {
		const error = await errorOf(
			runPoll({
				parameters: parameters(),
				requests: [
					{
						method: 'GET',
						path: `/v2/rooms/${ROOM_ID}/attendances`,
						qs: { from: new Date(NOW - DAY).toISOString(), to: new Date(NOW).toISOString() },
						respond: { status: 403, body: problem403 },
					},
				],
				staticData: staticDataRoot(),
			}),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ message: ATTENDANCE_DENIED_MESSAGE, httpCode: '403' });
	});

	it('requires a room and a known Attendees value before any request', async () => {
		const noRoom = await errorOf(
			runPoll({ parameters: { event: 'newAttendee', roomId: locator(' ') } }),
		);
		expect(noRoom).toBeInstanceOf(NodeOperationError);
		expect(noRoom.message).toBe('Room is required.');

		const badScope = await errorOf(runPoll({ parameters: parameters('guests') }));
		expect(badScope.message).toBe('Attendees must be People with a Guest Link or Everyone.');
	});
});
