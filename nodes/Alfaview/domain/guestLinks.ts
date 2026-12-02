// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// alfaview lists links only page by page and has no filter by email, origin or time, so every
// search and poll reads all pages of a room. Keep the link list of a room short: Guest Link >
// Delete Expired removes old links.
import { NodeOperationError, type INode } from 'n8n-workflow';
import type { Lookups } from '../lookups';
import { platform } from '../platform';
import {
	createGuestLinkChecks,
	createdLinkId as createdLinkIdOf,
	guestLinkPath,
	mapGuestLink,
	NO_LINK_NAMES,
	type ApiGuestLink,
	type GuestLinkOutput,
	type LinkNames,
} from '../shared/guestLinks';
import { responseError } from '../transport/errors';
import { apiRequest, type AlfaviewContext } from '../transport/request';

// The reader of a required text field, which the operations import from here.
export { readRequiredString } from '../values/inputs';

export {
	createdGuestLink,
	guestLinkLabel,
	guestLinkPath,
	guestLinksPath,
	LINK_PAGE_SIZE,
	mapGuestLink,
	MAX_ORIGIN_LENGTH,
	NO_LINK_NAMES,
	originMatches,
	roomGuestLinkPath,
	UNCERTAIN_CREATE_STATUSES,
} from '../shared/guestLinks';
export type {
	ApiGuestLink,
	GuestLinkOutput,
	LinkDeleteOutput,
	LinkNames,
} from '../shared/guestLinks';

// Constants

/** The origin of links created by this package when the Origin field is empty. */
export const DEFAULT_ORIGIN = 'n8n';

/** The hint of the Room field in front of a Guest Link or Group Link field. */
export const LINK_LIST_ROOM_HELP =
	'The room of the link. The list of the link field shows the links of this room. If you map the link ID, map the Room ID from the same node.';

// Output shapes

/**
 * The output of Guest Link > Delete Expired. `allLinksRead` is `false` when the page limit
 * stopped the reading: a second run continues.
 */
export type ExpiredLinksDeleteOutput = {
	roomId: string;
	roomName: string | null;
	deletedCount: number;
	allLinksRead: boolean;
};

// Room and permission group names in link outputs

/**
 * Reads the names that the outputs of `links` show: the permission groups and the name of each
 * distinct room. No request when `links` is empty. A failed lookup gives `null` names instead of
 * an error: the names are an extra, and a create whose link is saved must not fail on them.
 */
export async function readLinkNames(
	ctx: AlfaviewContext,
	lookups: Lookups,
	links: readonly { roomId?: unknown }[],
): Promise<LinkNames> {
	if (links.length === 0) return NO_LINK_NAMES;

	const groupNames = await lookups.permissionGroupNames(ctx);

	const roomNames = new Map<string, string | null>();
	for (const link of links) {
		if (typeof link.roomId !== 'string' || link.roomId === '') continue;
		const key = link.roomId.toLowerCase();
		if (!roomNames.has(key)) roomNames.set(key, await lookups.roomName(ctx, link.roomId));
	}
	return { roomNames, groupNames };
}

// Outputs

/**
 * Returns the Guest Link outputs of `links`, with the room and permission group names and the
 * local times in `timeZone`.
 */
export async function guestLinkOutputs(
	ctx: AlfaviewContext,
	lookups: Lookups,
	links: readonly ApiGuestLink[],
	timeZone: string,
): Promise<GuestLinkOutput[]> {
	const names = await readLinkNames(ctx, lookups, links);
	return links.map((link) => mapGuestLink(link, names, timeZone));
}

// Hints and errors that name an n8n operation

/** Returns the sentence after TooManyResults for guest link lists. */
export function guestLinksHint(roomId: string | undefined): string {
	return roomId === undefined
		? 'Delete old links with Guest Link > Delete Expired, or choose a room.'
		: 'Delete old links with Guest Link > Delete Expired.';
}

/**
 * Returns the error for a 403 or 404 from a company-wide link list. alfaview answers 404 when the
 * API key's user lacks the user permission List Rooms, and 403 when it lacks Room Admin.
 */
export function allRoomsDeniedError(
	node: INode,
	activity: 'Watching' | 'Searching',
): NodeOperationError {
	return new NodeOperationError(
		node,
		`${activity} all rooms needs the user permissions List Rooms and Room Admin. Choose a room instead.`,
	);
}

// Single guest links

async function readGuestLink(
	ctx: AlfaviewContext,
	guestLinkId: string,
	allowNotFound: boolean,
): Promise<ApiGuestLink | undefined> {
	const { status, data } = await apiRequest<unknown>(ctx, {
		method: 'GET',
		path: guestLinkPath(guestLinkId),
		allowNotFound,
	});
	if (status === 404) return undefined;
	if (typeof data !== 'object' || data === null || typeof (data as ApiGuestLink).id !== 'string') {
		throw responseError(ctx.getNode(), 'alfaview did not return the guest link.');
	}
	return data as ApiGuestLink;
}

/** Returns the guest link (`GET /v2/guest-links/{id}`). */
export async function getGuestLink(
	ctx: AlfaviewContext,
	guestLinkId: string,
): Promise<ApiGuestLink> {
	return (await readGuestLink(ctx, guestLinkId, false)) as ApiGuestLink;
}

/**
 * Returns the guest link (`GET /v2/guest-links/{id}`), or `undefined` when alfaview answers 404.
 */
export function getGuestLinkIfExists(
	ctx: AlfaviewContext,
	guestLinkId: string,
): Promise<ApiGuestLink | undefined> {
	return readGuestLink(ctx, guestLinkId, true);
}

/**
 * Returns the ID of the first entry of a create answer. A guest link create answers the created
 * GuestLink objects, and a group link create answers only the IDs (`201 [{ id }]`). Both answers
 * keep the request order. An answer without an ID throws a response error. The creates read a link
 * back by this ID: a group link always, a guest link only when its answer has no join URL.
 */
export function createdLinkId(node: INode, data: unknown, noun: string): string {
	const id = createdLinkIdOf(data);
	if (id === undefined) {
		throw responseError(node, `alfaview did not return the ID of the new ${noun}.`);
	}
	return id;
}

// Input readers and checks

/**
 * The link checks with the n8n field labels: `readOrigin` (at most MAX_ORIGIN_LENGTH characters)
 * and `checkValidity` (Valid Until not in the past and not before Valid From).
 */
export const { readOrigin, checkValidity } = createGuestLinkChecks(platform, {
	origin: 'Origin',
	validFrom: 'Valid From',
	validUntil: 'Valid Until',
});

/**
 * Returns the room of a link that is about to be deleted. Refuses a link of another room than the
 * chosen one, so that a wrong mapping cannot delete a link elsewhere.
 */
export function roomOfLinkToDelete(
	node: INode,
	link: { roomId?: string },
	chosenRoomId: string | undefined,
	noun: 'guest link' | 'group link',
): string {
	const roomId = typeof link.roomId === 'string' ? link.roomId : '';
	if (roomId === '') {
		throw responseError(node, `alfaview did not return the room of the ${noun}.`);
	}
	if (chosenRoomId !== undefined && chosenRoomId.toLowerCase() !== roomId.toLowerCase()) {
		throw new NodeOperationError(node, `This ${noun} belongs to another room.`);
	}
	return roomId;
}
