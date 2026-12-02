// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem422 from '../fixtures/core/problem-422.json';
import visitAttendancesFixture from '../fixtures/participants/attendances.json';
import participantsFixture from '../fixtures/participants/participants.json';
import {
	ADVISOR_USER_ID,
	attendanceRequest,
	GUEST_USER_ID,
	userIdFor,
	VISITOR_USER_ID,
} from '../helpers/attendance';
import { executeContext } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import {
	GUEST_LINK_ID,
	guestLink,
	linkPages,
	ROOM_ID,
	ROOM_NAME,
	roomRequest,
} from '../helpers/links';
import { errorOf, execute, locator, runNode } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';

const NOW = Date.parse('2026-10-07T09:00:00.000Z');
const WINDOW_FROM = '2026-10-06T09:00:00.000Z';
const WINDOW_TO = '2026-10-07T09:00:00.000Z';
const PARTICIPANTS_PATH = `/v2/rooms/${ROOM_ID}/participants`;
const LINKS_PATH = `/v2/rooms/${ROOM_ID}/guest-links`;

/** A guest without a guest link of the room, on break in a breakout room. */
const BREAK_GUEST_USER_ID = '4a5b6c7d-8e9f-5a0b-9c1d-18e2f3a4b5c6';
const JANE_WAITING_ROOM_ID = '5e6f7a8b-9c0d-5e1f-8a2b-23c4d5e6f7a8';
const JANE_VISIT_START = '2026-10-07T08:52:40.000Z';

type SubroomParticipants = { subRoomId: string; participants: Record<string, unknown>[] | null };

const groups = () => fixture(participantsFixture) as SubroomParticipants[];

/** Jane, the guest of the guest link fixture, waiting since 08:52:40. Anna is in the room. */
const JANE_OUTPUT = {
	id: `${GUEST_USER_ID}|${JANE_VISIT_START}`,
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
};

/** Returns the participant fixture while the advisor Anna talks to Jane in Jane's waiting room. */
function withAdvisorInJanesWaitingRoom(): SubroomParticipants[] {
	const all = groups();
	const anna = all
		.flatMap((group) => group.participants ?? [])
		.find((participant) => participant.userId === ADVISOR_USER_ID) as Record<string, unknown>;
	return all
		.filter((group) => group.participants?.[0]?.userId !== ADVISOR_USER_ID)
		.map((group) =>
			group.subRoomId === JANE_WAITING_ROOM_ID
				? {
						...group,
						participants: [...(group.participants ?? []), { ...anna, inWaitingRoom: true }],
					}
				: group,
		);
}

const participantsRequest = (
	respond: ExpectedRequest['respond'] = { status: 200, body: groups() },
): ExpectedRequest => ({ method: 'GET', path: PARTICIPANTS_PATH, respond });

const visitRequest = (body: unknown = fixture(visitAttendancesFixture)) =>
	attendanceRequest(ROOM_ID, WINDOW_FROM, WINDOW_TO, body);

/** Returns the reads of the operation for the participant fixture after the participant list. */
const enrichment = (links: object[] = [guestLink()]): ExpectedRequest[] => [
	visitRequest(),
	...linkPages(LINKS_PATH, [links]),
];

const getMany = (parameters: Record<string, unknown>, requests: ExpectedRequest[] = []) =>
	runNode({
		parameters: {
			resource: 'participant',
			operation: 'getAll',
			roomId: locator(ROOM_ID),
			...parameters,
		},
		requests,
	});

