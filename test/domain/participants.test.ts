// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The n8n parts of the participant module: the texts that name an n8n operation, the participant
// request, and the outputs with their requests and log lines.
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem500 from '../fixtures/core/problem-500.json';
import visitAttendancesFixture from '../fixtures/participants/attendances.json';
import participantsFixture from '../fixtures/participants/participants.json';
import type { ApiUserAttendances } from '../../nodes/Alfaview/domain/attendance';
import {
	listParticipants,
	participantOutputs,
	PARTICIPANTS_DENIED_MESSAGE,
	VISIT_WINDOW_MS,
	WAITING_ROOM_OFF_MESSAGE,
	type ParticipantOutput,
	type ParticipantScope,
	type RoomParticipant,
} from '../../nodes/Alfaview/domain/participants';
import { createLookups } from '../../nodes/Alfaview/lookups';
import { ADVISOR_USER_ID, GUEST_USER_ID, VISITOR_USER_ID } from '../helpers/attendance';
import { executeContext } from '../helpers/context';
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
import type { ExpectedRequest } from '../helpers/requests';

const NOW = Date.parse('2026-10-07T09:00:00.000Z');
const WINDOW_FROM = '2026-10-06T09:00:00.000Z';
const WINDOW_TO = '2026-10-07T09:00:00.000Z';
const LINKS_PATH = `/v2/rooms/${ROOM_ID}/guest-links`;
const PARTICIPANTS_PATH = `/v2/rooms/${ROOM_ID}/participants`;

/**
 * A guest without a guest link of the room, on break in a breakout room. The userId has the guest
 * layout, with 0x18 in byte 10.
 */
const BREAK_GUEST_USER_ID = '4a5b6c7d-8e9f-5a0b-9c1d-18e2f3a4b5c6';
const JANE_WAITING_ROOM_ID = '5e6f7a8b-9c0d-5e1f-8a2b-23c4d5e6f7a8';
const VISITOR_WAITING_ROOM_ID = '7c8d9e0f-1a2b-5c3d-8e4f-23a6b7c8d9e0';
const BREAKOUT_ID = '2d4f6a8c-1e3b-5d7f-9a0c-2e4f6a8c0e11';
const JANE_VISIT_START = '2026-10-07T08:52:40.000Z';

type SubroomParticipants = { subRoomId: string; participants: Record<string, unknown>[] | null };

const groups = () => fixture(participantsFixture) as SubroomParticipants[];
const visits = () => fixture(visitAttendancesFixture) as ApiUserAttendances[];

/** The participant fixture as flattenParticipants reads it: each waiting room holds one person. */
const everyone = (): RoomParticipant[] =>
	groups().flatMap((group) =>
		(group.participants ?? []).map(
			(participant) =>
				({
					...participant,
					subRoomId: group.subRoomId,
					waiting: participant.inWaitingRoom === true,
				}) as RoomParticipant,
		),
	);

const person = (userId: string): RoomParticipant => {
	const found = everyone().find((participant) => participant.userId === userId);
	if (found === undefined) throw new Error(`No participant ${userId} in the fixture.`);
	return found;
};

const participantsRequest = (respond: ExpectedRequest['respond'], path = PARTICIPANTS_PATH) => ({
	method: 'GET' as const,
	path,
	respond,
});

const visitRequest = (body: unknown): ExpectedRequest => ({
	method: 'GET',
	path: `/v2/rooms/${ROOM_ID}/attendances`,
	qs: { from: WINDOW_FROM, to: WINDOW_TO },
	respond: { status: 200, body },
});

/** Jane, the guest of the guest link fixture, waiting since 08:52:40. */
const JANE_OUTPUT: ParticipantOutput = {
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
	roomUserCount: 0,
	subroomId: null,
	onBreak: false,
	isGuest: true,
	isSpectator: false,
	isDialIn: false,
};

