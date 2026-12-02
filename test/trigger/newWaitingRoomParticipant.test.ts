// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New Participant in Waiting Room. The participant fixture holds, at NOW: Jane (the guest
// of the guest link fixture) waiting since 08:52:40 after a reconnect, a group link visitor waiting
// since 08:57, the advisor Anna in the main room since 08:30, and Max, a guest without a guest link
// of this room, on break in a breakout room since 08:40.
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import visitAttendancesFixture from '../fixtures/participants/attendances.json';
import participantsFixture from '../fixtures/participants/participants.json';
import {
	PARTICIPANTS_DENIED_MESSAGE,
	WAITING_ROOM_OFF_MESSAGE,
} from '../../nodes/Alfaview/domain/participants';
import {
	ADVISOR_USER_ID,
	attendanceRequest,
	GUEST_USER_ID,
	session,
	VISITOR_USER_ID,
} from '../helpers/attendance';
import { pollContext, staticDataRoot, type PollContextOptions } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import {
	GUEST_LINK_ID,
	guestLink,
	linkPages,
	room,
	ROOM_ID,
	ROOM_NAME,
	roomRequest,
} from '../helpers/links';
import { errorOf, locator } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';
import { idsOf, poll, runPoll, storedData, storedSeen } from '../helpers/trigger';

