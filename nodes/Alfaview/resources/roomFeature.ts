// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Room Feature > Reset and Update: turn the features of a room on or off, or back to the default.
import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import {
	FEATURE_KEYS,
	FEATURE_LABELS,
	mapRoomFeatures,
	readFeatureState,
	readRoomId,
	roomPath,
	type ApiRoom,
	type FeatureKey,
	type RoomFeaturesOutput,
} from '../domain/rooms';
import {
	readCollection,
	readLocator,
	roomLocator,
	showFor,
	type ResourceDescription,
} from '../fields';
import { withPersonalDataOption } from '../personalData';
import { InvalidInputError } from '../transport/errors';
import { apiRequest } from '../transport/request';

const RESOURCE = 'roomFeature';

const operationProperty: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: [RESOURCE] } },
	options: [
		{
			name: 'Reset',
			value: 'reset',
			description: 'Set every feature of a room back to the default',
			action: 'Reset the features of a room',
		},
		{
			name: 'Update',
			value: 'update',
			description: 'Turn room features on or off',
			action: 'Update the features of a room',
		},
	],
	default: 'update',
};

/** One field per feature, sorted by label. */
const featureFields: INodeProperties[] = FEATURE_KEYS.map(
	(key): INodeProperties => ({
		displayName: FEATURE_LABELS[key],
		name: key,
		type: 'options',
		options: [
			{ name: 'Default', value: 'default' },
			{ name: 'Off', value: 'disabled' },
			{ name: 'On', value: 'enabled' },
		],
		default: 'default',
	}),
).sort((left, right) => left.displayName.localeCompare(right.displayName, 'en'));

const updateFields: INodeProperties[] = [
	{
		displayName:
			"Fields that you do not add stay unchanged. Default removes the room's own setting.",
		name: 'roomFeatureUpdateNotice',
		type: 'notice',
		default: '',
	},
	roomLocator({ required: true }),
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Feature',
		default: {},
		options: featureFields,
	},
];

const resetFields: INodeProperties[] = [
	{
		displayName: "Every feature loses the room's own setting and goes back to Default.",
		name: 'roomFeatureResetNotice',
		type: 'notice',
		default: '',
	},
	roomLocator({ required: true }),
];

/** Sends only the features that are set, then reads all features back. */
async function update(ctx: IExecuteFunctions, itemIndex: number): Promise<RoomFeaturesOutput> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const fields = readCollection(ctx, 'updateFields', itemIndex);
	const changes: Partial<Record<FeatureKey, string>> = {};
	for (const key of FEATURE_KEYS) {
		const state = readFeatureState(fields[key], FEATURE_LABELS[key]);
		if (state !== undefined) changes[key] = state;
	}
	if (Object.keys(changes).length === 0) {
		throw new InvalidInputError('Choose at least one feature to change.');
	}

	const path = `${roomPath(roomId)}/features`;
	await apiRequest(ctx, { method: 'PATCH', path, body: changes });
	const { data } = await apiRequest<ApiRoom['features']>(ctx, { method: 'GET', path });
	return mapRoomFeatures(roomId, data);
}

/**
 * Removes every feature setting of the room, so each feature follows the default again, then
 * reads all features back. The reset can be retried safely, so a failed read is a normal error.
 */
async function reset(ctx: IExecuteFunctions, itemIndex: number): Promise<RoomFeaturesOutput> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const path = `${roomPath(roomId)}/features`;
	await apiRequest(ctx, { method: 'DELETE', path });
	const { data } = await apiRequest<ApiRoom['features']>(ctx, { method: 'GET', path });
	return mapRoomFeatures(roomId, data);
}

export const roomFeature: ResourceDescription = {
	operationProperty,
	fields: [
		...showFor(RESOURCE, ['reset'], resetFields),
		...showFor(RESOURCE, ['update'], updateFields),
	],
	runners: {
		reset: withPersonalDataOption('roomFeatures', reset),
		update: withPersonalDataOption('roomFeatures', update),
	},
};
