// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Group Link > Create, Delete, Get, Get Many and Update. A group link is one join URL that many
// people share.
import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import {
	getGroupLink,
	getGroupLinkIfExists,
	groupLinkOutputs,
	groupLinkPath,
	groupLinksHint,
	groupLinksPath,
	roomGroupLinkPath,
	type ApiGroupLink,
	type GroupLinkOutput,
} from '../domain/groupLinks';
import {
	allRoomsDeniedError,
	checkValidity,
	createdLinkId,
	DEFAULT_ORIGIN,
	LINK_LIST_ROOM_HELP,
	LINK_PAGE_SIZE,
	originMatches,
	readOrigin,
	readRequiredString,
	roomOfLinkToDelete,
	UNCERTAIN_CREATE_STATUSES,
	type LinkDeleteOutput,
} from '../domain/guestLinks';
import { readRoomId } from '../domain/rooms';
import {
	dateTimeField,
	groupLinkLocator,
	permissionGroupOptions,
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
import { newestFirst } from '../shared/polling';
import { normalizeTimestamp, platformTimeZone } from '../shared/time';
import { InvalidInputError, readBackCreated, responseError } from '../transport/errors';
import { fetchAllPages } from '../transport/pagination';
import { apiRequest } from '../transport/request';
import { compact, readBoolean, readDateTime, readString } from '../values/inputs';

const RESOURCE = 'groupLink';

export const PAST_VALID_UNTIL_MESSAGE =
	'Valid Until is in the past, so nobody could join with this link. Check the event time.';

export const UNCERTAIN_CREATE_MESSAGE =
	"alfaview reported an error while saving the group link. The link may still have been created. Check the room's group links before you retry this execution.";

export const NOT_FOUND_MESSAGE =
	"alfaview could not find the group link, so this operation deleted nothing. The link is already deleted, or this credential cannot see it: in a meeting room, only the meeting's creator can see its group links.";

/**
 * Returns the error for a new link that cannot be read back. The link exists, so a retry
 * duplicates it.
 */
export function createdButNotReadMessage(groupLinkId: string): string {
	return `alfaview created the group link ${groupLinkId}, but reading it back failed. Do not retry this execution: a retry creates a second group link. The link is in the room's group links in alfaview.`;
}

const operationProperty: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: [RESOURCE] } },
	options: [
		{
			name: 'Create',
			value: 'create',
			description: 'Create a group link that many people can share',
			action: 'Create a group link',
		},
		{
			name: 'Delete',
			value: 'delete',
			description: 'Delete a group link',
			action: 'Delete a group link',
		},
		{
			name: 'Get',
			value: 'get',
			description: 'Get a group link with its join URL',
			action: 'Get a group link',
		},
		{
			name: 'Get Many',
			value: 'getAll',
			description: 'Retrieve a list of group links',
			action: 'Get many group links',
		},
		{
			name: 'Update',
			value: 'update',
			description: 'Change a group link, for example its validity or description',
			action: 'Update a group link',
		},
	],
	default: 'create',
};

// Fields

function dialInField(): INodeProperties {
	return {
		displayName: 'Allow Dial-In',
		name: 'dialInAllowed',
		type: 'boolean',
		default: false,
		description: 'Whether people can also join by phone. Needs dial-in in your alfaview plan.',
	};
}

/**
 * Returns the Valid From field, read in the time zone of the workflow. `description` comes before
 * the common date and time help.
 */
function validFromField(description?: string): INodeProperties {
	return dateTimeField({ displayName: 'Valid From', name: 'validFrom', description });
}

/**
 * Returns the Valid Until field, read in the time zone of the workflow. `description` comes before
 * the common date and time help.
 */
function validUntilField(description?: string): INodeProperties {
	return dateTimeField({ displayName: 'Valid Until', name: 'validUntil', description });
}

const createFields: INodeProperties[] = [
	{
		displayName:
			'People who join with a group link cannot be matched to a person in attendance data. For personal links, use Guest Link > Create.',
		name: 'groupLinkCreateNotice',
		type: 'notice',
		default: '',
	},
	roomLocator({ required: true }),
	{
		displayName: 'Description',
		name: 'description',
		type: 'string',
		default: '',
		required: true,
		description: 'Shown in the list of links, for example Open house',
	},
	permissionGroupOptions({
		required: true,
		hint: 'Everyone who joins with this link gets the permissions of this group.',
	}),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		options: [
			dialInField(),
			{
				displayName: 'Origin',
				name: 'origin',
				type: 'string',
				default: '',
				description:
					'Where the link comes from, for example Open house 2026-10-07. The trigger event New Group Link can filter by it. At most 256 characters.',
			},
			validFromField('Empty means no start limit.'),
			validUntilField('Empty means no end limit. A time in the past is rejected.'),
		],
	},
];

