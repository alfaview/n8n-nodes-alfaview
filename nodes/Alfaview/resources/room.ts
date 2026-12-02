// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Room > Create, Delete, Get, Get Many and Update, for rooms and departments.
import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { readRequiredString } from '../domain/guestLinks';
import {
	findRoomType,
	getRoom,
	listRooms,
	listRoomTypes,
	mapRoom,
	readQuotas,
	readRoomId,
	readRoomType,
	ROOM_TYPE_HELP,
	roomPath,
	type Quotas,
	type RoomOutput,
} from '../domain/rooms';
import {
	departmentLocator,
	readCollection,
	readLimit,
	readLocator,
	returnAllFields,
	roomLocator,
	showFor,
	type ResourceDescription,
} from '../fields';
import {
	findRoomsByName,
	noPlanRoomTypeMessage,
	noRoomTypeLimitsMessage,
	roomTypeQuotas,
} from '../shared/rooms';
import { withPersonalDataOption } from '../personalData';
import { InvalidInputError, readBackCreated, responseError } from '../transport/errors';
import { apiRequest } from '../transport/request';
import { compact, readBoolean, readString } from '../values/inputs';

const RESOURCE = 'room';

const operationProperty: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: [RESOURCE] } },
	options: [
		{ name: 'Create', value: 'create', description: 'Create a room', action: 'Create a room' },
		{ name: 'Delete', value: 'delete', description: 'Delete a room', action: 'Delete a room' },
		{ name: 'Get', value: 'get', description: 'Get a room', action: 'Get a room' },
		{
			name: 'Get Many',
			value: 'getAll',
			description: 'Retrieve a list of rooms',
			action: 'Get many rooms',
		},
		{
			name: 'Update',
			value: 'update',
			description: 'Update the name, waiting room or passcode setting of a room',
			action: 'Update a room',
		},
	],
	default: 'create',
};

const createFields: INodeProperties[] = [
	{
		displayName: 'Room Name',
		name: 'displayName',
		type: 'string',
		default: '',
		required: true,
	},
	{
		displayName: 'Room or Department',
		name: 'type',
		type: 'options',
		options: [
			{ name: 'Department', value: 'department' },
			{ name: 'Room', value: 'room' },
		],
		default: 'room',
		required: true,
		hint: ROOM_TYPE_HELP,
	},
	{
		displayName: 'Enable Waiting Room',
		name: 'waitingRoomEnabled',
		type: 'boolean',
		default: false,
		description:
			'Whether participants wait until a moderator lets them in. Departments cannot have a waiting room.',
	},
	departmentLocator(),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		options: [
			{
				displayName: 'Active Participants Quota',
				name: 'activeParticipants',
				type: 'number',
				typeOptions: { minValue: 0 },
				default: 0,
				description:
					'Set all three quota fields or none, or choose Plan Room Type. alfaview checks them against the company plan.',
			},
			{
				displayName: 'Passcode Required',
				name: 'passcodeRequired',
				type: 'boolean',
				default: false,
				description: 'Whether everyone who joins must enter the passcode of the room',
			},
			{
				displayName: 'Plan Room Type Name or ID',
				name: 'planRoomType',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getPlanRoomTypes' },
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				hint: 'Fills Active Participants Quota and Spectator Quota with the limits of this room type of your alfaview plan. Leave Video Tiles per Page empty. When this room type has no free place, alfaview counts the room against a larger room type that has one, or refuses the room when none has one.',
			},
			{
				displayName: 'Spectator Quota',
				name: 'spectatorOnlyParticipants',
				type: 'number',
				typeOptions: { minValue: 0 },
				default: 0,
			},
			{
				displayName: 'Video Tiles per Page',
				name: 'maxVideoTilesPerPage',
				type: 'number',
				typeOptions: { minValue: 0 },
				default: 0,
			},
			{
				displayName: 'Waiting Room Welcome Note',
				name: 'waitingRoomWelcomeNote',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				description: 'Shown to people in the waiting room',
			},
		],
	},
];

