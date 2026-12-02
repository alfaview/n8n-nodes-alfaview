// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New Participant in Room: the people who are in the room now and do not wait in its
// waiting room, once per visit. A person who waited and is let in triggers on the first poll after
// the admission, with the ID of the whole visit.
import { participantScopeField, startParticipantPoll } from './participantVisits';
import { notice, requiredRoomField, type TriggerEvent } from './triggerEvent';

export const newRoomParticipant: TriggerEvent = {
	shape: 'participant',
	fields: [
		notice(
			'newRoomParticipantNotice',
			"Triggers once per visit for each person in the room, when this trigger first sees the person there. People in the waiting room trigger when they are let in. n8n checks at the Poll Times of this trigger (every minute by default), so a short visit can be missed. The API key's user needs the room permission Join in this room, and the user permission Room Admin or the room permission Admin in this room.",
		),
		requiredRoomField(),
		participantScopeField('guests'),
	],
	start(ctx) {
		return startParticipantPoll(ctx, { inWaitingRoom: false, defaultScope: 'guests' });
	},
};
