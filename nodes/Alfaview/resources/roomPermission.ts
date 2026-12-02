// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Room Permission > Add, Remove and Update: the permissions of one user in a room. The permission
// groups come from the lookups, so the items of one execution share one read.
import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { readRequiredString } from '../domain/guestLinks';
import {
	getUserPermissions,
	mapRoomPermission,
	readPermissionChanges,
	readRoomId,
	readUserId,
	roomPath,
	type RoomPermissionOutput,
} from '../domain/rooms';
import {
	permissionGroupOptions,
	readCollection,
	readLocator,
	roomLocator,
	showFor,
	userLocator,
	type ResourceDescription,
} from '../fields';
import type { Lookups } from '../lookups';
import { withPersonalDataOption } from '../personalData';
import { newMemberPermissions } from '../shared/rooms';
import { InvalidInputError, responseError } from '../transport/errors';
import { apiRequest } from '../transport/request';

const RESOURCE = 'roomPermission';

const operationProperty: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: [RESOURCE] } },
	options: [
		{
			name: 'Add',
			value: 'add',
			description: 'Give a user permissions in a room',
			action: 'Add a room permission',
		},
		{
			name: 'Remove',
			value: 'remove',
			description: "Remove a user's permissions from a room",
			action: 'Remove a room permission',
		},
		{
			name: 'Update',
			value: 'update',
			description: "Change a user's permissions in a room",
			action: 'Update a room permission',
		},
	],
	default: 'add',
};

/** Returns the nine room permission fields, sorted by label (the labels of PERMISSION_LABELS). */
function permissionFields(): INodeProperties[] {
	return [
		{
			displayName: 'Admin',
			name: 'admin',
			type: 'boolean',
			default: false,
			description: 'Whether the user is an admin of the room',
		},
		{
			displayName: 'Change Permissions of Others',
			name: 'promote',
			type: 'boolean',
			default: false,
			description: 'Whether the user can change the permissions of other users',
		},
		{
			displayName: 'Chat',
			name: 'chat',
			type: 'boolean',
			default: false,
			description: 'Whether the user can chat',
		},
		{
			displayName: 'Join',
			name: 'join',
			type: 'boolean',
			default: false,
			description: 'Whether the user can join the room',
		},
		{
			displayName: 'Mark VIP',
			name: 'vip',
			type: 'boolean',
			default: false,
			description: 'Whether the user can mark other users as VIP',
		},
		{
			displayName: 'Share Screen',
			name: 'screen',
			type: 'boolean',
			default: false,
			description: 'Whether the user can share the screen',
		},
		{
			displayName: 'Speak',
			name: 'voice',
			type: 'boolean',
			default: false,
			description: 'Whether the user can speak',
		},
		{
			displayName: 'Upload Files',
			name: 'upload',
			type: 'boolean',
			default: false,
			description: 'Whether the user can upload files',
		},
		{
			displayName: 'Video',
			name: 'video',
			type: 'boolean',
			default: false,
			description: 'Whether the user can send video',
		},
	];
}

const addFields: INodeProperties[] = [
	roomLocator({ required: true }),
	userLocator({ required: true }),
	permissionGroupOptions({
		required: true,
		hint: "The user gets this group's permissions. The permissions below override single ones.",
	}),
	{
		displayName: 'Permissions',
		name: 'permissions',
		type: 'collection',
		placeholder: 'Add Permission',
		default: {},
		options: permissionFields(),
	},
];

const removeFields: INodeProperties[] = [
	roomLocator({ required: true }),
	userLocator({ required: true }),
];

const updateFields: INodeProperties[] = [
	roomLocator({ required: true }),
	userLocator({ required: true }),
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Permission',
		default: {},
		options: permissionFields(),
	},
];

function userPermissionPath(roomId: string, userId: string): string {
	return `${roomPath(roomId)}/permissions/${encodeURIComponent(userId)}`;
}

/**
 * Adds the user's permissions in the room. alfaview needs all nine permissions. They come from the
 * chosen permission group, and the set permission fields override single ones.
 */
async function add(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<RoomPermissionOutput> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const userId = readUserId(readLocator(ctx, 'userId', itemIndex));
	const permissionGroupId = readRequiredString(
		ctx.getNodeParameter('permissionGroupId', itemIndex, ''),
		'Permission Group',
	);
	const changes = readPermissionChanges(readCollection(ctx, 'permissions', itemIndex));

	const group = (await lookups.permissionGroups(ctx)).find(
		(candidate) => candidate.id.toLowerCase() === permissionGroupId.toLowerCase(),
	);
	if (group === undefined) {
		throw new InvalidInputError(
			'alfaview has no permission group with this ID. Choose a group from the list.',
		);
	}
	const permissions = newMemberPermissions(changes, group.permissions);

	const { status } = await apiRequest(ctx, {
		method: 'POST',
		path: `${roomPath(roomId)}/permissions`,
		body: { participantId: userId, permissions },
		allowStatuses: [409],
	});
	if (status === 409) {
		throw responseError(
			ctx.getNode(),
			'This user already has permissions in this room. Use Room Permission > Update.',
			409,
		);
	}

	const stored = await getUserPermissions(ctx, roomId, userId);
	return mapRoomPermission(roomId, userId, stored ?? permissions);
}

/**
 * Removes the user's permissions from the room. alfaview answers 204 also when the user had no
 * permissions in the room.
 */
async function remove(ctx: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const userId = readUserId(readLocator(ctx, 'userId', itemIndex));
	await apiRequest(ctx, { method: 'DELETE', path: userPermissionPath(roomId, userId) });
	return { roomId, userId, removed: true };
}

/** Sends only the set permissions, then reads the user's permissions in the room back. */
async function update(ctx: IExecuteFunctions, itemIndex: number): Promise<RoomPermissionOutput> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const userId = readUserId(readLocator(ctx, 'userId', itemIndex));
	const changes = readPermissionChanges(readCollection(ctx, 'updateFields', itemIndex));
	if (Object.keys(changes).length === 0) {
		throw new InvalidInputError('Choose at least one permission to change.');
	}

	await apiRequest(ctx, {
		method: 'PATCH',
		path: userPermissionPath(roomId, userId),
		body: changes,
	});
	const stored = await getUserPermissions(ctx, roomId, userId);
	return mapRoomPermission(roomId, userId, stored ?? changes);
}

export const roomPermission: ResourceDescription = {
	operationProperty,
	fields: [
		...showFor(RESOURCE, ['add'], addFields),
		...showFor(RESOURCE, ['remove'], removeFields),
		...showFor(RESOURCE, ['update'], updateFields),
	],
	runners: {
		add: withPersonalDataOption('roomPermission', add),
		remove: withPersonalDataOption('roomPermission', remove),
		update: withPersonalDataOption('roomPermission', update),
	},
};
