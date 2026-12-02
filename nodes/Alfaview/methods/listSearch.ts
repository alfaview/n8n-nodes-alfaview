// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The lists of the resource locators. Without a search text, rooms and links come page by page
// with the alfaview page token. A search text reads every page and keeps the labels that contain
// it.
import type { ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';
import {
	groupLinkLabel,
	groupLinksHint,
	groupLinksPath,
	type ApiGroupLink,
} from '../domain/groupLinks';
import {
	guestLinkLabel,
	guestLinksHint,
	guestLinksPath,
	LINK_PAGE_SIZE,
	type ApiGuestLink,
} from '../domain/guestLinks';
import {
	byStart,
	CLOSED_STATES,
	firstEntryOfEachMeeting,
	listingWindow,
	listMeetings,
	mapMeetingSummary,
	meetingLabel,
} from '../domain/meetings';
import { byLabel, listRooms, roomLabel, type ApiRoom, type RoomType } from '../domain/rooms';
import { byUserName, listUsers, userLabel } from '../domain/users';
import { personalDataMode } from '../personalData';
import {
	guestLinkLabelWithoutPersonalData,
	meetingLabelWithoutPersonalData,
	roomLabelWithoutPersonalData,
	userLabelWithoutPersonalData,
} from '../shared/personalData';
import { platformTimeZone } from '../shared/time';
import { fetchAllPages, fetchPage } from '../transport/pagination';
import { readString } from '../values/inputs';

/** Returns the search text in lowercase, or `undefined` when there is none. */
function searchText(filter: string | undefined): string | undefined {
	const text = filter?.trim().toLowerCase();
	return text === undefined || text === '' ? undefined : text;
}

function matches(label: string, text: string | undefined): boolean {
	return text === undefined || label.toLowerCase().includes(text);
}

/**
 * Returns the list entries sorted by label, then by ID. With a `text`, only the labels that contain
 * it stay.
 */
function listResults(entries: { id: string; label: string }[], text: string | undefined) {
	return entries
		.filter((entry) => matches(entry.label, text))
		.sort(byLabel)
		.map(({ id, label }) => ({ name: label, value: id }));
}

/** Returns the list entries of `rooms` with the labels of `label`, as listResults gives them. */
function roomResults(
	rooms: readonly ApiRoom[],
	text: string | undefined,
	label: (room: ApiRoom) => string,
) {
	return listResults(
		rooms.map((room) => ({ id: room.id, label: label(room) })),
		text,
	);
}

async function searchRoomsOfType(
	ctx: ILoadOptionsFunctions,
	roomType: RoomType,
	filter: string | undefined,
	paginationToken: string | undefined,
): Promise<INodeListSearchResult> {
	const label = (await personalDataMode(ctx)) === 'omit' ? roomLabelWithoutPersonalData : roomLabel;
	const text = searchText(filter);
	if (text !== undefined) {
		return { results: roomResults(await listRooms(ctx, roomType), text, label) };
	}
	// alfaview returns the rooms in no fixed order, so the sort works within a page only.
	const page = await fetchPage<ApiRoom>(ctx, '/v2/rooms', {
		qs: { roomTypes: roomType },
		pageSize: 50,
		pageToken: paginationToken || undefined,
	});
	return {
		results: roomResults(page.items, undefined, label),
		...(page.nextPageToken !== null ? { paginationToken: page.nextPageToken } : {}),
	};
}

/** Lists the rooms that people can join (type `room`). */
async function searchRooms(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	return searchRoomsOfType(this, 'room', filter, paginationToken);
}

/** Lists the departments, which hold rooms. */
async function searchDepartments(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	return searchRoomsOfType(this, 'department', filter, paginationToken);
}

/**
 * Lists the users of the company as "First Last (email)", sorted by last name, first name, email
 * address and ID. With Leave out, the label is the user ID, in the same order. `GET /v2/users`
 * returns every user in one response.
 */
async function searchUsers(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const label =
		(await personalDataMode(this)) === 'omit' ? userLabelWithoutPersonalData : userLabel;
	const text = searchText(filter);
	const results = (await listUsers(this))
		.sort(byUserName)
		.map((user) => ({ name: label(user), value: user.id }))
		.filter((user) => matches(user.name, text));
	return { results };
}

/**
 * Lists the meetings of the API key's user that people can still join (not canceled or ended),
 * from one day ago to 366 days ahead, sorted by start. The label is "Title (YYYY-MM-DD HH:mm)" in
 * the time zone of the workflow, or "YYYY-MM-DD HH:mm (ID)" with Leave out. A recurring meeting
 * shows once. Its closed entries are removed before that step, so a series whose current instance
 * ended early stays with its next instance. `GET /v2/meetings` returns every meeting in one
 * response.
 */
async function searchMeetings(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const label =
		(await personalDataMode(this)) === 'omit' ? meetingLabelWithoutPersonalData : meetingLabel;
	const text = searchText(filter);
	const timeZone = platformTimeZone(this.getTimezone());
	const open = (await listMeetings(this, listingWindow(Date.now())))
		.map((meeting) => mapMeetingSummary(meeting, timeZone))
		.filter((meeting) => !CLOSED_STATES.has(meeting.state ?? ''));
	const results = firstEntryOfEachMeeting(open)
		.sort(byStart)
		.map((meeting) => ({ name: label(meeting, timeZone), value: meeting.id }))
		.filter((meeting) => matches(meeting.name, text));
	return { results };
}

/** Returns the room of the Room field in front of a link field, or `undefined` when it is empty. */
function chosenRoomId(ctx: ILoadOptionsFunctions): string | undefined {
	return readString(ctx.getCurrentNodeParameter('roomId', { extractValue: true }), 'Room');
}

/**
 * Lists the links of the room in the Room field. Without a search text: one page of
 * LINK_PAGE_SIZE links with the alfaview page token, sorted by label within the page. With a
 * search text: every page of the room, the labels that contain it. Without a room: no links and
 * no request.
 */
async function searchLinksOfRoom<T extends { id: string }>(
	ctx: ILoadOptionsFunctions,
	options: {
		path: (roomId: string) => string;
		hint: (roomId: string) => string | undefined;
		label: (link: T) => string;
	},
	filter: string | undefined,
	paginationToken: string | undefined,
): Promise<INodeListSearchResult> {
	const roomId = chosenRoomId(ctx);
	if (roomId === undefined) return { results: [] };
	const path = options.path(roomId);
	const entries = (links: readonly T[]) =>
		links.map((link) => ({ id: link.id, label: options.label(link) }));

	const text = searchText(filter);
	if (text !== undefined) {
		const { items } = await fetchAllPages<T>(ctx, path, {
			pageSize: LINK_PAGE_SIZE,
			tooManyResultsHint: options.hint(roomId),
		});
		return { results: listResults(entries(items), text) };
	}
	const page = await fetchPage<T>(ctx, path, {
		pageSize: LINK_PAGE_SIZE,
		pageToken: paginationToken || undefined,
	});
	return {
		results: listResults(entries(page.items), undefined),
		...(page.nextPageToken !== null ? { paginationToken: page.nextPageToken } : {}),
	};
}

/**
 * Lists the guest links of the room in the Room field, labeled "Display Name <email> (valid from
 * YYYY-MM-DD)" with the date in the time zone of the workflow. With Leave out, the label is
 * "Valid from YYYY-MM-DD (ID)".
 */
async function searchGuestLinks(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const label =
		(await personalDataMode(this)) === 'omit' ? guestLinkLabelWithoutPersonalData : guestLinkLabel;
	const timeZone = platformTimeZone(this.getTimezone());
	return searchLinksOfRoom<ApiGuestLink>(
		this,
		{
			path: guestLinksPath,
			hint: guestLinksHint,
			label: (link) => label(link, timeZone),
		},
		filter,
		paginationToken,
	);
}

/**
 * Lists the group links of the room in the Room field, labeled by description, else by ID, with
 * Include and with Leave out: a description is company configuration, not personal data.
 */
async function searchGroupLinks(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	await personalDataMode(this);
	return searchLinksOfRoom<ApiGroupLink>(
		this,
		{ path: groupLinksPath, hint: groupLinksHint, label: groupLinkLabel },
		filter,
		paginationToken,
	);
}

/**
 * The list search methods of the node. Each reads the Personal data option of the credential
 * first, so that a value that the option does not offer stops it before any request. With Leave
 * out, the labels of users, guest links and meetings hold no personal values, and a meeting room
 * shows its room ID, because alfaview names it after the meeting title. The search text then
 * matches these labels. The sorts of users and meetings read the full values, as with Include.
 */
export const listSearch = {
	searchDepartments,
	searchGroupLinks,
	searchGuestLinks,
	searchMeetings,
	searchRooms,
	searchUsers,
};
