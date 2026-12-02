// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The people who are connected to a room now, with the start of each visit and the guest link of
// each guest. The rules that do not depend on n8n are in ../shared/participants.ts.
import type { Lookups } from '../lookups';
import { platform } from '../platform';
import type { ApiGuestLink } from '../shared/guestLinks';
import {
	createParticipantReaders,
	flattenParticipants,
	hasGuest,
	mapVisits,
	selectVisits,
	VISIT_WINDOW_MS,
	type ParticipantOutput,
	type ParticipantScope,
	type ParticipantVisit,
	type RoomParticipant,
} from '../shared/participants';
import { responseError } from '../transport/errors';
import { apiRequest, type AlfaviewContext } from '../transport/request';
import { listAttendances, readGuestLinksByUserId, type ApiUserAttendances } from './attendance';
import { roomPath } from './rooms';

export {
	byLongestWait,
	byNewestVisit,
	countRoomUsers,
	peopleAtLocation,
	peopleInScope,
	VISIT_WINDOW_MS,
} from '../shared/participants';
export type {
	ParticipantOutput,
	ParticipantScope,
	ParticipantVisit,
	RoomParticipant,
} from '../shared/participants';

// Constants

export const PARTICIPANTS_DENIED_MESSAGE =
	"alfaview did not list the people in this room. The API key's user needs the room permission Join in this room. Give it in alfaview, or with Room Permission > Add.";

export const WAITING_ROOM_OFF_MESSAGE =
	'This room has no waiting room. Turn on Enable Waiting Room with Room > Update or in alfaview.';

// Participant list

/**
 * Returns the people in a room (`GET /v2/rooms/{roomId}/participants`), one entry per person as
 * `flattenParticipants` reads them. A 403 gives PARTICIPANTS_DENIED_MESSAGE. With `allowNotFound`,
 * a 404 gives `undefined`. A `null` body means that nobody is connected.
 */
export function listParticipants(ctx: AlfaviewContext, roomId: string): Promise<RoomParticipant[]>;
export function listParticipants(
	ctx: AlfaviewContext,
	roomId: string,
	options: { allowNotFound: true },
): Promise<RoomParticipant[] | undefined>;
export async function listParticipants(
	ctx: AlfaviewContext,
	roomId: string,
	options: { allowNotFound?: boolean } = {},
): Promise<RoomParticipant[] | undefined> {
	const { status, data } = await apiRequest<unknown>(ctx, {
		method: 'GET',
		path: `${roomPath(roomId)}/participants`,
		allowStatuses: [403],
		allowNotFound: options.allowNotFound === true,
	});
	if (status === 403) throw responseError(ctx.getNode(), PARTICIPANTS_DENIED_MESSAGE, 403);
	if (status === 404) return undefined;
	const participants = flattenParticipants(data);
	if (participants === undefined) {
		throw responseError(ctx.getNode(), 'alfaview sent an unexpected participant response.');
	}
	return participants;
}

// Participants and Location fields

/** The participant readers with the n8n field labels. */
export const { readParticipantScope, readLocation } = createParticipantReaders(platform, {
	participants: 'Participants',
	guestLinkChoice: 'People with a Guest Link',
	guestChoice: 'Guests',
	everyoneChoice: 'Everyone',
	location: 'Location',
	waitingRoomChoice: 'In the Waiting Room',
	roomChoice: 'In the Room',
});

// Visits and outputs

/**
 * Returns the visits of `participants`: the start of each person's visit from the attendance of
 * the last 24 hours. No request when `participants` is empty.
 *
 * With `skipUnrecordedVisits` (the trigger), a person without a current visit in the attendance is
 * left out and logged, and an attendance error fails the call. Without it (Participant > Get
 * Many), such a person gets `connectedAt: null`, and an attendance error gives `connectedAt: null`
 * for everyone.
 */
export async function readVisits(
	ctx: AlfaviewContext,
	roomId: string,
	participants: readonly RoomParticipant[],
	options: { now: number; skipUnrecordedVisits: boolean },
): Promise<ParticipantVisit[]> {
	if (participants.length === 0) return [];
	const { now } = options;
	const window = { from: now - VISIT_WINDOW_MS, to: now };

	let entries: ApiUserAttendances[] | undefined;
	if (options.skipUnrecordedVisits) {
		entries = await listAttendances(ctx, roomId, window);
	} else {
		try {
			entries = await listAttendances(ctx, roomId, window);
		} catch {
			ctx.logger.warn('alfaview did not return attendance for this room, so Visit Start is empty.');
		}
	}

	const { visits, skippedUserIds } = selectVisits(
		participants,
		entries,
		now,
		options.skipUnrecordedVisits,
	);
	for (const userId of skippedUserIds) {
		ctx.logger.info(`Skipped ${userId}: alfaview has not recorded this visit yet.`);
	}
	return visits;
}

/**
 * Returns the Participant outputs of `visits`, with the guest link of each guest, the name and the
 * room name. The room name is read only when there are outputs. The guest link list is read only
 * when a visit has the flag `isGuest`, because only a guest can have a guest link.
 *
 * With the scope `guest_links`, people without a guest link of this room are left out. With
 * `emailAddress`, only the people whose guest link has that email address, in any case, are kept.
 */
export async function visitOutputs(
	ctx: AlfaviewContext,
	lookups: Lookups,
	roomId: string,
	visits: readonly ParticipantVisit[],
	options: { now: number; scope: ParticipantScope; roomUserCount: number; emailAddress?: string },
): Promise<ParticipantOutput[]> {
	const linksByUserId = hasGuest(visits)
		? await readGuestLinksByUserId(ctx, roomId)
		: new Map<string, ApiGuestLink>();
	const outputs = mapVisits(roomId, visits, linksByUserId, options);
	if (outputs.length === 0) return [];

	const roomName = await lookups.roomName(ctx, roomId);
	return outputs.map((output) => ({ ...output, roomName }));
}

/**
 * Returns the Participant outputs of `participants`: `readVisits`, then `visitOutputs`. The trigger
 * calls the two steps itself, because it drops the visits that it has seen before it reads guest
 * links.
 */
export async function participantOutputs(
	ctx: AlfaviewContext,
	lookups: Lookups,
	roomId: string,
	participants: readonly RoomParticipant[],
	options: {
		now: number;
		skipUnrecordedVisits: boolean;
		scope: ParticipantScope;
		roomUserCount: number;
		emailAddress?: string;
	},
): Promise<ParticipantOutput[]> {
	if (participants.length === 0) return [];
	const visits = await readVisits(ctx, roomId, participants, options);
	return visitOutputs(ctx, lookups, roomId, visits, options);
}
