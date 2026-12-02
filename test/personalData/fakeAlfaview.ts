// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// A fake alfaview API for the marker test of the option Personal data. Its world, built from the
// fixtures, holds PERSONAL_MARKER in each personal and free text value and KEPT_MARKER in each
// value that Leave out keeps as company configuration. The parameters of a case must fit the spec.
import type { IHttpRequestOptions } from 'n8n-workflow';
import attendancesFixture from '../fixtures/attendance/attendances.json';
import featuresFixture from '../fixtures/rooms/features.json';
import fileShareLimitsFixture from '../fixtures/rooms/file-share-limits.json';
import fileShareSettingsFixture from '../fixtures/rooms/file-share-settings.json';
import groupLinkFixture from '../fixtures/groupLinks/group-link.json';
import guestLinkFixture from '../fixtures/guestLinks/guest-link.json';
import languageSettingsFixture from '../fixtures/rooms/language-settings.json';
import languagesFixture from '../fixtures/rooms/languages.json';
import meetingFixture from '../fixtures/meetings/meeting.json';
import participantAttendancesFixture from '../fixtures/participants/attendances.json';
import participantsFixture from '../fixtures/participants/participants.json';
import passcodeFixture from '../fixtures/rooms/passcode.json';
import permissionGroupsFixture from '../fixtures/rooms/permission-groups.json';
import permissionsFixture from '../fixtures/rooms/permissions.json';
import roomFixture from '../fixtures/rooms/room.json';
import roomTypesFixture from '../fixtures/rooms/room-types.json';
import statsFixture from '../fixtures/statistics/stats.json';
import subroomsFixture from '../fixtures/rooms/subrooms.json';
import userFixture from '../fixtures/users/user.json';
import type { ApiGroupLink } from '../../nodes/Alfaview/domain/groupLinks';
import type { ApiGuestLink } from '../../nodes/Alfaview/domain/guestLinks';
import type { ApiMeeting } from '../../nodes/Alfaview/domain/meetings';
import type { ApiRoom, ApiSubroom } from '../../nodes/Alfaview/domain/rooms';
import type { ApiUser } from '../../nodes/Alfaview/domain/users';
import { fixture } from '../helpers/fixtures';
import {
	checkRequestContract,
	httpError,
	PRODUCTION_ORIGIN,
	type RequestFake,
} from '../helpers/requests';

/** The text in every personal and free text value of the world. */
export const PERSONAL_MARKER = 'zzpersonalzz';
/** The text in every value that stays with Leave out. */
export const KEPT_MARKER = 'zzkeptzz';

export const ROOM_ID = '0b7c5d2e-91a4-5f3b-8e27-0f4a6c9d1e22';
export const SUBROOM_ID = '2d4f6a8c-1e3b-5d7f-9a0c-2e4f6a8c0e11';
export const GUEST_LINK_ID = '3f2a9c1e-7b4d-5e21-a3c4-14b7e9d0f6a2';
/**
 * A guest link with the times of GUEST_LINK_ID whose guest never joins: a no-show of the report.
 */
export const NO_SHOW_GUEST_LINK_ID = '5c8e1a3f-9d2b-5f47-b6a1-14c9e0d4f8b3';
/**
 * The user ID of the guest of GUEST_LINK_ID: in the participant and attendance fixtures, and in
 * each answer of alfaview with the link.
 */
const GUEST_USER_ID = '3f2a9c1e-7b4d-5e21-a3c4-18b7e9d0f6a2';
/** The user ID of the guest of NO_SHOW_GUEST_LINK_ID, in each answer of alfaview with the link. */
const NO_SHOW_GUEST_USER_ID = '5c8e1a3f-9d2b-5f47-b6a1-18c9e0d4f8b3';
export const GROUP_LINK_ID = '8d4e2f1a-6c3b-5a9e-b2d7-c75e1f0a3b94';
export const MEETING_ID = '7e9a1c3d-5b2f-5a4e-8c6d-22f0a1b2c3d4';
export const USER_ID = '6c1d9e4f-2a7b-5c3d-9e8f-0a1b2c3d4e5f';
export const GUEST_GROUP_ID = 'd2b3c4d5-e6f7-5081-9a2b-c3d4e5f6a7b8';
export const PARTICIPANT_GROUP_ID = 'e3f4a5b6-c7d8-5e9f-8a0b-1c2d3e4f5a6b';

/** Returns an email address that holds the personal marker. */
export function markedEmail(name: string): string {
	return `${name}.${PERSONAL_MARKER}@example.com`;
}

