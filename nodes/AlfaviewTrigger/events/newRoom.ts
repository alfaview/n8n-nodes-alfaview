// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New Room: every page of rooms of the chosen type, the rooms created in the last 7 days,
// and the Room output.
import type { IPollFunctions } from 'n8n-workflow';
import {
	listRooms,
	mapRoom,
	readRoomType,
	ROOM_TYPE_HELP,
	type ApiRoom,
} from '../../Alfaview/domain/rooms';
import { newestItems, SAMPLE_ITEM_COUNT } from '../../Alfaview/shared/polling';
import { normalizeTimestamp } from '../../Alfaview/shared/time';
import {
	createdItemCandidates,
	type CreatedItem,
	type EventPoll,
	type TriggerEvent,
} from './triggerEvent';

function start(ctx: IPollFunctions): EventPoll<ApiRoom> {
	const roomType = readRoomType(ctx.getNodeParameter('roomType', 'room'));

	const listCreatedRooms = async (): Promise<CreatedItem<ApiRoom>[]> =>
		(await listRooms(ctx, roomType)).map((room) => ({
			id: room.id,
			createdAt: normalizeTimestamp(room.createdAt),
			data: room,
		}));

	return {
		keyParameters: [roomType],
		async sample() {
			return newestItems(await listCreatedRooms(), SAMPLE_ITEM_COUNT).map((item) =>
				mapRoom(item.data),
			);
		},
		async candidates(now) {
			return createdItemCandidates(await listCreatedRooms(), now);
		},
		async outputs(fresh) {
			return fresh.map((candidate) => ({ id: candidate.id, json: mapRoom(candidate.data) }));
		},
	};
}

export const newRoom: TriggerEvent = {
	shape: 'room',
	fields: [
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
	start,
};