const userIds = (outputs: { userId?: unknown }[]) => outputs.map((output) => output.userId);

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('Participant > Get Many', () => {
	it('finds everyone in the room and its waiting room: the waiting room first, then the longest wait first', async () => {
		const outputs = await getMany({}, [participantsRequest(), ...enrichment(), roomRequest()]);
		expect(userIds(outputs)).toEqual([
			GUEST_USER_ID,
			VISITOR_USER_ID,
			ADVISOR_USER_ID,
			BREAK_GUEST_USER_ID,
		]);
		expect(outputs[0]).toEqual(JANE_OUTPUT);
		expect(Object.keys(outputs[0])).toEqual(Object.keys(JANE_OUTPUT));
	});

	it.each([
		['waiting_room', [GUEST_USER_ID, VISITOR_USER_ID]],
		['ROOM', [ADVISOR_USER_ID, BREAK_GUEST_USER_ID]],
	])(
		'finds only the people of the Location %s, and counts the room users of the full list',
		async (location, expected) => {
			const outputs = await getMany({ filters: { location } }, [
				participantsRequest(),
				...enrichment(),
				roomRequest(),
			]);
			expect(userIds(outputs)).toEqual(expected);
			expect(outputs.every((output) => output.roomUserCount === 1)).toBe(true);
		},
	);

	it('finds an advisor who talks to a client in the waiting room in the room, not in the waiting room', async () => {
		const answer = { status: 200, body: withAdvisorInJanesWaitingRoom() };
		const everyone = await getMany({}, [
			participantsRequest(answer),
			...enrichment(),
			roomRequest(),
		]);
		expect(everyone[2]).toMatchObject({
			userId: ADVISOR_USER_ID,
			participantType: 'user',
			inWaitingRoom: false,
			subroomId: null,
			roomUserCount: 1,
		});
		expect(
			userIds(
				await getMany({ filters: { location: 'waiting_room' } }, [
					participantsRequest(answer),
					...enrichment(),
					roomRequest(),
				]),
			),
		).toEqual([GUEST_USER_ID, VISITOR_USER_ID]);
	});

	it('gives no item without further requests when nobody is in the chosen place', async () => {
		const nobodyWaits = groups().filter((group) => group.participants?.[0]?.inWaitingRoom !== true);
		expect(
			await getMany({ filters: { location: 'waiting_room' } }, [
				participantsRequest({ status: 200, body: nobodyWaits }),
			]),
		).toEqual([]);
	});

	it('finds the guest whose guest link has the email address, in any case', async () => {
		expect(
			userIds(
				await getMany({ filters: { emailAddress: ' JANE.DOE@example.com ' } }, [
					participantsRequest(),
					...enrichment([guestLink({ emailAddress: 'Jane.Doe@Example.com' })]),
					roomRequest(),
				]),
			),
		).toEqual([GUEST_USER_ID]);

		expect(
			await getMany({ filters: { emailAddress: 'max@example.com' } }, [
				participantsRequest(),
				...enrichment(),
			]),
		).toEqual([]);
	});

	it('gives no item when alfaview does not find the room', async () => {
		expect(await getMany({}, [participantsRequest({ status: 404, body: problem404 })])).toEqual([]);
	});

	it('fails on 403 with the missing room permission Join', async () => {
		const error = await errorOf(
			getMany({}, [participantsRequest({ status: 403, body: problem403 })]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message:
				"alfaview did not list the people in this room. The API key's user needs the room permission Join in this room. Give it in alfaview, or with Room Permission > Add.",
			httpCode: '403',
		});
	});

	it('shows the general error for 422', async () => {
		const error = await errorOf(
			getMany({}, [participantsRequest({ status: 422, body: problem422 })]),
		);
		expect(error).toMatchObject({ httpCode: '422' });
	});

	it('gives connectedAt null and the userId as ID when the attendance request fails, and logs it', async () => {
		const ctx = executeContext({
			parameters: { resource: 'participant', operation: 'getAll', roomId: locator(ROOM_ID) },
			requests: [
				participantsRequest(),
				{ ...visitRequest(), respond: { status: 403, body: problem403 } },
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
		});
		const outputs = (await execute(ctx)).map((item) => item.json);
		// Without a visit start, the order is by name: the visitor and the advisor have none here.
		expect(outputs.map((output) => [output.id, output.connectedAt, output.displayName])).toEqual([
			[VISITOR_USER_ID, null, null],
			[GUEST_USER_ID, null, 'Jane Doe'],
			[ADVISOR_USER_ID, null, null],
			[BREAK_GUEST_USER_ID, null, 'Max Mustermann'],
		]);
		expect(ctx.logger.warn).toHaveBeenCalledTimes(1);
	});

	describe('Return All and Limit', () => {
		const sixtyGuests = () => [
			{
				subRoomId: '00000000-0000-0000-0000-000000000000',
				participants: Array.from({ length: 60 }, (_, index) => ({
					userId: userIdFor(index),
					displayName: `Guest ${String(index).padStart(2, '0')}`,
					onBreak: false,
					inWaitingRoom: false,
					isGuest: true,
					isSpectator: false,
					isDialIn: false,
				})),
			},
		];
		const requests = (): ExpectedRequest[] => [
			participantsRequest({ status: 200, body: sixtyGuests() }),
			visitRequest([]),
			...linkPages(LINKS_PATH, [[]]),
			roomRequest(),
		];

		it('returns 50 people by default', async () => {
			const outputs = await getMany({}, requests());
			expect(outputs).toHaveLength(50);
			expect(outputs[0].displayName).toBe('Guest 00');
			expect(outputs[49].displayName).toBe('Guest 49');
		});

		it('returns everyone with Return All', async () => {
			expect(await getMany({ returnAll: true, limit: 2 }, requests())).toHaveLength(60);
		});

		it('returns the first people up to the Limit, after the sort', async () => {
			const outputs = await getMany({ returnAll: false, limit: 2 }, requests());
			expect(outputs.map((output) => output.displayName)).toEqual(['Guest 00', 'Guest 01']);
		});
	});

	it.each([
		[{ roomId: locator(''), filters: { location: 'lobby' } }, 'Room is required.'],
		[{ filters: { location: 'lobby' } }, 'Location must be In the Waiting Room or In the Room.'],
		[{ filters: { emailAddress: ['a@example.com'] } }, 'Email Address must be text.'],
		[{ limit: 'many' }, 'Limit must be a whole number.'],
	])('checks %p in order, before any request', async (parameters, message) => {
		const error = await errorOf(getMany(parameters));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});
});
