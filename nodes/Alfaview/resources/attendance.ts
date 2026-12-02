// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Attendance > Get for Guest Link. An existing link always gives exactly one item, with
// `attended: false` when nobody joined, so an If node can branch on it. A link that no longer
// exists gives no item.
import { NodeOperationError, type IExecuteFunctions, type INodeProperties } from 'n8n-workflow';
import {
	checkWindow,
	listAttendances,
	mapGuestLinkAttendance,
	MINIMUM_MINUTES_LABEL,
	readMinimumMinutes,
	sessionsOfUser,
	summarize,
	type GuestLinkAttendanceOutput,
} from '../domain/attendance';
import {
	getGuestLinkIfExists,
	LINK_LIST_ROOM_HELP,
	readRequiredString,
} from '../domain/guestLinks';
import {
	dateTimeField,
	guestLinkLocator,
	readCollection,
	readLocator,
	roomLocator,
	showFor,
	type ResourceDescription,
} from '../fields';
import { withPersonalDataOption } from '../personalData';
import {
	guestLinkAttendanceWindow,
	guestUserIdOf,
	UNMATCHABLE_GUEST_LINK_MESSAGE,
} from '../shared/attendance';
import { platformTimeZone } from '../shared/time';
import { InvalidInputError, responseError } from '../transport/errors';
import { readDateTime } from '../values/inputs';

const RESOURCE = 'attendance';

const operationProperty: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: [RESOURCE] } },
	options: [
		{
			name: 'Get for Guest Link',
			value: 'getForGuestLink',
			description: 'Get whether the guest of a guest link attended, and for how long',
			action: 'Get the attendance of a guest link',
		},
	],
	default: 'getForGuestLink',
};

const getForGuestLinkFields: INodeProperties[] = [
	roomLocator({ required: true, hint: LINK_LIST_ROOM_HELP }),
	guestLinkLocator({
		required: true,
		hint: 'Map the guest link ID from an earlier node, or choose one.',
	}),
	{
		displayName: MINIMUM_MINUTES_LABEL,
		name: 'minimumMinutes',
		type: 'number',
		typeOptions: { minValue: 0 },
		default: 0,
		description: '0 counts every connection, including time in the waiting room',
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		options: [
			dateTimeField({
				displayName: 'From',
				name: 'from',
				description:
					"Leave empty to use the link's Valid From. Must be less than 39 days ago, because alfaview removes the user IDs and names from attendance after 40 days.",
			}),
			dateTimeField({
				displayName: 'To',
				name: 'to',
				description: "Leave empty to use the link's Valid Until. At most 26 hours after From.",
			}),
		],
	},
];

/**
 * Reads the guest link, then the attendance of its room in the window (From and To, else the
 * link's validity), and summarizes the sessions of the link's guest: the sessions under the userId
 * that alfaview returns with the link. A link without that userId cannot be matched and gives
 * UNMATCHABLE_GUEST_LINK_MESSAGE. The Room field only feeds the list of the Guest Link field.
 * From, To and the local times of the window use the time zone of the workflow.
 */
async function getForGuestLink(
	ctx: IExecuteFunctions,
	itemIndex: number,
): Promise<GuestLinkAttendanceOutput[]> {
	const timeZone = platformTimeZone(ctx.getTimezone());
	const guestLinkId = readRequiredString(readLocator(ctx, 'guestLinkId', itemIndex), 'Guest Link');
	const options = readCollection(ctx, 'options', itemIndex);
	const from = readDateTime(options.from, 'From', timeZone);
	const to = readDateTime(options.to, 'To', timeZone);
	const minimumMinutes = readMinimumMinutes(ctx.getNodeParameter('minimumMinutes', itemIndex, 0));

	const link = await getGuestLinkIfExists(ctx, guestLinkId);
	if (link === undefined) return [];
	const guestUserId = guestUserIdOf(link);
	if (guestUserId === null) {
		throw new NodeOperationError(ctx.getNode(), UNMATCHABLE_GUEST_LINK_MESSAGE);
	}
	const roomId = typeof link.roomId === 'string' ? link.roomId : '';
	if (roomId === '') {
		throw responseError(ctx.getNode(), 'alfaview did not return the room of the guest link.');
	}

	const bounds = guestLinkAttendanceWindow(link, from, to);
	if (bounds === undefined) {
		throw new InvalidInputError('This guest link has no validity period. Set From and To.');
	}
	const now = Date.now();
	const window = { from: Date.parse(bounds.from), to: Date.parse(bounds.to) };
	checkWindow(window.from, window.to, now);

	const entries = await listAttendances(ctx, roomId, window);
	const sessions = sessionsOfUser(entries, guestUserId);
	const summary = summarize(sessions, window, now, minimumMinutes);
	return [mapGuestLinkAttendance(link, window, minimumMinutes, summary, timeZone)];
}

export const attendance: ResourceDescription = {
	operationProperty,
	fields: showFor(RESOURCE, ['getForGuestLink'], getForGuestLinkFields),
	runners: { getForGuestLink: withPersonalDataOption('guestLinkAttendance', getForGuestLink) },
};
