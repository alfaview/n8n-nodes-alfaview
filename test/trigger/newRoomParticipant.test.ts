// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New Participant in Room. The participant fixture holds, at NOW: Jane and a group link
// visitor waiting, the advisor Anna in the main room since 08:30, and Max, a guest without a guest
// link of this room, on break since 08:40.
import visitAttendancesFixture from '../fixtures/participants/attendances.json';
import participantsFixture from '../fixtures/participants/participants.json';
import { ADVISOR_USER_ID, attendanceRequest, GUEST_USER_ID } from '../helpers/attendance';
import { staticDataRoot } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import { guestLink, linkPages, ROOM_ID, ROOM_NAME, roomRequest } from '../helpers/links';
import { locator } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';
import { idsOf, runPoll, storedData, storedSeen } from '../helpers/trigger';

const NOW = Date.parse('2026-10-07T09:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const ROOM_PATH = `/v2/rooms/${ROOM_ID}`;
const LINKS_PATH = `${ROOM_PATH}/guest-links`;

const JANE_ID = `${GUEST_USER_ID}|2026-10-07T08:52:40.000Z`;
const ANNA_ID = `${ADVISOR_USER_ID}|2026-10-07T08:30:00.000Z`;
const MAX_ID = '4a5b6c7d-8e9f-5a0b-9c1d-18e2f3a4b5c6|2026-10-07T08:40:00.000Z';

type SubroomParticipants = { subRoomId: string; participants: Record<string, unknown>[] | null };

const groups = () => fixture(participantsFixture) as SubroomParticipants[];

/** Returns the fixture after Jane is let in: she joins the main room and waits no more. */
const janeLetIn = () =>
	groups().map((group) => ({
		...group,
		participants: (group.participants ?? []).map((person) =>
			person.userId === GUEST_USER_ID ? { ...person, inWaitingRoom: false } : person,
		),
	}));

const nobodyInRoom = () =>
	groups().filter((group) => group.participants?.[0]?.inWaitingRoom === true);

function participantsRequest(body: unknown): ExpectedRequest {
	return { method: 'GET', path: `${ROOM_PATH}/participants`, respond: { status: 200, body } };
}

const visitRequest = () =>
	attendanceRequest(
		ROOM_ID,
		'2026-10-06T09:00:00.000Z',
		'2026-10-07T09:00:00.000Z',
		fixture(visitAttendancesFixture),
	);

const parameters = (participantScope?: string) => ({
	event: 'newRoomParticipant',
	roomId: locator(ROOM_ID),
	...(participantScope !== undefined ? { participantScope } : {}),
});

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('New Participant in Room', () => {
	it('watches guests by default: records Max at the baseline, then emits Jane once she is let in', async () => {
		const root = staticDataRoot();
		expect(
			await runPoll({
				parameters: parameters(),
				requests: [participantsRequest(groups()), visitRequest()],
				staticData: root,
			}),
		).toBeNull();
		expect(storedSeen(root)).toEqual({
			[MAX_ID]: Date.parse('2026-10-07T08:40:00.000Z') + 49 * HOUR,
		});
		expect(storedData(root)?.configKey).toMatch(/,"guests"\]$/);

		const items = await runPoll({
			parameters: parameters(),
			requests: [
				participantsRequest(janeLetIn()),
				visitRequest(),
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
			staticData: root,
		});
		expect(items).toEqual([
			expect.objectContaining({
				id: JANE_ID,
				participantType: 'guest_link',
				inWaitingRoom: false,
				roomName: ROOM_NAME,
				roomUserCount: 1,
			}),
		]);
	});

	it('with Everyone also emits company users, oldest visit first', async () => {
		const root = staticDataRoot();
		await runPoll({
			parameters: parameters('everyone'),
			requests: [participantsRequest(nobodyInRoom())],
			staticData: root,
		});
		const items = await runPoll({
			parameters: parameters('everyone'),
			requests: [
				participantsRequest(groups()),
				visitRequest(),
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
			staticData: root,
		});
		expect(idsOf(items)).toEqual([ANNA_ID, MAX_ID]);
	});

	it('returns the people in the room in a manual run, and reads no room when nobody is there', async () => {
		const items = await runPoll({
			parameters: parameters('everyone'),
			mode: 'manual',
			requests: [
				participantsRequest(groups()),
				visitRequest(),
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
		});
		expect(idsOf(items)).toEqual([MAX_ID, ANNA_ID]);

		expect(
			await runPoll({
				parameters: parameters(),
				mode: 'manual',
				requests: [participantsRequest(nobodyInRoom())],
			}),
		).toBeNull();
	});
});
