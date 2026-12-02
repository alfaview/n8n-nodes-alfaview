// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The part that New Participant in Waiting Room and New Participant in Room share: one item per
// visit. The dedupe ID is the userId with the start of the visit, so a reconnect keeps it and a
// later visit triggers again. Guest links and the room name are read only for unseen visits.
import type { INodeProperties, IPollFunctions } from 'n8n-workflow';
import { HOUR_MS } from '../../Alfaview/domain/attendance';
import {
	byNewestVisit,
	countRoomUsers,
	listParticipants,
	peopleInScope,
	readParticipantScope,
	readVisits,
	visitOutputs,
	type ParticipantOutput,
	type ParticipantScope,
	type ParticipantVisit,
} from '../../Alfaview/domain/participants';
import { readRoomId } from '../../Alfaview/domain/rooms';
import type { Lookups } from '../../Alfaview/lookups';
import { SAMPLE_ITEM_COUNT } from '../../Alfaview/shared/polling';
import { keyText, readRoomParameter, type Candidate, type EventPoll } from './triggerEvent';

/**
 * How long a visit stays seen after its start: 48 hours and an hour more. The start comes from
 * sessions that started at most 48 hours ago, so an older visit gets a new start.
 */
export const VISIT_SEEN_MS = 49 * HOUR_MS;

/** Returns the Participants field of both participant events. */
export function participantScopeField(defaultScope: ParticipantScope): INodeProperties {
	return {
		displayName: 'Participants',
		name: 'participantScope',
		type: 'options',
		options: [
			{ name: 'People with a Guest Link', value: 'guest_links' },
			{ name: 'Guests', value: 'guests' },
			{ name: 'Everyone', value: 'everyone' },
		],
		default: defaultScope,
		description:
			'People with a Guest Link: only guests whose guest link belongs to this room, for example booked clients. Guests: also people who joined with a group link or another guest link. Everyone: also users of your company.',
	};
}

/** A visit that a poll could emit, with the number of company users in the room at that poll. */
export type VisitCandidate = { visit: ParticipantVisit; roomUserCount: number };

/**
 * Reads and checks the parameters of a participant event, and returns its poll. `inWaitingRoom`
 * chooses the people who wait (true) or the people in the room (false). `beforeEmptySample` runs
 * in a manual run when nobody of the scope is in that place.
 */
export function startParticipantPoll(
	ctx: IPollFunctions,
	options: {
		inWaitingRoom: boolean;
		defaultScope: ParticipantScope;
		beforeEmptySample?: (roomId: string) => Promise<void>;
	},
): EventPoll<VisitCandidate> {
	const roomId = readRoomId(readRoomParameter(ctx));
	const scope = readParticipantScope(
		ctx.getNodeParameter('participantScope', ''),
		options.defaultScope,
	);

	/**
	 * Reads the visits of the people of the scope in the chosen place, without an attendance
	 * request when nobody is there.
	 */
	const readPlace = async (now: number) => {
		const participants = await listParticipants(ctx, roomId);
		const people = peopleInScope(
			participants.filter((participant) => participant.waiting === options.inWaitingRoom),
			scope,
		);
		const visits = await readVisits(ctx, roomId, people, { now, skipUnrecordedVisits: true });
		return { people, visits, roomUserCount: countRoomUsers(participants) };
	};

	const outputsOf = (
		visits: ParticipantVisit[],
		roomUserCount: number,
		now: number,
		lookups: Lookups,
	): Promise<ParticipantOutput[]> =>
		visitOutputs(ctx, lookups, roomId, visits, { now, scope, roomUserCount });

	return {
		keyParameters: [keyText(roomId), scope],
		async sample(now, lookups) {
			const { people, visits, roomUserCount } = await readPlace(now);
			if (people.length === 0) {
				await options.beforeEmptySample?.(roomId);
				return [];
			}
			const outputs = await outputsOf(visits, roomUserCount, now, lookups);
			return outputs.sort(byNewestVisit).slice(0, SAMPLE_ITEM_COUNT);
		},
		async candidates(now) {
			const { visits, roomUserCount } = await readPlace(now);
			return visits.map((visit): Candidate<VisitCandidate> => {
				// readVisits with skipUnrecordedVisits keeps only visits with a start.
				const start = Date.parse(visit.connectedAt as string);
				return {
					id: `${visit.userId}|${visit.connectedAt}`,
					expiresAt: start + VISIT_SEEN_MS,
					time: start,
					data: { visit, roomUserCount },
				};
			});
		},
		async outputs(fresh, now, lookups) {
			const visits = fresh.map((candidate) => candidate.data.visit);
			const outputs = await outputsOf(visits, fresh[0].data.roomUserCount, now, lookups);
			return outputs.map((json) => ({ id: json.id, json }));
		},
	};
}
