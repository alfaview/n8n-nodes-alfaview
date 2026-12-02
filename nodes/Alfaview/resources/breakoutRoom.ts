// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Breakout Room > Create, Delete and Update (the API calls a breakout room a subroom). The
// resource value `breakoutRoom` uses the name that users see, and the field `subroomId` keeps the
// API name.
import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { readRequiredString } from '../domain/guestLinks';
import {
	checkSubroomName,
	findSubroom,
	listSubrooms,
	mapSubroom,
	readRoomId,
	roomPath,
	subroomPath,
	type ApiSubroom,
	type SubroomOutput,
} from '../domain/rooms';
import {
	readLocator,
	roomLocator,
	showFor,
	SUBROOM_LIST_ROOM_HELP,
	subroomOptions,
	type ResourceDescription,
} from '../fields';
import { withPersonalDataOption } from '../personalData';
import { subroomNameTooLongMessage } from '../shared/rooms';
import { responseError } from '../transport/errors';
import { apiRequest, type AlfaviewContext } from '../transport/request';
import { compact, readString } from '../values/inputs';

const RESOURCE = 'breakoutRoom';

export const SUBROOM_NAME_TOO_LONG_MESSAGE = subroomNameTooLongMessage('Breakout Room Name');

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
			description: 'Create a breakout room in a room',
			action: 'Create a breakout room',
		},
		{
			name: 'Delete',
			value: 'delete',
			description: 'Delete a breakout room of a room',
			action: 'Delete a breakout room',
		},
		{
			name: 'Update',
			value: 'update',
			description: 'Rename a breakout room',
			action: 'Update a breakout room',
		},
	],
	default: 'create',
};

const createFields: INodeProperties[] = [
	roomLocator({ required: true }),
	{
		displayName: 'Breakout Room Name',
		name: 'displayName',
		type: 'string',
		default: '',
		description: 'Leave empty for a numbered default name',
	},
];

const deleteFields: INodeProperties[] = [
	{
		displayName: 'Deleting a breakout room cannot be undone.',
		name: 'breakoutRoomDeleteNotice',
		type: 'notice',
		default: '',
	},
	roomLocator({ required: true, hint: SUBROOM_LIST_ROOM_HELP }),
	subroomOptions(),
];

const updateFields: INodeProperties[] = [
	roomLocator({ required: true, hint: SUBROOM_LIST_ROOM_HELP }),
	subroomOptions(),
	{
		displayName: 'Breakout Room Name',
		name: 'displayName',
		type: 'string',
		default: '',
		required: true,
		description: 'At most 32 bytes: 32 letters without accents, fewer with accents or emoji',
	},
];

/** Returns the room's breakout rooms, or none when the list fails (also for 401, 429 and 5xx). */
async function listSubroomsAfterCreate(
	ctx: AlfaviewContext,
	roomId: string,
): Promise<ApiSubroom[]> {
	try {
		return await listSubrooms(ctx, roomId);
	} catch {
		return [];
	}
}

/**
 * Creates the breakout room, then reads the room's breakout rooms for its name and sort order. If
 * the list fails or does not show the new breakout room yet, the output carries what is known,
 * because the breakout room exists and a failed operation would make a retry create a second one.
 * A name has at most 32 bytes, as for Update. alfaview refuses a longer one with 422.
 */
async function create(ctx: IExecuteFunctions, itemIndex: number): Promise<SubroomOutput> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const displayName = readString(
		ctx.getNodeParameter('displayName', itemIndex, ''),
		'Breakout Room Name',
	);
	if (displayName !== undefined) checkSubroomName(displayName);

	const { data } = await apiRequest<{ id?: unknown }>(ctx, {
		method: 'POST',
		path: `${roomPath(roomId)}/subrooms`,
		body: compact({ displayName }),
	});
	const id = data?.id;
	if (typeof id !== 'string' || id === '') {
		throw responseError(ctx.getNode(), 'alfaview did not return the ID of the new breakout room.');
	}

	const subroom = findSubroom(await listSubroomsAfterCreate(ctx, roomId), id);
	return mapSubroom(roomId, subroom ?? { id, ...compact({ displayName }) });
}

/** Returns the error for a breakout room that the room does not list. */
export function subroomNotFoundMessage(subroomId: string): string {
	return `alfaview could not find the breakout room ${subroomId} in this room, so this operation deleted nothing.`;
}

/**
 * Reads the room's breakout rooms first and deletes only a listed one. alfaview answers the delete
 * of an unknown breakout room, or of a breakout room of another room, with 204, so without the list
 * the operation would report a deletion that did not happen. A retry after a successful delete
 * fails the same way.
 */
async function remove(ctx: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const subroomId = readRequiredString(
		ctx.getNodeParameter('subroomId', itemIndex, ''),
		'Breakout Room',
	);

	const subroom = findSubroom(await listSubrooms(ctx, roomId), subroomId);
	if (subroom === undefined) {
		throw responseError(ctx.getNode(), subroomNotFoundMessage(subroomId), 404);
	}
	await apiRequest(ctx, { method: 'DELETE', path: subroomPath(roomId, subroom.id) });
	return { id: subroom.id, roomId, deleted: true };
}

/**
 * Renames the breakout room, then reads the room's breakout rooms for its sort order. alfaview
 * counts the name in bytes, so a name with accents or emoji reaches the limit with fewer letters.
 * The rename can be retried safely, so a failed read after it is a normal error.
 */
async function update(ctx: IExecuteFunctions, itemIndex: number): Promise<SubroomOutput> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const subroomId = readRequiredString(
		ctx.getNodeParameter('subroomId', itemIndex, ''),
		'Breakout Room',
	);
	const displayName = readRequiredString(
		ctx.getNodeParameter('displayName', itemIndex, ''),
		'Breakout Room Name',
	);
	checkSubroomName(displayName);

	await apiRequest(ctx, {
		method: 'PATCH',
		path: subroomPath(roomId, subroomId),
		body: { displayName },
	});
	const subroom = findSubroom(await listSubrooms(ctx, roomId), subroomId);
	return mapSubroom(roomId, subroom ?? { id: subroomId, displayName });
}

export const breakoutRoom: ResourceDescription = {
	operationProperty,
	fields: [
		...showFor(RESOURCE, ['create'], createFields),
		...showFor(RESOURCE, ['delete'], deleteFields),
		...showFor(RESOURCE, ['update'], updateFields),
	],
	runners: {
		create: withPersonalDataOption('breakoutRoom', create),
		delete: withPersonalDataOption('breakoutRoom', remove),
		update: withPersonalDataOption('breakoutRoom', update),
	},
};