const getManyFields: INodeProperties[] = [
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		options: [
			{
				displayName: 'Room Name',
				name: 'displayName',
				type: 'string',
				default: '',
				description:
					'Rooms with exactly this name come first, then rooms whose name contains it. Case does not matter.',
			},
			{
				displayName: 'Room or Department',
				name: 'roomType',
				type: 'options',
				options: [
					{ name: 'Department', value: 'department' },
					{ name: 'Room', value: 'room' },
				],
				default: 'room',
				hint: ROOM_TYPE_HELP,
			},
		],
	},
];

const updateFields: INodeProperties[] = [
	roomLocator({ required: true }),
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		options: [
			{
				displayName: 'Enable Waiting Room',
				name: 'waitingRoomEnabled',
				type: 'boolean',
				default: false,
				description:
					'Whether participants wait until a moderator lets them in. Departments cannot have a waiting room.',
			},
			{
				displayName: 'Passcode Required',
				name: 'passcodeRequired',
				type: 'boolean',
				default: false,
				description: 'Whether everyone who joins must enter the passcode of the room',
			},
			{
				displayName: 'Room Name',
				name: 'displayName',
				type: 'string',
				default: '',
			},
			{
				displayName: 'Waiting Room Welcome Note',
				name: 'waitingRoomWelcomeNote',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				description: 'Shown to people in the waiting room',
			},
		],
	},
];

// Room > Create

/**
 * Returns the error for a new room that cannot be read back. The room exists, so a retry
 * duplicates it.
 */
export function createdButNotReadMessage(roomId: string): string {
	return `alfaview created the room ${roomId}, but reading it back failed. Do not retry this execution: a retry creates a second room. Use Room > Get with this ID to read it.`;
}

/**
 * Returns the quotas of the plan room type `name`, with 0 video tiles per page: the value that
 * alfaview uses for a room created without quotas.
 */
async function planRoomTypeQuotas(ctx: IExecuteFunctions, name: string): Promise<Quotas> {
	const type = findRoomType(await listRoomTypes(ctx), name);
	if (type === undefined) {
		throw new InvalidInputError(noPlanRoomTypeMessage(name));
	}
	const quotas = roomTypeQuotas(type);
	if (quotas === undefined) {
		throw responseError(ctx.getNode(), noRoomTypeLimitsMessage(type.name));
	}
	return quotas;
}

/**
 * Creates the room, then reads it back for the full Room output. Once the room is saved, no error
 * of the read back may ask for a retry.
 */
async function create(ctx: IExecuteFunctions, itemIndex: number): Promise<RoomOutput> {
	const displayName = readRequiredString(
		ctx.getNodeParameter('displayName', itemIndex, ''),
		'Room Name',
	);
	const type = readRoomType(ctx.getNodeParameter('type', itemIndex, 'room'));
	const waitingRoomEnabled =
		readBoolean(
			ctx.getNodeParameter('waitingRoomEnabled', itemIndex, false),
			'Enable Waiting Room',
		) ?? false;
	const additionalFields = readCollection(ctx, 'additionalFields', itemIndex);
	const waitingRoomWelcomeNote = readString(
		additionalFields.waitingRoomWelcomeNote,
		'Waiting Room Welcome Note',
	);
	const parentId = readString(readLocator(ctx, 'parentId', itemIndex), 'Parent Department');
	const passcodeRequired = readBoolean(additionalFields.passcodeRequired, 'Passcode Required');
	const quotaInput = readQuotas(additionalFields);

	if (type === 'department' && (waitingRoomEnabled || waitingRoomWelcomeNote !== undefined)) {
		throw new InvalidInputError(
			'Departments cannot have a waiting room. Set Enable Waiting Room to false and leave Waiting Room Welcome Note empty.',
		);
	}

	const quotas =
		quotaInput.planRoomType === undefined
			? quotaInput.quotas
			: await planRoomTypeQuotas(ctx, quotaInput.planRoomType);

	const { data } = await apiRequest<{ id?: unknown }>(ctx, {
		method: 'POST',
		path: '/v2/rooms',
		body: compact({
			displayName,
			type,
			waitingRoomEnabled,
			waitingRoomWelcomeNote,
			parentId,
			passcodeRequired,
			quotas,
		}),
	});
	if (typeof data?.id !== 'string' || data.id === '') {
		throw responseError(ctx.getNode(), 'alfaview did not return the ID of the new room.');
	}
	const roomId = data.id;
	return mapRoom(
		await readBackCreated(ctx.getNode(), createdButNotReadMessage(roomId), () =>
			getRoom(ctx, roomId),
		),
	);
}