export function room(roomId: string = ROOM_ID): ApiRoom {
	const base = fixture(roomFixture) as ApiRoom;
	return {
		...base,
		id: roomId,
		displayName: `Advisory Room ${KEPT_MARKER}`,
		waitingRoomWelcomeNote: `Welcome, ${PERSONAL_MARKER}.`,
		createdAt: '2026-10-06T08:30:00Z',
		subrooms: (base.subrooms ?? []).map((subroom) => ({
			...subroom,
			displayName: `Breakout 1 ${KEPT_MARKER}`,
		})),
	};
}

/** Returns a meeting room, named after the meeting title, which holds the personal marker. */
export function meetingRoom(roomId: string = ROOM_ID): ApiRoom {
	return { ...room(roomId), type: 'meeting', displayName: meeting().title };
}

export function subrooms(): ApiSubroom[] {
	return (fixture(subroomsFixture) as ApiSubroom[]).map((subroom) => ({
		...subroom,
		displayName: `${subroom.displayName} ${KEPT_MARKER}`,
	}));
}

export function permissionGroups(): { id: string; name: string }[] {
	return fixture(permissionGroupsFixture).map((group) => ({
		...group,
		name: `${group.name} ${KEPT_MARKER}`,
	}));
}

export function guestLink(): ApiGuestLink {
	return {
		...(fixture(guestLinkFixture) as ApiGuestLink),
		userId: GUEST_USER_ID,
		emailAddress: markedEmail('jane'),
		displayName: `Jane ${PERSONAL_MARKER}`,
		origin: `Webinar ${PERSONAL_MARKER}`,
		createdAt: '2026-10-06T10:00:00Z',
	};
}

/** Returns a second guest link with the times of guestLink(), whose guest never joins. */
export function noShowGuestLink(): ApiGuestLink {
	return {
		...guestLink(),
		id: NO_SHOW_GUEST_LINK_ID,
		userId: NO_SHOW_GUEST_USER_ID,
		emailAddress: markedEmail('max'),
		displayName: `Max ${PERSONAL_MARKER}`,
	};
}

export function groupLink(): ApiGroupLink {
	return {
		...(fixture(groupLinkFixture) as ApiGroupLink),
		description: `Open house ${KEPT_MARKER}`,
		origin: `Open house ${PERSONAL_MARKER}`,
		createdAt: '2026-10-06T10:00:00Z',
	};
}

export function meeting(): ApiMeeting {
	return {
		...(fixture(meetingFixture) as ApiMeeting),
		title: `Review with ${PERSONAL_MARKER}`,
		agenda: `The portfolio of ${PERSONAL_MARKER}.`,
		createdAt: '2026-09-24T10:00:00Z',
	};
}

/** Returns a user whose every personal value holds the marker. */
export function user(): ApiUser {
	return {
		...(fixture(userFixture) as ApiUser),
		emailAddress: markedEmail('anna'),
		firstName: `Anna ${PERSONAL_MARKER}`,
		lastName: `Example ${PERSONAL_MARKER}`,
		title: `Dr. ${PERSONAL_MARKER}`,
		city: `Berlin ${PERSONAL_MARKER}`,
		initials: `AE ${PERSONAL_MARKER}`,
	};
}

type Sessions = {
	userId: string;
	attendances: { displayName: string; from: string; to: string }[];
}[];

/** Returns the attendance `entries` with the personal marker in every name of a session. */
export function attendances(entries: Sessions): Sessions {
	return fixture(entries).map((entry) => ({
		...entry,
		attendances: entry.attendances.map((session) => ({
			...session,
			displayName: `Person ${PERSONAL_MARKER}`,
		})),
	}));
}

/** Returns the attendance of the report fixture, with the personal marker in every name. */
export function reportAttendances(): Sessions {
	return attendances(attendancesFixture);
}

/** Returns the attendance of the participant fixture, with the personal marker in every name. */
export function visitAttendances(): Sessions {
	return attendances(participantAttendancesFixture);
}

/**
 * Returns the participant fixture with the personal marker in every name. With `guestAdmitted`,
 * the guest of GUEST_LINK_ID is in the room instead of its waiting room, so that New Participant
 * in Room gives a guest whose link holds an email address and an origin.
 */
export function participants(options: { guestAdmitted?: boolean } = {}): unknown {
	return fixture(participantsFixture).map((group) => ({
		...group,
		participants: (group.participants ?? []).map((participant) => ({
			...participant,
			displayName: `Person ${PERSONAL_MARKER}`,
			...(options.guestAdmitted === true && participant.userId === GUEST_USER_ID
				? { inWaitingRoom: false }
				: {}),
		})),
	}));
}

