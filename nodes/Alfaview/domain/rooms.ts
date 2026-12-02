// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Rooms for the n8n node: the field labels, the readers with the n8n labels and the room requests.
// The API shapes and the rules that do not depend on n8n are in ../shared/rooms.ts. The room name
// lookup is in ../lookups.ts.
import { platform } from '../platform';
import {
	createRoomReaders,
	readRoomTypeList,
	readSubrooms,
	roomPath,
	type ApiPermissions,
	type ApiRoom,
	type ApiRoomPermissions,
	type ApiRoomType,
	type ApiSubroom,
	type FeatureKey,
	type PermissionKey,
	type RoomType,
} from '../shared/rooms';
import { responseError } from '../transport/errors';
import { fetchAllPages } from '../transport/pagination';
import { apiRequest, type AlfaviewContext } from '../transport/request';

export {
	byLabel,
	byRoomTypeSize,
	bySortOrder,
	FEATURE_KEYS,
	findRoomType,
	findSubroom,
	mapRoom,
	mapRoomFeatures,
	mapRoomPermission,
	mapSubroom,
	PERMISSION_INPUT_ORDER,
	PERMISSION_KEYS,
	planRoomTypeLabel,
	roomLabel,
	roomPath,
	subroomPath,
} from '../shared/rooms';
export type {
	ApiParticipantPermissions,
	ApiPermissions,
	ApiRoom,
	ApiRoomPermissions,
	ApiRoomType,
	ApiSubroom,
	FeatureKey,
	PermissionKey,
	QuotaInput,
	Quotas,
	RoomDeleteOutput,
	RoomFeaturesMap,
	RoomFeaturesOutput,
	RoomOutput,
	RoomPermissionOutput,
	RoomPermissionRemovalOutput,
	RoomType,
	SubroomDeleteOutput,
	SubroomOutput,
	SubroomSummary,
} from '../shared/rooms';

// Labels

export const ROOM_TYPE_HELP = 'Departments hold rooms and cannot be joined.';

/** The labels of the feature fields. */
export const FEATURE_LABELS: Record<FeatureKey, string> = {
	disableCameraOff: 'Prevent Turning the Camera Off',
	sixteenByNineVideos: '16:9 Videos',
	centeredVideoGrid: 'Centered Video Grid',
	allowCopyRoomInfo: 'Allow Copying the Participant List',
	sortVideoGridAlphabetically: 'Sort Video Grid Alphabetically',
	raiseHands: 'Raise Hands',
	showRaisedHandsOnlyToModerators: 'Show Raised Hands Only to Moderators',
	shareContentOnlyToModerators: 'Show Screen Shares Only to Moderators',
	blockWebclient: 'Hide Browser Join Button',
	disableMiniWindow: 'Disable Mini Window',
	disableJoinAndLeaveNotifications: 'Disable Join and Leave Notifications',
	localRecording: 'Local Recording',
	liveStreaming: 'Live Streaming',
	examScreenshare: 'Exam Screen Sharing',
};

/** The labels of the room permission fields. */
export const PERMISSION_LABELS: Record<PermissionKey, string> = {
	admin: 'Admin',
	voice: 'Speak',
	video: 'Video',
	promote: 'Change Permissions of Others',
	join: 'Join',
	screen: 'Share Screen',
	vip: 'Mark VIP',
	chat: 'Chat',
	upload: 'Upload Files',
};

// Input readers and checks

/** The room readers and checks with the n8n field labels. */
export const {
	readRoomId,
	readUserId,
	readRoomType,
	readPermissionChanges,
	readQuotas,
	checkSubroomName,
	readFeatureState,
} = createRoomReaders(platform, {
	room: 'Room',
	user: 'User',
	roomType: 'Room or Department',
	planRoomType: 'Plan Room Type',
	quotas: {
		activeParticipants: 'Active Participants Quota',
		spectatorOnlyParticipants: 'Spectator Quota',
		maxVideoTilesPerPage: 'Video Tiles per Page',
	},
	permissions: PERMISSION_LABELS,
	subroomName: 'Breakout Room Name',
});

// Requests

/** Returns the room (`GET /v2/rooms/{id}`). With `allowNotFound`, a 404 gives `undefined`. */
export function getRoom(ctx: AlfaviewContext, roomId: string): Promise<ApiRoom>;
export function getRoom(
	ctx: AlfaviewContext,
	roomId: string,
	options: { allowNotFound: true },
): Promise<ApiRoom | undefined>;
export async function getRoom(
	ctx: AlfaviewContext,
	roomId: string,
	options: { allowNotFound?: boolean } = {},
): Promise<ApiRoom | undefined> {
	const { status, data } = await apiRequest<ApiRoom>(ctx, {
		method: 'GET',
		path: roomPath(roomId),
		allowNotFound: options.allowNotFound === true,
	});
	if (status === 404) return undefined;
	if (typeof data !== 'object' || data === null || typeof data.id !== 'string') {
		throw responseError(ctx.getNode(), 'alfaview did not return the room.');
	}
	return data;
}

/**
 * Returns the rooms of one type from every page of `GET /v2/rooms`, or the first `limit` rooms in
 * the order of the API.
 */
export async function listRooms(
	ctx: AlfaviewContext,
	roomType: RoomType,
	options: { limit?: number } = {},
): Promise<ApiRoom[]> {
	const { items } = await fetchAllPages<ApiRoom>(ctx, '/v2/rooms', {
		qs: { roomTypes: roomType },
		pageSize: 50,
		limit: options.limit,
	});
	return items;
}

/**
 * Returns the breakout rooms of a room (`GET /v2/rooms/{roomId}/subrooms`, a bare array with one
 * page). A `null` body means none. Entries without an ID are left out.
 */
export async function listSubrooms(ctx: AlfaviewContext, roomId: string): Promise<ApiSubroom[]> {
	const { data } = await apiRequest<unknown>(ctx, {
		method: 'GET',
		path: `${roomPath(roomId)}/subrooms`,
	});
	const subrooms = readSubrooms(data);
	if (subrooms === undefined) {
		throw responseError(ctx.getNode(), 'alfaview sent an unexpected breakout room response.');
	}
	return subrooms;
}

/**
 * Returns the room types of the company's plan (`GET /v2/room-types`, a bare array with one page).
 * A `null` body means none. Entries without a text name are left out, but the entry with an empty
 * name stays.
 */
export async function listRoomTypes(ctx: AlfaviewContext): Promise<ApiRoomType[]> {
	const { data } = await apiRequest<unknown>(ctx, { method: 'GET', path: '/v2/room-types' });
	const types = readRoomTypeList(data);
	if (types === undefined) {
		throw responseError(ctx.getNode(), 'alfaview sent an unexpected room type response.');
	}
	return types;
}

/**
 * Returns the room permissions of `userId` (`GET /v2/rooms/{roomId}/permissions`), or `undefined`
 * when the user has no entry. The IDs are compared without case.
 */
export async function getUserPermissions(
	ctx: AlfaviewContext,
	roomId: string,
	userId: string,
): Promise<ApiPermissions | undefined> {
	const { data } = await apiRequest<ApiRoomPermissions>(ctx, {
		method: 'GET',
		path: `${roomPath(roomId)}/permissions`,
	});
	const wanted = userId.toLowerCase();
	const entry = (data?.userPermissions ?? []).find(
		(candidate) => candidate?.participantId?.toLowerCase() === wanted,
	);
	return entry?.permissions;
}