// Room > Delete, Get and Update

/**
 * Deletes the room. alfaview answers 204 also when the room is already gone, so a retry succeeds
 * too.
 */
async function remove(ctx: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	await apiRequest(ctx, { method: 'DELETE', path: roomPath(roomId) });
	return { id: roomId, deleted: true };
}

async function get(ctx: IExecuteFunctions, itemIndex: number): Promise<RoomOutput> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	return mapRoom(await getRoom(ctx, roomId));
}

/**
 * Sends only the fields that are set. `permissions` and `subrooms` are never sent: they replace
 * the whole list in alfaview.
 */
async function update(ctx: IExecuteFunctions, itemIndex: number): Promise<RoomOutput> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const fields = readCollection(ctx, 'updateFields', itemIndex);
	const changes = compact({
		displayName: readString(fields.displayName, 'Room Name'),
		waitingRoomEnabled: readBoolean(fields.waitingRoomEnabled, 'Enable Waiting Room'),
		waitingRoomWelcomeNote: readString(fields.waitingRoomWelcomeNote, 'Waiting Room Welcome Note'),
		passcodeRequired: readBoolean(fields.passcodeRequired, 'Passcode Required'),
	});
	if (Object.keys(changes).length === 0) {
		throw new InvalidInputError('Choose at least one field to change.');
	}

	await apiRequest(ctx, { method: 'PATCH', path: roomPath(roomId), body: changes });
	return mapRoom(await getRoom(ctx, roomId));
}

// Room > Get Many

/**
 * Returns the rooms of the chosen type. Without Room Name, they come in the order of the API, and
 * the reading stops at the limit. With Room Name, case-insensitive, rooms whose name equals it
 * come first, then rooms whose name contains it, each group sorted by name. The limit applies
 * after the sort. No match gives no item.
 */
async function getAll(ctx: IExecuteFunctions, itemIndex: number): Promise<RoomOutput[]> {
	const filters = readCollection(ctx, 'filters', itemIndex);
	const displayName = readString(filters.displayName, 'Room Name');
	const roomType = readRoomType(filters.roomType);
	const limit = readLimit(ctx, itemIndex);

	if (displayName === undefined) {
		return (await listRooms(ctx, roomType, { limit })).map(mapRoom);
	}

	const rooms = (await listRooms(ctx, roomType)).map(mapRoom);
	const found = findRoomsByName(rooms, displayName);
	return limit === undefined ? found : found.slice(0, limit);
}

export const room: ResourceDescription = {
	operationProperty,
	fields: [
		...showFor(RESOURCE, ['create'], createFields),
		...showFor(
			RESOURCE,
			['delete'],
			[roomLocator({ required: true, hint: 'Deleting a room cannot be undone.' })],
		),
		...showFor(RESOURCE, ['get'], [roomLocator({ required: true })]),
		...returnAllFields(RESOURCE, 'getAll'),
		...showFor(RESOURCE, ['getAll'], getManyFields),
		...showFor(RESOURCE, ['update'], updateFields),
	],
	runners: {
		create: withPersonalDataOption('room', create),
		delete: withPersonalDataOption('room', remove),
		get: withPersonalDataOption('room', get),
		getAll: withPersonalDataOption('room', getAll),
		update: withPersonalDataOption('room', update),
	},
};
