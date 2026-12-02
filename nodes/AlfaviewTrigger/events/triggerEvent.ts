// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The shape of an event of the alfaview Trigger, and the parts that several events share: the
// Room and Origin Contains fields, the candidates of the events that find new items by creation
// time, and the link lists of the link events.
import type { IDataObject, INodeProperties, IPollFunctions } from 'n8n-workflow';
import { HOUR_MS } from '../../Alfaview/domain/attendance';
import { allRoomsDeniedError, LINK_PAGE_SIZE } from '../../Alfaview/domain/guestLinks';
import { roomLocator } from '../../Alfaview/fields';
import type { Lookups } from '../../Alfaview/lookups';
import type { PersonalDataShape } from '../../Alfaview/personalData';
import { NEW_ITEM_WINDOW_MS, recentItems } from '../../Alfaview/shared/polling';
import { fetchAllPages } from '../../Alfaview/transport/pagination';
import type { SeenEntry } from '../seenStore';

// Event shape

/** An item that a poll could emit: its dedupe ID and expiry, its time for the order, its data. */
export type Candidate<T> = SeenEntry & {
	/** The time (ms) that orders the emitted items, oldest first. `null`: the ID alone orders. */
	time: number | null;
	data: T;
};

/** One emitted item: the dedupe ID of its candidate, and its output. */
export type EventOutput = { id: string; json: IDataObject };

/** One poll of an event, with the node parameters read and checked. */
export type EventPoll<T> = {
	/** The parameters that change which items are candidates, for the configuration key. */
	keyParameters: string[];
	/** Returns the items of a manual run: the newest few, seen or not, newest first. */
	sample(now: number, lookups: Lookups): Promise<IDataObject[]>;
	/** Returns every item that this poll could emit, without names or other enrichment. */
	candidates(now: number): Promise<Candidate<T>[]>;
	/**
	 * Returns the outputs of the unseen candidates. The poll calls it only when there are some. An
	 * event may leave out candidates, such as for a scope filter or a failed request. They stay
	 * unseen, so the next poll sees them again.
	 */
	outputs(fresh: Candidate<T>[], now: number, lookups: Lookups): Promise<EventOutput[]>;
};

/** An event of the trigger: its fields, the shape of its items, and the start of a poll. */
export type TriggerEvent = {
	/** The fields of the event, without displayOptions. */
	fields: INodeProperties[];
	/**
	 * The output shape of its items, whose personal values the poll removes with Personal data set
	 * to Leave out.
	 */
	shape: PersonalDataShape;
	/** Reads and checks the parameters, before any request. */
	start(ctx: IPollFunctions): EventPoll<unknown>;
};

// Fields

/** The hint of a required Room field: a trigger has no earlier node to map a meeting ID from. */
export const MEETING_ROOM_TRIGGER_HELP =
	"To watch a meeting, choose By ID and enter the meeting ID from Meeting > Create or Meeting > Get Many. This works only for meetings that the API key's user created.";

/** The hint of an optional Room field. */
export const ALL_ROOMS_HELP =
	'Leave empty to watch all rooms. That needs the user permissions List Rooms and Room Admin.';

/** Returns the Room field of the events that can also watch every room. */
export function optionalRoomField(): INodeProperties {
	return roomLocator({ required: false, hint: ALL_ROOMS_HELP });
}

/** Returns the Room field of the events that watch one room. */
export function requiredRoomField(): INodeProperties {
	return roomLocator({ required: true, hint: MEETING_ROOM_TRIGGER_HELP });
}

/** Returns the Origin Contains field of the link events. */
export function originContainsField(description: string): INodeProperties {
	return {
		displayName: 'Origin Contains',
		name: 'originContains',
		type: 'string',
		default: '',
		description,
	};
}

/** Returns a help text in the form of an event. */
export function notice(name: string, text: string): INodeProperties {
	return { displayName: text, name, type: 'notice', default: '' };
}

/** Returns the value of the Room field: the ID of either mode. */
export function readRoomParameter(ctx: IPollFunctions): unknown {
	return ctx.getNodeParameter('roomId', '', { extractValue: true });
}

/** Returns a text of the configuration key: lowercase, empty for no value. */
export function keyText(value: string | undefined): string {
	return value?.toLowerCase() ?? '';
}

// Items found by creation time (rooms, meetings, guest links, group links)

/**
 * How long a created item stays seen after its creation: the 7 days during which a poll can
 * return it, and an hour more.
 */
export const CREATED_ITEM_SEEN_MS = NEW_ITEM_WINDOW_MS + HOUR_MS;

/** An item with its dedupe ID and its normalized creation time. */
export type CreatedItem<T> = { id: string; createdAt: string | null; data: T };

/** Returns the candidates among `items`: those created in the 7 days before `now`. */
export function createdItemCandidates<T>(
	items: readonly CreatedItem<T>[],
	now: number,
): Candidate<T>[] {
	return recentItems(items, now).map((item) => {
		// recentItems keeps only items with a readable creation time.
		const time = Date.parse(item.createdAt as string);
		return { id: item.id, expiresAt: time + CREATED_ITEM_SEEN_MS, time, data: item.data };
	});
}

// Link lists

/**
 * Reads every guest link or group link of the room, or of the company when `roomId` is
 * undefined. For the company-wide list, alfaview answers 403 or 404 when the API key's user lacks
 * the user permission Room Admin or List Rooms, and the call throws an error that names them.
 */
export async function readLinkList<T extends { id: string }>(
	ctx: IPollFunctions,
	list: { path: string; roomId: string | undefined; hint: string | undefined },
): Promise<T[]> {
	const { status, items } = await fetchAllPages<T>(ctx, list.path, {
		pageSize: LINK_PAGE_SIZE,
		allowStatuses: list.roomId === undefined ? [403, 404] : [],
		tooManyResultsHint: list.hint,
	});
	if (status >= 400) throw allRoomsDeniedError(ctx.getNode(), 'Watching');
	return items;
}
