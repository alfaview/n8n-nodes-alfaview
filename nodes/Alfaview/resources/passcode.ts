// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Passcode > Get and Regenerate: read the passcode of a room, or replace it with a new one.
import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import {
	mapPasscode,
	PASSCODE_HELP,
	passcodePath,
	type ApiPasscode,
	type PasscodeOutput,
} from '../domain/passcode';
import { readRoomId } from '../domain/rooms';
import { readLocator, roomLocator, showFor, type ResourceDescription } from '../fields';
import type { Lookups } from '../lookups';
import { withPersonalDataOption } from '../personalData';
import { responseError } from '../transport/errors';
import { apiRequest } from '../transport/request';

const RESOURCE = 'passcode';

const operationProperty: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: [RESOURCE] } },
	options: [
		{
			name: 'Get',
			value: 'get',
			description: 'Get the current passcode of a room',
			action: 'Get the passcode of a room',
		},
		{
			name: 'Regenerate',
			value: 'regenerate',
			description: 'Generate a new passcode for a room. The old passcode stops working.',
			action: 'Regenerate the passcode of a room',
		},
	],
	default: 'get',
};

const getFields: INodeProperties[] = [
	{
		displayName: `${PASSCODE_HELP} Finds nothing when the room has no passcode yet. Passcode > Regenerate makes one.`,
		name: 'passcodeGetNotice',
		type: 'notice',
		default: '',
	},
	roomLocator({ required: true }),
];

const regenerateFields: INodeProperties[] = [
	{
		displayName: `${PASSCODE_HELP} The old passcode stops working at once, also in invitations that you already sent. A retry of this execution makes another new passcode. alfaview asks for the passcode only when Passcode Required is on (Room > Update).`,
		name: 'passcodeRegenerateNotice',
		type: 'notice',
		default: '',
	},
	roomLocator({ required: true }),
];

export const ROOM_NOT_FOUND_MESSAGE =
	'alfaview could not find the room. It was deleted, or this credential cannot see it.';

/**
 * Returns the current passcode of the room. alfaview answers a room without a passcode with 200
 * and an empty passcode, which gives no item. It answers 404 only for a room that it does not find
 * or that the API key's user cannot see, which fails the operation with the not-found error.
 */
async function get(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<PasscodeOutput[]> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));

	const { status, data } = await apiRequest<ApiPasscode>(ctx, {
		method: 'GET',
		path: passcodePath(roomId),
		allowNotFound: true,
	});
	if (status === 404) throw responseError(ctx.getNode(), ROOM_NOT_FOUND_MESSAGE, 404);
	const passcode = mapPasscode(roomId, null, data);
	if (passcode.passcode === null) return [];

	return [{ ...passcode, roomName: await lookups.roomName(ctx, roomId) }];
}

/** Returns the error for a regeneration that alfaview answers without the new passcode. */
export function passcodeNotReturnedMessage(roomId: string): string {
	return `alfaview made a new passcode for the room ${roomId}, but did not return it. Use Passcode > Get to read it.`;
}

/**
 * Makes a new passcode, and the old one stops working at once. The response carries the new
 * passcode, so nothing is read back. A retry only makes another passcode.
 */
async function regenerate(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<PasscodeOutput> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));

	const { data } = await apiRequest<ApiPasscode>(ctx, {
		method: 'POST',
		path: passcodePath(roomId),
	});
	const passcode = mapPasscode(roomId, null, data);
	if (passcode.passcode === null) {
		throw responseError(ctx.getNode(), passcodeNotReturnedMessage(roomId));
	}
	return { ...passcode, roomName: await lookups.roomName(ctx, roomId) };
}

export const passcode: ResourceDescription = {
	operationProperty,
	fields: [
		...showFor(RESOURCE, ['get'], getFields),
		...showFor(RESOURCE, ['regenerate'], regenerateFields),
	],
	runners: {
		get: withPersonalDataOption('passcode', get),
		regenerate: withPersonalDataOption('passcode', regenerate),
	},
};