/** An answer of the fake: the status and the body. */
export type Answer = { status: number; body?: unknown };

export type WorldOptions = {
	/** The room of the world, also in the room list, is meetingRoom() instead of room(). */
	meetingRoom?: boolean;
	/** The answer of `GET /v2/rooms/{roomId}/attendances`. Default: reportAttendances(). */
	attendances?: unknown;
	/** The answer of `GET /v2/rooms/{roomId}/participants`. Default: participants(). */
	participants?: unknown;
	/** The guest links of the room and of `GET /v2/guest-links`. Default: guestLink() alone. */
	guestLinks?: ApiGuestLink[];
	/** The users of `GET /v2/users` and its email search. Default: user() alone. */
	users?: ApiUser[];
	/** Answers that win over the world, such as a 422 of one request. */
	overrides?: { method: string; path: RegExp; answer: Answer }[];
};

const ID = '[0-9a-fA-F-]{36}';
const NO_CONTENT: Answer = { status: 204 };

/** Returns the answer of the world to `method` `path`, or `undefined` for an unknown request. */
function answerOf(method: string, path: string, options: WorldOptions): Answer | undefined {
	for (const override of options.overrides ?? []) {
		if (override.method === method && override.path.test(path)) return override.answer;
	}
	const roomOfWorld = (): ApiRoom => (options.meetingRoom === true ? meetingRoom() : room());
	const ok = (body: unknown): Answer => ({ status: 200, body });
	const routes: [string, RegExp, () => Answer][] = [
		['GET', /^\/v2\/users$/, () => ok(options.users ?? [user()])],
		['POST', /^\/v2\/users\/invitation$/, () => ({ status: 202 })],
		['DELETE', new RegExp(`^/v2/users/${ID}$`), () => NO_CONTENT],
		['GET', /^\/v2\/permission-groups$/, () => ok(permissionGroups())],
		['GET', /^\/v2\/room-types$/, () => ok(fixture(roomTypesFixture))],
		['GET', /^\/v2\/languages$/, () => ok(fixture(languagesFixture))],
		['GET', /^\/v2\/stats$/, () => ok(fixture(statsFixture))],
		['GET', /^\/v2\/rooms$/, () => ok({ data: [roomOfWorld()] })],
		['POST', /^\/v2\/rooms$/, () => ({ status: 201, body: { id: ROOM_ID } })],
		['GET', new RegExp(`^/v2/rooms/${ID}$`), () => ok(roomOfWorld())],
		['PATCH', new RegExp(`^/v2/rooms/${ID}$`), () => NO_CONTENT],
		['DELETE', new RegExp(`^/v2/rooms/${ID}$`), () => NO_CONTENT],
		['GET', new RegExp(`^/v2/rooms/${ID}/subrooms$`), () => ok(subrooms())],
		[
			'POST',
			new RegExp(`^/v2/rooms/${ID}/subrooms$`),
			() => ({ status: 201, body: { id: SUBROOM_ID } }),
		],
		['PATCH', new RegExp(`^/v2/rooms/${ID}/subrooms/${ID}$`), () => NO_CONTENT],
		['DELETE', new RegExp(`^/v2/rooms/${ID}/subrooms/${ID}$`), () => NO_CONTENT],
		['GET', new RegExp(`^/v2/rooms/${ID}/features$`), () => ok(fixture(featuresFixture))],
		['PATCH', new RegExp(`^/v2/rooms/${ID}/features$`), () => NO_CONTENT],
		['DELETE', new RegExp(`^/v2/rooms/${ID}/features$`), () => NO_CONTENT],
		['GET', new RegExp(`^/v2/rooms/${ID}/passcode$`), () => ok(fixture(passcodeFixture))],
		['POST', new RegExp(`^/v2/rooms/${ID}/passcode$`), () => ok(fixture(passcodeFixture))],
		[
			'GET',
			new RegExp(`^/v2/rooms/${ID}/language-settings$`),
			() => ok(fixture(languageSettingsFixture)),
		],
		['PATCH', new RegExp(`^/v2/rooms/${ID}/language-settings$`), () => NO_CONTENT],
		[
			'GET',
			new RegExp(`^/v2/rooms/${ID}/file-share-settings$`),
			() => ok(fixture(fileShareSettingsFixture)),
		],
		['PATCH', new RegExp(`^/v2/rooms/${ID}/file-share-settings$`), () => NO_CONTENT],
		[
			'GET',
			new RegExp(`^/v2/rooms/${ID}/file-share-limits$`),
			() => ok(fixture(fileShareLimitsFixture)),
		],
		['GET', new RegExp(`^/v2/rooms/${ID}/permissions$`), () => ok(fixture(permissionsFixture))],
		['POST', new RegExp(`^/v2/rooms/${ID}/permissions$`), () => ({ status: 201 })],
		['PATCH', new RegExp(`^/v2/rooms/${ID}/permissions/${ID}$`), () => NO_CONTENT],
		['DELETE', new RegExp(`^/v2/rooms/${ID}/permissions/${ID}$`), () => NO_CONTENT],
		[
			'GET',
			new RegExp(`^/v2/guest-links$|^/v2/rooms/${ID}/guest-links$`),
			() => ok({ data: options.guestLinks ?? [guestLink()] }),
		],
		// alfaview answers a guest link create with the created GuestLink objects, each with its join
		// URL and the userId of its guest, so the create reads nothing back.
		[
			'POST',
			new RegExp(`^/v2/rooms/${ID}/guest-links$`),
			() => ({ status: 201, body: [guestLink()] }),
		],
		['GET', new RegExp(`^/v2/guest-links/${ID}$`), () => ok(guestLink())],
		['PATCH', new RegExp(`^/v2/guest-links/${ID}$`), () => NO_CONTENT],
		['DELETE', new RegExp(`^/v2/rooms/${ID}/guest-links/${ID}$`), () => NO_CONTENT],
		[
			'GET',
			new RegExp(`^/v2/group-links$|^/v2/rooms/${ID}/group-links$`),
			() => ok({ data: [groupLink()] }),
		],
		[
			'POST',
			new RegExp(`^/v2/rooms/${ID}/group-links$`),
			() => ({ status: 201, body: [{ id: GROUP_LINK_ID }] }),
		],
		['GET', new RegExp(`^/v2/group-links/${ID}$`), () => ok(groupLink())],
		['PATCH', new RegExp(`^/v2/group-links/${ID}$`), () => NO_CONTENT],
		['DELETE', new RegExp(`^/v2/rooms/${ID}/group-links/${ID}$`), () => NO_CONTENT],
		[
			'GET',
			new RegExp(`^/v2/rooms/${ID}/attendances$`),
			() => ok(options.attendances ?? reportAttendances()),
		],
		[
			'GET',
			new RegExp(`^/v2/rooms/${ID}/participants$`),
			() => ok(options.participants ?? participants()),
		],
		['GET', /^\/v2\/meetings$/, () => ok([meeting()])],
		['POST', /^\/v2\/meetings$/, () => ({ status: 201, body: { id: MEETING_ID } })],
		['GET', new RegExp(`^/v2/meetings/${ID}$`), () => ok(meeting())],
		['PATCH', new RegExp(`^/v2/meetings/${ID}$`), () => NO_CONTENT],
		['POST', new RegExp(`^/v2/meetings/${ID}/cancellation$`), () => NO_CONTENT],
	];
	const route = routes.find(
		([routeMethod, pattern]) => routeMethod === method && pattern.test(path),
	);
	return route?.[2]();
}

