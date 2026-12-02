// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New Participant in Waiting Room: the people who wait in the waiting room of the room
// now, once per visit. A company user who talks to a waiting person in that person's waiting room
// does not wait.
import { NodeOperationError, type IPollFunctions } from 'n8n-workflow';
import { WAITING_ROOM_OFF_MESSAGE } from '../../Alfaview/domain/participants';
import { getRoom, type ApiRoom } from '../../Alfaview/domain/rooms';
import { participantScopeField, startParticipantPoll } from './participantVisits';
import { notice, requiredRoomField, type TriggerEvent } from './triggerEvent';

/**
 * Fails a manual run for a room whose waiting room is off: nobody could ever wait there, and the
 * workflow would stay silent without a sign. Any error of the room read gives no failure, because
 * the check is only a hint.
 */
async function refuseRoomWithoutWaitingRoom(ctx: IPollFunctions, roomId: string): Promise<void> {
	let room: ApiRoom;
	try {
		room = await getRoom(ctx, roomId);
	} catch {
		return;
	}
	if (room.waitingRoomEnabled === false) {
		throw new NodeOperationError(ctx.getNode(), WAITING_ROOM_OFF_MESSAGE);
	}
}

export const newWaitingRoomParticipant: TriggerEvent = {
	shape: 'participant',
	fields: [
		notice(
			'newWaitingRoomParticipantNotice',
			"Triggers once per visit for each person in the waiting room of the room. The room needs Enable Waiting Room (Room > Update, or in alfaview). n8n checks at the Poll Times of this trigger (every minute by default). A message can arrive up to two checks after the person starts waiting, and a person who is let in before a check can be missed. A person who leaves and comes back more than 2 minutes later triggers again. The API key's user needs the room permission Join in this room, and the user permission Room Admin or the room permission Admin in this room.",
		),
		requiredRoomField(),
		participantScopeField('everyone'),
	],
	start(ctx) {
		return startParticipantPoll(ctx, {
			inWaitingRoom: true,
			defaultScope: 'everyone',
			beforeEmptySample: (roomId) => refuseRoomWithoutWaitingRoom(ctx, roomId),
		});
	},
};
