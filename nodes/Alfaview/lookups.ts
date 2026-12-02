// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The reads of room names and permission groups that the items of one execution share. n8n gives
// nodes no cache with an expiry, so the names live for one execution or one poll.
import { listPermissionGroups, type PermissionGroup } from './domain/permissionGroups';
import { roomPath, type ApiRoom } from './domain/rooms';
import { personalDataMode } from './personalData';
import { textOrNull } from './shared/outputValues';
import { groupNamesById } from './shared/permissionGroups';
import { roomNameWithoutPersonalData } from './shared/personalData';
import { apiRequest, type AlfaviewContext } from './transport/request';

/**
 * Reads that several items of one execution (or one poll) share. Create a new one per execution,
 * so nothing crosses credentials or companies.
 */
export type Lookups = {
	/**
	 * Returns the display name of a room, from `GET /v2/rooms/{id}`. With Personal data set to Leave
	 * out, a meeting room gives `null`, because alfaview names it after the meeting title. The same
	 * request gives the type of the room, so the option adds no request. Every error of the request
	 * gives `null` and is not cached: the name is an extra, and an operation whose real work is done
	 * must not fail on it. Only a found name is cached, with the type of its room. A value of
	 * Personal data that the credential does not offer throws, as it does before every operation
	 * and poll.
	 */
	roomName(ctx: AlfaviewContext, roomId: string | null | undefined): Promise<string | null>;
	/**
	 * Returns the permission groups from `GET /v2/permission-groups`. Errors propagate, and a
	 * successful list is cached.
	 */
	permissionGroups(ctx: AlfaviewContext): Promise<PermissionGroup[]>;
	/**
	 * Returns the permission group names by lowercase ID, from `permissionGroups`. Any error gives
	 * an empty map, which is not cached: the names are an extra of link outputs.
	 */
	permissionGroupNames(ctx: AlfaviewContext): Promise<Map<string, string>>;
};

/** The name of a room and its type, as the room name lookup keeps them. */
type NamedRoom = { name: string; type: unknown };

export function createLookups(): Lookups {
	const rooms = new Map<string, NamedRoom>();
	let groups: PermissionGroup[] | undefined;

	const permissionGroups = async (ctx: AlfaviewContext): Promise<PermissionGroup[]> => {
		if (groups === undefined) groups = await listPermissionGroups(ctx);
		return groups;
	};

	/**
	 * Returns the name and type of a room: one request, then the cache. Gives `null` for an error or
	 * a room without a name.
	 */
	const readRoom = async (ctx: AlfaviewContext, roomId: string): Promise<NamedRoom | null> => {
		const key = roomId.toLowerCase();
		const cached = rooms.get(key);
		if (cached !== undefined) return cached;

		let data: ApiRoom | undefined;
		try {
			({ data } = await apiRequest<ApiRoom>(ctx, { method: 'GET', path: roomPath(roomId) }));
		} catch {
			return null;
		}
		const name = textOrNull(data?.displayName);
		if (name === null) return null;
		// A name comes only with an answer, so `data` is set here.
		const room = { name, type: (data as ApiRoom).type };
		rooms.set(key, room);
		return room;
	};

	return {
		async roomName(ctx, roomId) {
			const mode = await personalDataMode(ctx);
			if (typeof roomId !== 'string' || roomId.trim() === '') return null;
			const room = await readRoom(ctx, roomId);
			if (room === null) return null;
			return mode === 'omit' ? roomNameWithoutPersonalData(room.name, room.type) : room.name;
		},

		permissionGroups,

		async permissionGroupNames(ctx) {
			try {
				return groupNamesById(await permissionGroups(ctx));
			} catch {
				return new Map();
			}
		},
	};
}
