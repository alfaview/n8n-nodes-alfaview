// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Link test data: the link and room fixtures with overrides, and the pages of a link list and the
// name lookups of link outputs as expected requests.
import groupLinkFixture from '../fixtures/groupLinks/group-link.json';
import guestLinkFixture from '../fixtures/guestLinks/guest-link.json';
import permissionGroupsFixture from '../fixtures/rooms/permission-groups.json';
import roomFixture from '../fixtures/rooms/room.json';
import type { ApiGroupLink } from '../../nodes/Alfaview/domain/groupLinks';
import type { ApiGuestLink } from '../../nodes/Alfaview/domain/guestLinks';
import type { ApiRoom } from '../../nodes/Alfaview/domain/rooms';
import { GUEST_USER_ID } from './attendance';
import { fixture } from './fixtures';
import type { ExpectedRequest } from './requests';

export const ROOM_ID = '0b7c5d2e-91a4-5f3b-8e27-0f4a6c9d1e22';
export const OTHER_ROOM_ID = '1c8d6e3f-a2b5-5c4d-9f38-1a5b7d0e2f33';
export const GUEST_LINK_ID = '3f2a9c1e-7b4d-5e21-a3c4-14b7e9d0f6a2';
export const GROUP_LINK_ID = '8d4e2f1a-6c3b-5a9e-b2d7-c75e1f0a3b94';
export const GUEST_GROUP_ID = 'd2b3c4d5-e6f7-5081-9a2b-c3d4e5f6a7b8';
export const SPECTATOR_GROUP_ID = 'f4a5b6c7-d8e9-5f0a-9b1c-2d3e4f5a6b7c';

export const ROOM_NAME = 'Advisory Room Anna Example';

/** Returns the guest link fixture with `overrides`. */
export function guestLink(overrides: Partial<ApiGuestLink> = {}): ApiGuestLink {
	return { ...fixture(guestLinkFixture), ...overrides };
}

/**
 * Returns the answer of a guest link create (`201`) with the link of the fixture. alfaview answers
 * with the created GuestLink objects, each with its join URL and the userId of its guest.
 */
export function createdGuestLinks(): (ApiGuestLink & { userId: string })[] {
	return [{ ...guestLink(), userId: GUEST_USER_ID }];
}

/** Returns the group link fixture with `overrides`. */
export function groupLink(overrides: Partial<ApiGroupLink> = {}): ApiGroupLink {
	return { ...fixture(groupLinkFixture), ...overrides };
}

/**
 * Returns the room fixture with the ID `roomId` and `overrides`. A room other than ROOM_ID is
 * named "Room <id>".
 */
export function room(roomId: string = ROOM_ID, overrides: Partial<ApiRoom> = {}): ApiRoom {
	return {
		...(fixture(roomFixture) as ApiRoom),
		id: roomId,
		displayName: roomId === ROOM_ID ? ROOM_NAME : `Room ${roomId}`,
		...overrides,
	};
}

/**
 * Returns the requests of a link list: `{ data, nextPageToken }` with the tokens `page-2`,
 * `page-3` and so on. Every request asks for `pageSize` links (500 by default).
 */
export function linkPages(path: string, pages: object[][], pageSize = 500): ExpectedRequest[] {
	return pages.map(
		(data, index): ExpectedRequest => ({
			method: 'GET',
			path,
			qs:
				index === 0
					? { limit: String(pageSize) }
					: { limit: String(pageSize), pageToken: `page-${index + 1}` },
			respond: {
				status: 200,
				body: index < pages.length - 1 ? { data, nextPageToken: `page-${index + 2}` } : { data },
			},
		}),
	);
}

/** Returns the request of the permission groups. */
export function permissionGroupsRequest(): ExpectedRequest {
	return {
		method: 'GET',
		path: '/v2/permission-groups',
		respond: { status: 200, body: fixture(permissionGroupsFixture) },
	};
}

/** Returns the request of a room that answers with the room fixture. */
export function roomRequest(roomId: string = ROOM_ID): ExpectedRequest {
	return {
		method: 'GET',
		path: `/v2/rooms/${roomId}`,
		respond: { status: 200, body: room(roomId) },
	};
}

/** Returns the name lookups of link outputs: the permission groups, and each room once. */
export function nameRequests(roomIds: string[] = [ROOM_ID]): ExpectedRequest[] {
	return [permissionGroupsRequest(), ...roomIds.map((roomId) => roomRequest(roomId))];
}