const NOW = Date.parse('2026-10-07T09:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ROOM_PATH = `/v2/rooms/${ROOM_ID}`;
const LINKS_PATH = `${ROOM_PATH}/guest-links`;
const OPEN = '0001-01-01T00:00:00Z';

const JANE_VISIT_START = '2026-10-07T08:52:40.000Z';
const VISITOR_VISIT_START = '2026-10-07T08:57:00.000Z';
const JANE_ID = `${GUEST_USER_ID}|${JANE_VISIT_START}`;
const VISITOR_ID = `${VISITOR_USER_ID}|${VISITOR_VISIT_START}`;
const ANNA_ID = `${ADVISOR_USER_ID}|2026-10-07T08:30:00.000Z`;
const MAX_ID = '4a5b6c7d-8e9f-5a0b-9c1d-18e2f3a4b5c6|2026-10-07T08:40:00.000Z';

type SubroomParticipants = { subRoomId: string; participants: Record<string, unknown>[] | null };

const groups = () => fixture(participantsFixture) as SubroomParticipants[];
const visits = () => fixture(visitAttendancesFixture);

/** Returns the fixture with every person in a waiting room of their own. */
const everyoneWaiting = () =>
	groups().map((group) => ({
		...group,
		participants: (group.participants ?? []).map((person) => ({ ...person, inWaitingRoom: true })),
	}));

/** Returns the fixture without the people who wait: the advisor and the guest on break. */
const nobodyWaiting = () =>
	groups().filter((group) => group.participants?.[0]?.inWaitingRoom !== true);

/** Returns the groups of `list` that hold a person of `userIds`. */
const only = (list: SubroomParticipants[], ...userIds: string[]) =>
	list.filter((group) =>
		(group.participants ?? []).some((person) => userIds.includes(person.userId as string)),
	);

function participantsRequest(body: unknown, status = 200): ExpectedRequest {
	return { method: 'GET', path: `${ROOM_PATH}/participants`, respond: { status, body } };
}

/** Returns the attendance request of a poll at `now`: the last 24 hours. */
function visitRequest(body: unknown, now = NOW): ExpectedRequest {
	return attendanceRequest(
		ROOM_ID,
		new Date(now - DAY).toISOString(),
		new Date(now).toISOString(),
		body,
	);
}

const parameters = (participantScope?: string) => ({
	event: 'newWaitingRoomParticipant',
	roomId: locator(ROOM_ID),
	...(participantScope !== undefined ? { participantScope } : {}),
});

/** Returns a static data root after the baseline poll with nobody waiting. */
async function emptyBaseline(participantScope?: string) {
	const root = staticDataRoot();
	expect(
		await runPoll({
			parameters: parameters(participantScope),
			requests: [participantsRequest(nobodyWaiting())],
			staticData: root,
		}),
	).toBeNull();
	return root;
}

async function pollWithLogger(options: PollContextOptions) {
	const ctx = pollContext(options);
	const items = await poll(ctx);
	return { items, info: ctx.logger.info.mock.calls.map((call) => call[0]) };
}

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('New Participant in Waiting Room', () => {
	it('records each waiting visit at the baseline, without guest link or room requests', async () => {
		const root = staticDataRoot();
		expect(
			await runPoll({
				parameters: parameters(),
				requests: [participantsRequest(groups()), visitRequest(visits())],
				staticData: root,
			}),
		).toBeNull();
		expect(storedSeen(root)).toEqual({
			[JANE_ID]: Date.parse(JANE_VISIT_START) + 49 * HOUR,
			[VISITOR_ID]: Date.parse(VISITOR_VISIT_START) + 49 * HOUR,
		});
		expect(storedData(root)?.configKey).toBe(
			`["newWaitingRoomParticipant","credential-1","company-1","${ROOM_ID}","everyone"]`,
		);
	});

	it('emits the people who start waiting, oldest visit first, with their guest links and the room name', async () => {
		const root = await emptyBaseline();
		const items = await runPoll({
			parameters: parameters(),
			requests: [
				participantsRequest(groups()),
				visitRequest(visits()),
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
			staticData: root,
		});
		expect(idsOf(items)).toEqual([JANE_ID, VISITOR_ID]);
		expect(items?.[0]).toEqual({
			id: JANE_ID,
			userId: GUEST_USER_ID,
			roomId: ROOM_ID,
			roomName: ROOM_NAME,
			participantType: 'guest_link',
			displayName: 'Jane Doe',
			emailAddress: 'jane.doe@example.com',
			guestLinkId: GUEST_LINK_ID,
			guestLinkOrigin: 'Zapier',
			guestLinkValidFrom: '2026-10-07T08:45:00.000Z',
			guestLinkValidUntil: '2026-10-07T10:15:00.000Z',
			connectedAt: JANE_VISIT_START,
			inWaitingRoom: true,
			roomUserCount: 1,
			subroomId: null,
			onBreak: false,
			isGuest: true,
			isSpectator: false,
			isDialIn: false,
		});
		expect(items?.[1]).toMatchObject({ participantType: 'guest', guestLinkId: null });
	});

	it('reads guest links and names only for unseen people', async () => {
		const root = staticDataRoot();
		await runPoll({
			parameters: parameters(),
			requests: [participantsRequest(groups()), visitRequest(visits())],
			staticData: root,
		});
		const annaWaits = groups().map((group) =>
			group.participants?.[0]?.userId === ADVISOR_USER_ID
				? { ...group, participants: [{ ...group.participants[0], inWaitingRoom: true }] }
				: group,
		);
		const items = await runPoll({
			parameters: parameters(),
			requests: [participantsRequest(annaWaits), visitRequest(visits()), roomRequest()],
			staticData: root,
		});
		expect(items).toEqual([
			expect.objectContaining({
				id: ANNA_ID,
				participantType: 'user',
				displayName: 'Anna Example',
				inWaitingRoom: true,
				roomUserCount: 0,
			}),
		]);
	});

	it('makes one request when nobody waits', async () => {
		const root = await emptyBaseline();
		expect(
			await runPoll({
				parameters: parameters(),
				requests: [participantsRequest(nobodyWaiting())],
				staticData: root,
			}),
		).toBeNull();
	});

	it('keeps the ID of a visit across a reconnect, and gives a later visit a new ID', async () => {
		const janeWaits = () => participantsRequest(only(groups(), GUEST_USER_ID));
		const first = session('2026-10-07T08:52:40Z', OPEN, 'Jane Doe');
		const janeSessions = (sessions: ReturnType<typeof session>[], now: number) =>
			visitRequest([{ userId: GUEST_USER_ID, attendances: sessions }], now);

		jest.setSystemTime(Date.parse('2026-10-07T08:52:50Z'));
		const root = staticDataRoot();
		await runPoll({
			parameters: parameters(),
			requests: [participantsRequest(nobodyWaiting())],
			staticData: root,
		});

		let now = Date.parse('2026-10-07T08:53:00Z');
		jest.setSystemTime(now);
		const firstPoll = await runPoll({
			parameters: parameters(),
			requests: [
				janeWaits(),
				janeSessions([first], now),
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
			staticData: root,
		});
		expect(idsOf(firstPoll)).toEqual([JANE_ID]);

		now = Date.parse('2026-10-07T08:55:00Z');
		jest.setSystemTime(now);
		const reconnected = [
			{ ...first, to: '2026-10-07T08:53:10Z' },
			session('2026-10-07T08:54:00Z', OPEN, 'Jane Doe'),
		];
		expect(
			await runPoll({
				parameters: parameters(),
				requests: [janeWaits(), janeSessions(reconnected, now)],
				staticData: root,
			}),
		).toBeNull();

		now = Date.parse('2026-10-07T11:00:00Z');
		jest.setSystemTime(now);
		const laterVisit = await runPoll({
			parameters: parameters(),
			requests: [
				janeWaits(),
				janeSessions(
					[
						{ ...first, to: '2026-10-07T08:53:10Z' },
						session('2026-10-07T08:54:00Z', '2026-10-07T09:40:00Z', 'Jane Doe'),
						session('2026-10-07T10:58:00Z', OPEN, 'Jane Doe'),
					],
					now,
				),
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
			staticData: root,
		});
		expect(idsOf(laterVisit)).toEqual([`${GUEST_USER_ID}|2026-10-07T10:58:00.000Z`]);
	});

	it('skips and logs a visit that alfaview has not recorded yet, and emits it once it is recorded', async () => {
		const root = await emptyBaseline();
		const withoutVisitor = visits().filter((entry) => entry.userId !== VISITOR_USER_ID);
		const first = await pollWithLogger({
			parameters: parameters(),
			requests: [
				participantsRequest(groups()),
				visitRequest(withoutVisitor),
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
			staticData: root,
		});
		expect(idsOf(first.items)).toEqual([JANE_ID]);
		expect(first.info).toEqual([
			`Skipped ${VISITOR_USER_ID}: alfaview has not recorded this visit yet.`,
		]);
		expect(Object.keys(storedSeen(root) ?? {})).toEqual([JANE_ID]);

		const second = await runPoll({
			parameters: parameters(),
			requests: [
				participantsRequest(groups()),
				visitRequest(visits()),
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
			staticData: root,
		});
		expect(idsOf(second)).toEqual([VISITOR_ID]);
	});

	it('with People with a Guest Link leaves out the group link visitor, who stays unseen', async () => {
		const root = await emptyBaseline('guest_links');
		const first = await runPoll({
			parameters: parameters('guest_links'),
			requests: [
				participantsRequest(groups()),
				visitRequest(visits()),
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
			staticData: root,
		});
		expect(idsOf(first)).toEqual([JANE_ID]);
		expect(Object.keys(storedSeen(root) ?? {})).toEqual([JANE_ID]);
	});

	it('records a new baseline when Participants changes', async () => {
		const root = await emptyBaseline();
		expect(
			await runPoll({
				parameters: parameters('guests'),
				requests: [participantsRequest(groups()), visitRequest(visits())],
				staticData: root,
			}),
		).toBeNull();
		expect(storedData(root)?.configKey).toMatch(/,"guests"\]$/);
	});

	it('returns up to 3 people, newest visit first, in a manual run', async () => {
		const items = await runPoll({
			parameters: parameters(),
			mode: 'manual',
			requests: [
				participantsRequest(everyoneWaiting()),
				visitRequest(visits()),
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
		});
		expect(idsOf(items)).toEqual([VISITOR_ID, JANE_ID, MAX_ID]);
	});

	it('fails a manual run with nobody waiting in a room whose waiting room is off', async () => {
		const error = await errorOf(
			runPoll({
				parameters: parameters(),
				mode: 'manual',
				requests: [
					participantsRequest(nobodyWaiting()),
					{
						method: 'GET',
						path: ROOM_PATH,
						respond: { status: 200, body: room(ROOM_ID, { waitingRoomEnabled: false }) },
					},
				],
			}),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(WAITING_ROOM_OFF_MESSAGE);
	});

	it('gives no data in a manual run with nobody waiting when the waiting room is on or the room read fails', async () => {
		const manual = (roomAnswer: ExpectedRequest['respond']) =>
			runPoll({
				parameters: parameters(),
				mode: 'manual',
				requests: [
					participantsRequest(nobodyWaiting()),
					{ method: 'GET', path: ROOM_PATH, respond: roomAnswer },
				],
			});
		expect(await manual({ status: 200, body: room() })).toBeNull();
		expect(await manual({ status: 403, body: problem403 })).toBeNull();
		expect(
			await manual({ status: 200, body: room(ROOM_ID, { waitingRoomEnabled: undefined }) }),
		).toBeNull();
	});

	it('explains a 403 of the participants', async () => {
		const error = await errorOf(
			runPoll({
				parameters: parameters(),
				requests: [participantsRequest(problem403, 403)],
				staticData: staticDataRoot(),
			}),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe(PARTICIPANTS_DENIED_MESSAGE);
	});

	it('requires a room and a known Participants value before any request', async () => {
		const noRoom = await errorOf(
			runPoll({ parameters: { event: 'newWaitingRoomParticipant', roomId: locator('') } }),
		);
		expect(noRoom.message).toBe('Room is required.');
		const badScope = await errorOf(runPoll({ parameters: parameters('all') }));
		expect(badScope.message).toBe(
			'Participants must be People with a Guest Link, Guests or Everyone.',
		);
	});
});
