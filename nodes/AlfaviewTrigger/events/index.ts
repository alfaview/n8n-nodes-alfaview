// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The events of the alfaview Trigger: the Event field, every event's fields in one list, and the
// event of each value of the Event field.
import { NodeOperationError, type INode, type INodeProperties } from 'n8n-workflow';
import { newAttendanceReport } from './newAttendanceReport';
import { newAttendee } from './newAttendee';
import { newGroupLink } from './newGroupLink';
import { newGuestLink } from './newGuestLink';
import { newMeeting } from './newMeeting';
import { newRoom } from './newRoom';
import { newRoomParticipant } from './newRoomParticipant';
import { newUser } from './newUser';
import { newWaitingRoomParticipant } from './newWaitingRoomParticipant';
import type { TriggerEvent } from './triggerEvent';

/** The events by the value of the Event field. */
export const EVENTS: Record<string, TriggerEvent> = {
	newAttendanceReport,
	newAttendee,
	newGroupLink,
	newGuestLink,
	newMeeting,
	newRoom,
	newRoomParticipant,
	newUser,
	newWaitingRoomParticipant,
};

export const eventProperty: INodeProperties = {
	displayName: 'Event',
	name: 'event',
	type: 'options',
	noDataExpression: true,
	options: [
		{
			name: 'New Attendance Report',
			value: 'newAttendanceReport',
			description:
				'Triggers when guest links that share a validity period have expired, with the attendance of each guest',
		},
		{
			name: 'New Attendee in Room',
			value: 'newAttendee',
			description:
				'Triggers when the attendance history shows someone in a room, once per guest link or per day',
		},
		{
			name: 'New Group Link',
			value: 'newGroupLink',
			description: 'Triggers when a group link is created',
		},
		{
			name: 'New Guest Link',
			value: 'newGuestLink',
			description: 'Triggers when a guest link is created',
		},
		{
			name: 'New Meeting',
			value: 'newMeeting',
			description: "Triggers when a meeting is scheduled with the credential's account",
		},
		{
			name: 'New Participant in Room',
			value: 'newRoomParticipant',
			description:
				'Triggers when someone is in a room, not in its waiting room, once per visit. Checks who is connected now.',
		},
		{
			name: 'New Participant in Waiting Room',
			value: 'newWaitingRoomParticipant',
			description: 'Triggers when someone waits in the waiting room of a room, once per visit',
		},
		{
			name: 'New Room',
			value: 'newRoom',
			description: 'Triggers when a room is created',
		},
		{
			name: 'New User',
			value: 'newUser',
			description: 'Triggers when a user is added to the company',
		},
	],
	default: 'newGuestLink',
};

/** Returns `properties` with display options that show them only for `event`. */
function showForEvent(event: string, properties: INodeProperties[]): INodeProperties[] {
	return properties.map((property) => ({
		...property,
		displayOptions: { show: { event: [event] } },
	}));
}

/** The properties of the trigger: the Event field, then each event's fields. */
export const EVENT_PROPERTIES: INodeProperties[] = [
	eventProperty,
	...Object.entries(EVENTS).flatMap(([value, event]) => showForEvent(value, event.fields)),
];

/** Returns the event of `value`, and throws for a value that the node's form does not offer. */
export function findEvent(node: INode, value: unknown): TriggerEvent {
	if (typeof value === 'string' && Object.prototype.hasOwnProperty.call(EVENTS, value)) {
		return EVENTS[value];
	}
	throw new NodeOperationError(node, `The event ${String(value)} is not supported.`);
}
