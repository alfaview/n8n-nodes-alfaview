// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// File Sharing > Get and Update: the file sharing settings and storage limits of a room.
import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import {
	fileShareSettingsPath,
	readRoomFileSharing,
	type FileSharingOutput,
} from '../domain/fileSharing';
import { getRoom, readRoomId } from '../domain/rooms';
import {
	readCollection,
	readLocator,
	roomLocator,
	showFor,
	type ResourceDescription,
} from '../fields';
import { withPersonalDataOption } from '../personalData';
import { InvalidInputError, responseError } from '../transport/errors';
import { apiRequest } from '../transport/request';
import { compact, readBoolean, readString } from '../values/inputs';

const RESOURCE = 'fileSharing';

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
			description: 'Get the file sharing settings and storage limits of a room',
			action: 'Get the file sharing settings of a room',
		},
		{
			name: 'Update',
			value: 'update',
			description: 'Change the file sharing settings of a room',
			action: 'Update the file sharing settings of a room',
		},
	],
	default: 'get',
};

const updateFields: INodeProperties[] = [
	{
		displayName:
			'Fields that you do not add stay unchanged. When file sharing is off for your whole company, it stays off in every room.',
		name: 'fileSharingUpdateNotice',
		type: 'notice',
		default: '',
	},
	roomLocator({ required: true }),
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		options: [
			{
				displayName: 'Default Access to New Files',
				name: 'defaultAccessLevel',
				type: 'options',
				options: [
					{ name: 'Downloadable', value: 'downloadable' },
					{ name: 'Hidden', value: 'hidden' },
					{ name: 'Visible', value: 'visible' },
				],
				default: 'visible',
				description:
					'The access that a new file gets in this room. Hidden: other participants do not see the file. Visible: everyone in the room sees it. Downloadable: everyone in the room can also download it. Moderators can always download files.',
			},
			{
				displayName: 'Enable File Sharing',
				name: 'enabled',
				type: 'boolean',
				default: false,
				description: 'Whether people can share files in this room',
			},
			{
				displayName: 'Participants Can Upload',
				name: 'participantsCanUpload',
				type: 'boolean',
				default: false,
				description:
					'Whether participants with the room permission Upload Files can upload files too. When false, only moderators can upload files.',
			},
		],
	},
];

type AccessLevel = 'hidden' | 'visible' | 'downloadable';

function readAccessLevel(value: unknown): AccessLevel | undefined {
	const text = readString(value, 'Default Access to New Files')?.toLowerCase();
	if (text === undefined) return undefined;
	if (text === 'hidden' || text === 'visible' || text === 'downloadable') return text;
	throw new InvalidInputError(
		'Default Access to New Files must be Hidden, Visible or Downloadable.',
	);
}

/**
 * Returns the file sharing settings and limits of the room. alfaview answers default settings for
 * a room that does not exist, so the room is read first, and a room that alfaview does not find
 * gives no item.
 */
async function get(ctx: IExecuteFunctions, itemIndex: number): Promise<FileSharingOutput[]> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	if ((await getRoom(ctx, roomId, { allowNotFound: true })) === undefined) return [];
	return [await readRoomFileSharing(ctx, roomId)];
}

/** Returns the error for a room that alfaview does not find. */
export function roomNotFoundMessage(roomId: string): string {
	return `alfaview could not find the room ${roomId}, so this operation changed nothing.`;
}

/**
 * Reads the room, sends only the fields that are set, then reads the settings and limits back.
 * alfaview stores settings for a room that does not exist and answers 204, so the room read is the
 * only way to report a wrong room. The change can be retried safely, so a failed read after it is
 * a normal error.
 */
async function update(ctx: IExecuteFunctions, itemIndex: number): Promise<FileSharingOutput> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const fields = readCollection(ctx, 'updateFields', itemIndex);
	const changes = compact({
		enabled: readBoolean(fields.enabled, 'Enable File Sharing'),
		defaultAccessLevel: readAccessLevel(fields.defaultAccessLevel),
		participantsCanUpload: readBoolean(fields.participantsCanUpload, 'Participants Can Upload'),
	});
	if (Object.keys(changes).length === 0) {
		throw new InvalidInputError('Choose at least one field to change.');
	}

	if ((await getRoom(ctx, roomId, { allowNotFound: true })) === undefined) {
		throw responseError(ctx.getNode(), roomNotFoundMessage(roomId), 404);
	}
	await apiRequest(ctx, { method: 'PATCH', path: fileShareSettingsPath(roomId), body: changes });
	return readRoomFileSharing(ctx, roomId);
}

export const fileSharing: ResourceDescription = {
	operationProperty,
	fields: [
		...showFor(RESOURCE, ['get'], [roomLocator({ required: true })]),
		...showFor(RESOURCE, ['update'], updateFields),
	],
	runners: {
		get: withPersonalDataOption('fileSharing', get),
		update: withPersonalDataOption('fileSharing', update),
	},
};
