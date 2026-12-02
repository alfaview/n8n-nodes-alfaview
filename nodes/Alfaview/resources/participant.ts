// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Participant > Get Many: the people who are in a room or its waiting room now.
import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import {
	byLongestWait,
	countRoomUsers,
	listParticipants,
	participantOutputs,
	peopleAtLocation,
	readLocation,
	type ParticipantOutput,
} from '../domain/participants';
import { readRoomId } from '../domain/rooms';
import {
	readCollection,
	readLimit,
	readLocator,
	returnAllFields,
	roomLocator,
	showFor,
	type ResourceDescription,
} from '../fields';
import type { Lookups } from '../lookups';
import { withPersonalDataOption } from '../personalData';
import { readString } from '../values/inputs';

const RESOURCE = 'participant';

const operationProperty: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: [RESOURCE] } },
	options: [
		{
			name: 'Get Many',
			value: 'getAll',
			description: 'Retrieve a list of participants',
			action: 'Get many participants',
		},
	],
	default: 'getAll',
};

const filterFields: INodeProperties[] = [
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		options: [
			{
				displayName: 'Email Address',
				name: 'emailAddress',
				type: 'string',
				placeholder: 'name@email.com',
				default: '',
				description:
					'Only the guest whose guest link has this email address. Case does not matter.',
			},
			{
				displayName: 'Location',
				name: 'location',
				type: 'options',
				options: [
					{ name: 'In the Room', value: 'room' },
					{ name: 'In the Waiting Room', value: 'waiting_room' },
				],
				default: 'waiting_room',
				description: 'Where the people are. Without this filter, both places.',
			},
		],
	},
];

/**
 * Returns the people who are in the room or its waiting room now, one item per person: the
 * waiting room first, then the longest wait or visit first. A room that alfaview does not find
 * gives no item. The visit start is empty when alfaview does not return the room's attendance.
 */
async function getAll(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<ParticipantOutput[]> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const filters = readCollection(ctx, 'filters', itemIndex);
	const location = readLocation(filters.location);
	const emailAddress = readString(filters.emailAddress, 'Email Address');
	const limit = readLimit(ctx, itemIndex);
	const now = Date.now();

	const participants = await listParticipants(ctx, roomId, { allowNotFound: true });
	if (participants === undefined) return [];
	const people = peopleAtLocation(participants, location);
	if (people.length === 0) return [];

	const outputs = await participantOutputs(ctx, lookups, roomId, people, {
		now,
		skipUnrecordedVisits: false,
		scope: 'everyone',
		roomUserCount: countRoomUsers(participants),
		emailAddress,
	});
	outputs.sort(byLongestWait);
	return limit === undefined ? outputs : outputs.slice(0, limit);
}

export const participant: ResourceDescription = {
	operationProperty,
	fields: [
		...showFor(
			RESOURCE,
			['getAll'],
			[
				roomLocator({
					required: true,
					hint: "For a meeting, this works only when the API key's user created it.",
				}),
			],
		),
		...returnAllFields(RESOURCE, 'getAll'),
		...showFor(RESOURCE, ['getAll'], filterFields),
	],
	runners: { getAll: withPersonalDataOption('participant', getAll) },
};