describe('constants and messages', () => {
	it('keep the visit window and name the n8n operations', () => {
		expect(VISIT_WINDOW_MS).toBe(24 * 60 * 60 * 1000);
		expect(PARTICIPANTS_DENIED_MESSAGE).toBe(
			"alfaview did not list the people in this room. The API key's user needs the room permission Join in this room. Give it in alfaview, or with Room Permission > Add.",
		);
		expect(WAITING_ROOM_OFF_MESSAGE).toBe(
			'This room has no waiting room. Turn on Enable Waiting Room with Room > Update or in alfaview.',
		);
	});
});

describe('listParticipants', () => {
	it('reads the participants of the room, one entry per person with the subRoomId of its group', async () => {
		const ctx = executeContext({
			requests: [participantsRequest({ status: 200, body: groups() })],
		});
		const participants = await listParticipants(ctx, ROOM_ID);
		expect(participants.map((participant) => [participant.userId, participant.subRoomId])).toEqual([
			[GUEST_USER_ID, JANE_WAITING_ROOM_ID],
			[VISITOR_USER_ID, VISITOR_WAITING_ROOM_ID],
			[ADVISOR_USER_ID, '00000000-0000-0000-0000-000000000000'],
			[BREAK_GUEST_USER_ID, BREAKOUT_ID],
		]);
		expect(participants[3]).toEqual({
			userId: BREAK_GUEST_USER_ID,
			displayName: 'Max Mustermann',
			onBreak: true,
			inWaitingRoom: false,
			isGuest: true,
			isSpectator: false,
			isDialIn: false,
			subRoomId: BREAKOUT_ID,
			waiting: false,
		});
		expect(participants).toEqual(everyone());
	});

	it('sends the room ID in lowercase', async () => {
		const ctx = executeContext({ requests: [participantsRequest({ status: 200, body: [] })] });
		expect(await listParticipants(ctx, ROOM_ID.toUpperCase())).toEqual([]);
	});

	it('refuses a response that is not a list', async () => {
		const ctx = executeContext({
			requests: [participantsRequest({ status: 200, body: { data: [] } })],
		});
		await expect(listParticipants(ctx, ROOM_ID)).rejects.toMatchObject({
			message: 'alfaview sent an unexpected participant response.',
		});
	});

	it('explains a 403 with the missing room permission Join, also with allowNotFound', async () => {
		const ctx = executeContext({
			requests: [
				participantsRequest({ status: 403, body: problem403 }),
				participantsRequest({ status: 403, body: problem403 }),
			],
		});
		await expect(listParticipants(ctx, ROOM_ID)).rejects.toMatchObject({
			message: PARTICIPANTS_DENIED_MESSAGE,
			httpCode: '403',
		});
		await expect(listParticipants(ctx, ROOM_ID, { allowNotFound: true })).rejects.toMatchObject({
			message: PARTICIPANTS_DENIED_MESSAGE,
		});
	});

	it('fails with the room text on 404, or gives undefined with allowNotFound', async () => {
		const ctx = executeContext({
			requests: [
				participantsRequest({ status: 404, body: problem404 }),
				participantsRequest({ status: 404, body: problem404 }),
				participantsRequest({ status: 200, body: groups() }),
			],
		});
		await expect(listParticipants(ctx, ROOM_ID)).rejects.toMatchObject({
			httpCode: '404',
			message:
				"alfaview could not find the room. It was deleted, or the API key's user cannot see it.",
		});
		expect(await listParticipants(ctx, ROOM_ID, { allowNotFound: true })).toBeUndefined();
		expect(await listParticipants(ctx, ROOM_ID, { allowNotFound: true })).toHaveLength(4);
	});
});