const linkFields: INodeProperties[] = [
	roomLocator({ required: true, hint: LINK_LIST_ROOM_HELP }),
	groupLinkLocator({ required: true }),
];

const getManyFields: INodeProperties[] = [
	roomLocator({
		required: false,
		hint: 'Leave empty to search all rooms. That needs the user permissions List Rooms and Room Admin.',
	}),
];

const getManyFilterFields: INodeProperties[] = [
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		options: [
			{
				displayName: 'Origin Contains',
				name: 'originContains',
				type: 'string',
				default: '',
				description:
					'Only group links whose origin contains this text, for example n8n. Case does not matter.',
			},
		],
	},
];

const updateFields: INodeProperties[] = [
	{
		displayName:
			'Fields that you do not add stay unchanged. The join URL stays the same. alfaview sends no email for group links.',
		name: 'groupLinkUpdateNotice',
		type: 'notice',
		default: '',
	},
	...linkFields,
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		options: [
			dialInField(),
			{
				displayName: 'Description',
				name: 'description',
				type: 'string',
				default: '',
			},
			permissionGroupOptions({ required: false }),
			validFromField(),
			validUntilField(),
		],
	},
];

// Runners

/**
 * Returns the time zone of the workflow. Group link operations have no Time Zone field, so Valid
 * From and Valid Until without an offset are read in this zone, and the local times of the outputs
 * use it.
 */
function timeZoneOf(ctx: IExecuteFunctions): string {
	return platformTimeZone(ctx.getTimezone());
}

/**
 * Creates one group link, then reads it back for its join URL: the create answers with the ID
 * only. As for guest links, a 5xx does not mean that nothing was saved. Once the link is saved, no
 * error of the read back may ask for a retry, and the reads of the room and permission group names
 * never throw.
 */