/** The fake of one run: the fake of `httpRequestWithAuthentication`, and what it saw. */
export type FakeAlfaview = {
	request: RequestFake;
	/** Every request that it answered: its method, path, query and body. */
	requests: string[];
	/** The requests that the world does not know. The fake answers each with 500. */
	unknown: string[];
};

/**
 * Returns a fake of `this.helpers.httpRequestWithAuthentication` for one run, which answers every
 * request of the world: a status from 200 to 299 gives the full response, any other status throws
 * what n8n throws. It checks each request against the spec.
 */
export function fakeAlfaview(options: WorldOptions = {}): FakeAlfaview {
	const requests: string[] = [];
	const unknown: string[] = [];
	const request = jest.fn(async (_credentialType: string, http: IHttpRequestOptions) => {
		checkRequestContract(http, ['authorization']);
		const method = http.method ?? 'GET';
		const path = http.url.replace(PRODUCTION_ORIGIN, '');
		requests.push(
			`${method} ${path} ${JSON.stringify(http.qs ?? null)} ${typeof http.body === 'string' ? http.body : ''}`,
		);
		const answer = answerOf(method, path, options);
		if (answer === undefined) {
			unknown.push(`${method} ${path}`);
			throw httpError(500, {
				title: 'Internal Server Error',
				detail: 'The fake does not know this request.',
			});
		}
		if (answer.status < 200 || answer.status > 299) throw httpError(answer.status, answer.body);
		return { body: answer.body ?? '', headers: {}, statusCode: answer.status, statusMessage: 'OK' };
	}) as RequestFake;
	return { request, requests, unknown };
}