describe('participantOutputs', () => {
	function run(
		participants: RoomParticipant[],
		requests: ExpectedRequest[],
		options: {
			skipUnrecordedVisits?: boolean;
			scope?: ParticipantScope;
			roomUserCount?: number;
			emailAddress?: string;
		} = {},
	) {
		const ctx = executeContext({ requests });
		const result = participantOutputs(ctx, createLookups(), ROOM_ID, participants, {
			now: NOW,
			skipUnrecordedVisits: options.skipUnrecordedVisits ?? true,
			scope: options.scope ?? 'everyone',
			roomUserCount: options.roomUserCount ?? 1,
			...(options.emailAddress !== undefined ? { emailAddress: options.emailAddress } : {}),
		});
		return { ctx, result };
	}

	it('maps a guest of a guest link with the link data and the start of the visit', async () => {
		const { result } = run(
			[person(GUEST_USER_ID)],
			[visitRequest(visits()), ...linkPages(LINKS_PATH, [[guestLink()]]), roomRequest()],
			{ roomUserCount: 0 },
		);
		expect(await result).toEqual([JANE_OUTPUT]);
	});

	it('maps a guest without a link of this room as guest, and a company user as user', async () => {
		const { result } = run(
			[person(BREAK_GUEST_USER_ID), person(ADVISOR_USER_ID)],
			[visitRequest(visits()), ...linkPages(LINKS_PATH, [[guestLink()]]), roomRequest()],
		);
		const [max, anna] = await result;
		expect(max).toEqual({
			id: `${BREAK_GUEST_USER_ID}|2026-10-07T08:40:00.000Z`,
			userId: BREAK_GUEST_USER_ID,
			roomId: ROOM_ID,
			roomName: ROOM_NAME,
			participantType: 'guest',
			displayName: 'Max Mustermann',
			emailAddress: null,
			guestLinkId: null,
			guestLinkOrigin: null,
			guestLinkValidFrom: null,
			guestLinkValidUntil: null,
			connectedAt: '2026-10-07T08:40:00.000Z',
			inWaitingRoom: false,
			roomUserCount: 1,
			subroomId: BREAKOUT_ID,
			onBreak: true,
			isGuest: true,
			isSpectator: false,
			isDialIn: false,
		});
		expect(anna).toMatchObject({
			participantType: 'user',
			displayName: 'Anna Example',
			subroomId: null,
			isGuest: false,
		});
	});

	it('takes the name of the link, then of the participant list, then of the latest session', async () => {
		const jane = person(GUEST_USER_ID);
		const unnamedLink = () => linkPages(LINKS_PATH, [[guestLink({ displayName: '' })]]);

		const listed = run(
			[{ ...jane, displayName: 'Jane in the list' }],
			[visitRequest(visits()), ...unnamedLink(), roomRequest()],
		);
		expect((await listed.result)[0].displayName).toBe('Jane in the list');

		const fromSession = run([jane], [visitRequest(visits()), ...unnamedLink(), roomRequest()]);
		expect((await fromSession.result)[0].displayName).toBe('Jane Doe');

		const nameless = run(
			[jane],
			[
				visitRequest([
					{
						userId: GUEST_USER_ID,
						attendances: [
							{ displayName: '', from: '2026-10-07T08:55:00Z', to: '0001-01-01T00:00:00Z' },
						],
					},
				]),
				...unnamedLink(),
				roomRequest(),
			],
		);
		expect((await nameless.result)[0].displayName).toBeNull();
	});

	it('gives null link validity for a link without bounds', async () => {
		const { result } = run(
			[person(GUEST_USER_ID)],
			[
				visitRequest(visits()),
				...linkPages(LINKS_PATH, [
					[guestLink({ validFrom: '0001-01-01T00:00:00Z', validUntil: undefined })],
				]),
				roomRequest(),
			],
		);
		expect((await result)[0]).toMatchObject({
			guestLinkId: GUEST_LINK_ID,
			guestLinkValidFrom: null,
			guestLinkValidUntil: null,
		});
	});

	it('gives subroomId null in a waiting room, in the main room and without an ID, and the ID of a breakout room', async () => {
		const anna = person(ADVISOR_USER_ID);
		const participants: RoomParticipant[] = [
			{ ...anna, inWaitingRoom: true, subRoomId: JANE_WAITING_ROOM_ID },
			{
				...anna,
				userId: ADVISOR_USER_ID.replace('6c1d', '6c1e'),
				subRoomId: '00000000-0000-0000-0000-000000000000',
			},
			{ ...anna, userId: ADVISOR_USER_ID.replace('6c1d', '6c1f'), subRoomId: null },
			{
				...anna,
				userId: ADVISOR_USER_ID.replace('6c1d', '6c20'),
				subRoomId: BREAKOUT_ID.toUpperCase(),
			},
		];
		const sessions = [
			{ displayName: 'Anna', from: '2026-10-07T08:30:00Z', to: '0001-01-01T00:00:00Z' },
		];
		const { result } = run(participants, [
			visitRequest(
				participants.map((participant) => ({ userId: participant.userId, attendances: sessions })),
			),
			roomRequest(),
		]);
		expect((await result).map((output) => output.subroomId)).toEqual([
			null,
			null,
			null,
			BREAKOUT_ID.toUpperCase(),
		]);
	});

	it('gives In Waiting Room only to people who wait, not to a company user in their waiting room', async () => {
		const anna: RoomParticipant = {
			...person(ADVISOR_USER_ID),
			inWaitingRoom: true,
			subRoomId: JANE_WAITING_ROOM_ID,
			waiting: false,
		};
		const { result } = run(
			[person(GUEST_USER_ID), anna],
			[visitRequest(visits()), ...linkPages(LINKS_PATH, [[guestLink()]]), roomRequest()],
		);
		expect(
			(await result).map((output) => [output.userId, output.inWaitingRoom, output.subroomId]),
		).toEqual([
			[GUEST_USER_ID, true, null],
			[ADVISOR_USER_ID, false, null],
		]);
	});

	it('writes the userId in lowercase, in the output and in the visit ID', async () => {
		const { result } = run(
			[{ ...person(ADVISOR_USER_ID), userId: ADVISOR_USER_ID.toUpperCase() }],
			[visitRequest(visits()), roomRequest()],
		);
		expect((await result)[0]).toMatchObject({
			userId: ADVISOR_USER_ID,
			id: `${ADVISOR_USER_ID}|2026-10-07T08:30:00.000Z`,
		});
	});

	it('gives null for flags that alfaview leaves out', async () => {
		const { result } = run(
			[{ userId: ADVISOR_USER_ID, subRoomId: null, waiting: false }],
			[visitRequest(visits()), roomRequest()],
		);
		expect((await result)[0]).toMatchObject({
			participantType: 'user',
			inWaitingRoom: null,
			onBreak: null,
			isGuest: null,
			isSpectator: null,
			isDialIn: null,
		});
	});

	it('skips and logs a person whose visit alfaview has not recorded yet, when skipping', async () => {
		const { ctx, result } = run(
			[person(GUEST_USER_ID), person(ADVISOR_USER_ID)],
			[visitRequest([visits()[3]]), roomRequest()],
		);
		expect((await result).map((output) => output.userId)).toEqual([ADVISOR_USER_ID]);
		expect(ctx.logger.info.mock.calls).toEqual([
			[`Skipped ${GUEST_USER_ID}: alfaview has not recorded this visit yet.`],
		]);
	});

	it('returns nothing without guest link or room requests when every visit is unrecorded', async () => {
		const { result } = run([person(ADVISOR_USER_ID)], [visitRequest([])]);
		expect(await result).toEqual([]);
	});

	it('keeps an unrecorded visit with connectedAt null and the userId as ID, when not skipping', async () => {
		const { result } = run(
			[person(GUEST_USER_ID)],
			[visitRequest([]), ...linkPages(LINKS_PATH, [[guestLink()]]), roomRequest()],
			{ skipUnrecordedVisits: false },
		);
		expect((await result)[0]).toMatchObject({
			id: GUEST_USER_ID,
			connectedAt: null,
			participantType: 'guest_link',
		});
	});

	it('fails on an attendance error when skipping', async () => {
		const { result } = run(
			[person(ADVISOR_USER_ID)],
			[{ ...visitRequest(undefined), respond: { status: 500, body: problem500 } }],
		);
		await expect(result).rejects.toMatchObject({ httpCode: '500' });
	});

	it('gives connectedAt null for everyone after an attendance error when not skipping, and logs it', async () => {
		const { ctx, result } = run(
			[person(GUEST_USER_ID), person(ADVISOR_USER_ID)],
			[
				{ ...visitRequest(undefined), respond: { status: 403, body: problem403 } },
				...linkPages(LINKS_PATH, [[guestLink()]]),
				roomRequest(),
			],
			{ skipUnrecordedVisits: false },
		);
		expect(
			(await result).map((output) => [output.id, output.connectedAt, output.displayName]),
		).toEqual([
			[GUEST_USER_ID, null, 'Jane Doe'],
			[ADVISOR_USER_ID, null, null],
		]);
		expect(ctx.logger.warn.mock.calls).toEqual([
			['alfaview did not return attendance for this room, so Visit Start is empty.'],
		]);
	});

	it('leaves out people without a guest link of this room with the scope People with a Guest Link', async () => {
		const { result } = run(
			everyone(),
			[visitRequest(visits()), ...linkPages(LINKS_PATH, [[guestLink()]]), roomRequest()],
			{ scope: 'guest_links' },
		);
		expect((await result).map((output) => output.userId)).toEqual([GUEST_USER_ID]);
	});

	it('returns nothing without a room request when no person has a guest link of this room', async () => {
		const { result } = run(
			[person(VISITOR_USER_ID)],
			[visitRequest(visits()), ...linkPages(LINKS_PATH, [[]])],
			{ scope: 'guest_links' },
		);
		expect(await result).toEqual([]);
	});

	it('keeps only the guest whose guest link has the email address, in any case', async () => {
		const matching = run(
			everyone(),
			[
				visitRequest(visits()),
				...linkPages(LINKS_PATH, [[guestLink({ emailAddress: ' Jane.Doe@Example.com ' })]]),
				roomRequest(),
			],
			{ emailAddress: 'JANE.DOE@example.com' },
		);
		expect((await matching.result).map((output) => output.userId)).toEqual([GUEST_USER_ID]);

		const none = run(
			everyone(),
			[visitRequest(visits()), ...linkPages(LINKS_PATH, [[guestLink()]])],
			{
				emailAddress: 'max@example.com',
			},
		);
		expect(await none.result).toEqual([]);
	});

	it('reads the guest link list only when a guest by the flag isGuest is left', async () => {
		const { result } = run([person(ADVISOR_USER_ID)], [visitRequest(visits()), roomRequest()]);
		expect(await result).toHaveLength(1);

		// A company user whose userId has the layout of a guest causes no read.
		const notAGuest = run(
			[{ ...person(GUEST_USER_ID), isGuest: false }],
			[visitRequest(visits()), roomRequest()],
			{ skipUnrecordedVisits: false },
		);
		expect(await notAGuest.result).toMatchObject([
			{ userId: GUEST_USER_ID, participantType: 'user', guestLinkId: null },
		]);
	});

	it('matches a guest whose userId has another layout by the userId of the link', async () => {
		// Byte 10 of this userId is 0x2f, not 0x18.
		const userId = '5d6e7f80-91a2-5b3c-8d4e-2f5a6b7c8d9e';
		const { result } = run(
			[{ ...person(GUEST_USER_ID), userId }],
			[
				visitRequest(visits()),
				...linkPages(LINKS_PATH, [[guestLink({ userId: userId.toUpperCase() })]]),
				roomRequest(),
			],
			{ scope: 'guest_links', skipUnrecordedVisits: false },
		);
		expect(await result).toMatchObject([
			{ userId, participantType: 'guest_link', guestLinkId: GUEST_LINK_ID },
		]);
	});

	it('keeps the error of the guest link list', async () => {
		const { result } = run(
			[person(GUEST_USER_ID)],
			[
				visitRequest(visits()),
				{
					method: 'GET',
					path: LINKS_PATH,
					qs: { limit: '500' },
					respond: { status: 403, body: problem403 },
				},
			],
			{ skipUnrecordedVisits: false },
		);
		await expect(result).rejects.toMatchObject({ httpCode: '403' });
	});

	it('gives a room name of null when the room cannot be read', async () => {
		const { result } = run(
			[person(ADVISOR_USER_ID)],
			[
				visitRequest(visits()),
				{ method: 'GET', path: `/v2/rooms/${ROOM_ID}`, respond: { status: 404, body: problem404 } },
			],
		);
		expect((await result)[0].roomName).toBeNull();
		expect(room().displayName).toBe(ROOM_NAME);
	});

	it('makes no request for nobody', async () => {
		expect(await run([], []).result).toEqual([]);
	});
});