async function create(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<GroupLinkOutput> {
	const timeZone = timeZoneOf(ctx);
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const description = readRequiredString(
		ctx.getNodeParameter('description', itemIndex, ''),
		'Description',
	);
	const permissionGroupId = readRequiredString(
		ctx.getNodeParameter('permissionGroupId', itemIndex, ''),
		'Permission Group',
	);
	const additionalFields = readCollection(ctx, 'additionalFields', itemIndex);
	const validFrom = readDateTime(additionalFields.validFrom, 'Valid From', timeZone);
	const validUntil = readDateTime(additionalFields.validUntil, 'Valid Until', timeZone);
	const dialInAllowed = readBoolean(additionalFields.dialInAllowed, 'Allow Dial-In') ?? false;

	checkValidity(validFrom, validUntil, Date.now(), PAST_VALID_UNTIL_MESSAGE);
	const origin = readOrigin(additionalFields.origin);

	const { status, data } = await apiRequest<unknown>(ctx, {
		method: 'POST',
		path: groupLinksPath(roomId),
		body: {
			create: [compact({ description, permissionGroupId, dialInAllowed, validFrom, validUntil })],
			origin: origin ?? DEFAULT_ORIGIN,
		},
		allowStatuses: UNCERTAIN_CREATE_STATUSES,
	});
	if (UNCERTAIN_CREATE_STATUSES.includes(status)) {
		throw responseError(ctx.getNode(), UNCERTAIN_CREATE_MESSAGE, status);
	}

	const groupLinkId = createdLinkId(ctx.getNode(), data, 'group link');
	const link = await readBackCreated(ctx.getNode(), createdButNotReadMessage(groupLinkId), () =>
		getGroupLink(ctx, groupLinkId),
	);
	const [output] = await groupLinkOutputs(ctx, lookups, [link], timeZone);
	return output;
}

/**
 * Reads the link first: the delete needs its room. A link of another room than the chosen one is
 * refused. A 404 fails the operation, as in Guest Link > Delete: alfaview also answers 404 for a
 * link it hides from this credential.
 */
async function remove(ctx: IExecuteFunctions, itemIndex: number): Promise<LinkDeleteOutput> {
	const chosenRoomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const groupLinkId = readRequiredString(readLocator(ctx, 'groupLinkId', itemIndex), 'Group Link');

	const link = await getGroupLinkIfExists(ctx, groupLinkId);
	if (link === undefined) throw responseError(ctx.getNode(), NOT_FOUND_MESSAGE, 404);
	const roomId = roomOfLinkToDelete(ctx.getNode(), link, chosenRoomId, 'group link');
	await apiRequest(ctx, { method: 'DELETE', path: roomGroupLinkPath(roomId, groupLinkId) });
	return { id: groupLinkId, deleted: true };
}

/**
 * Returns one group link. The Room field only feeds the list of the Group Link field. The local
 * times use the time zone of the workflow.
 */
async function get(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<GroupLinkOutput> {
	const groupLinkId = readRequiredString(readLocator(ctx, 'groupLinkId', itemIndex), 'Group Link');
	const link = await getGroupLink(ctx, groupLinkId);
	const [output] = await groupLinkOutputs(ctx, lookups, [link], timeZoneOf(ctx));
	return output;
}

/**
 * Reads every group link of the room (or of the company) and keeps those whose origin contains
 * the filter, newest first. The limit applies after the sort. A room that alfaview does not find
 * gives no item. The local times use the time zone of the workflow.
 */
async function getAll(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<GroupLinkOutput[]> {
	const roomId = readString(readLocator(ctx, 'roomId', itemIndex), 'Room');
	const filters = readCollection(ctx, 'filters', itemIndex);
	const originContains = readString(filters.originContains, 'Origin Contains');
	const limit = readLimit(ctx, itemIndex);

	const { status, items } = await fetchAllPages<ApiGroupLink>(ctx, groupLinksPath(roomId), {
		pageSize: LINK_PAGE_SIZE,
		allowStatuses: roomId === undefined ? [403, 404] : [404],
		tooManyResultsHint: groupLinksHint(roomId),
	});
	if (status >= 400) {
		if (roomId === undefined) throw allRoomsDeniedError(ctx.getNode(), 'Searching');
		return [];
	}

	const found = items
		.filter((link) => originMatches(link.origin, originContains))
		.map((link) => ({ id: link.id, createdAt: normalizeTimestamp(link.createdAt), link }))
		.sort(newestFirst)
		.map((match) => match.link);
	return groupLinkOutputs(
		ctx,
		lookups,
		limit === undefined ? found : found.slice(0, limit),
		timeZoneOf(ctx),
	);
}

/**
 * Sends only the fields that are set, then reads the link back. alfaview sends no email for group
 * links, so nothing is read before the change. The Room field only feeds the list.
 */
async function update(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<GroupLinkOutput> {
	const timeZone = timeZoneOf(ctx);
	const groupLinkId = readRequiredString(readLocator(ctx, 'groupLinkId', itemIndex), 'Group Link');
	const fields = readCollection(ctx, 'updateFields', itemIndex);
	const changes = compact({
		description: readString(fields.description, 'Description'),
		validFrom: readDateTime(fields.validFrom, 'Valid From', timeZone),
		validUntil: readDateTime(fields.validUntil, 'Valid Until', timeZone),
		permissionGroupId: readString(fields.permissionGroupId, 'Permission Group'),
		dialInAllowed: readBoolean(fields.dialInAllowed, 'Allow Dial-In'),
	});
	if (Object.keys(changes).length === 0) {
		throw new InvalidInputError('Choose at least one field to change.');
	}

	await apiRequest(ctx, { method: 'PATCH', path: groupLinkPath(groupLinkId), body: changes });
	const link = await getGroupLink(ctx, groupLinkId);
	const [output] = await groupLinkOutputs(ctx, lookups, [link], timeZone);
	return output;
}

export const groupLink: ResourceDescription = {
	operationProperty,
	fields: [
		...showFor(RESOURCE, ['create'], createFields),
		...showFor(RESOURCE, ['delete', 'get'], linkFields),
		...showFor(RESOURCE, ['getAll'], getManyFields),
		...returnAllFields(RESOURCE, 'getAll'),
		...showFor(RESOURCE, ['getAll'], getManyFilterFields),
		...showFor(RESOURCE, ['update'], updateFields),
	],
	runners: {
		create: withPersonalDataOption('groupLink', create),
		delete: withPersonalDataOption('groupLink', remove),
		get: withPersonalDataOption('groupLink', get),
		getAll: withPersonalDataOption('groupLink', getAll),
		update: withPersonalDataOption('groupLink', update),
	},
};
