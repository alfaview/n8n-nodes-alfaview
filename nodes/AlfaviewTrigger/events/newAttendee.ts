// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New Attendee in Room: the attendance of the last 24 hours, one item per guest of a
// guest link and one per other person and UTC day, and the Attendee output. The node drops the
// groups that it has seen before it reads the guest links and the room name.
import type { IPollFunctions } from 'n8n-workflow';
import {
	ATTENDEE_WINDOW_MS,
	attendeeItems,
	DAY_MS,
	dropExpiredUsers,
	groupSessions,
	HOUR_MS,
	listAttendances,
	readAttendeeScope,
	readGuestLinksByUserId,
	summarize,
	type AttendeeGroup,
	type AttendeeOutput,
	type AttendeeScope,
	type TimeWindow,
} from '../../Alfaview/domain/attendance';
import { readRoomId } from '../../Alfaview/domain/rooms';
import type { Lookups } from '../../Alfaview/lookups';
import { SAMPLE_ITEM_COUNT } from '../../Alfaview/shared/polling';
import {
	keyText,
	notice,
	readRoomParameter,
	requiredRoomField,
	type Candidate,
	type EventPoll,
	type TriggerEvent,
} from './triggerEvent';

/**
 * How long a guest stays seen after the last poll that listed the guest. It is 40 days, because
 * alfaview keeps the userId of a session for 40 days after the join (spec: UserAttendances.userId).
 * alfaview keeps the session itself for 62 days after it ends (spec: ListAttendances, `from`). The
 * limit keeps the static data small, and a guest who comes back after a longer pause triggers
 * again, as the notice of the event says.
 */
export const GUEST_SEEN_MS = 40 * DAY_MS;

/**
 * How long a person stays seen for a day, from the start of that UTC day: a session that starts
 * on the day is in the attendance until 48 hours after its start, so until 72 hours after the
 * start of the day, and an hour more.
 */
export const DAY_SEEN_MS = 73 * HOUR_MS;

/** Returns the expiry of a group: from `now` for a guest, from the day's start for others. */
function groupExpiry(group: AttendeeGroup, now: number): number {
	if (group.id === group.userId) return now + GUEST_SEEN_MS;
	const day = group.id.slice(group.userId.length + 1);
	return Date.parse(`${day}T00:00:00.000Z`) + DAY_SEEN_MS;
}

function start(ctx: IPollFunctions): EventPoll<AttendeeGroup> {
	const roomId = readRoomId(readRoomParameter(ctx));
	const scope: AttendeeScope = readAttendeeScope(ctx.getNodeParameter('attendeeScope', ''));
	const windowAt = (now: number): TimeWindow => ({ from: now - ATTENDEE_WINDOW_MS, to: now });

	const readGroups = async (now: number): Promise<AttendeeGroup[]> =>
		groupSessions(dropExpiredUsers(await listAttendances(ctx, roomId, windowAt(now))));

	/** Returns the attendees of `groups`, newest join first, with the link data and the room name. */
	const attendees = async (
		groups: AttendeeGroup[],
		now: number,
		lookups: Lookups,
	): Promise<AttendeeOutput[]> => {
		if (groups.length === 0) return [];
		// The attendance has no guest flag: the guest link list is read for every new group.
		const linksByUserId = await readGuestLinksByUserId(ctx, roomId);
		const items = attendeeItems(groups, linksByUserId, {
			roomId,
			scope,
			window: windowAt(now),
			now,
		});
		if (items.length === 0) return [];
		const roomName = await lookups.roomName(ctx, roomId);
		return items.map((item) => ({ ...item, roomName }));
	};

	return {
		keyParameters: [keyText(roomId), scope],
		async sample(now, lookups) {
			return (await attendees(await readGroups(now), now, lookups)).slice(0, SAMPLE_ITEM_COUNT);
		},
		async candidates(now) {
			const candidates: Candidate<AttendeeGroup>[] = [];
			for (const group of await readGroups(now)) {
				const { firstJoinedAt } = summarize(group.sessions, windowAt(now), now, 0);
				// attendeeItems leaves out a group without a readable join time as well.
				if (firstJoinedAt === null) continue;
				candidates.push({
					id: group.id,
					expiresAt: groupExpiry(group, now),
					time: Date.parse(firstJoinedAt),
					data: group,
				});
			}
			return candidates;
		},
		async outputs(fresh, now, lookups) {
			const items = await attendees(
				fresh.map((candidate) => candidate.data),
				now,
				lookups,
			);
			return items.map((json) => ({ id: json.id, json }));
		},
	};
}

export const newAttendee: TriggerEvent = {
	shape: 'attendee',
	fields: [
		notice(
			'newAttendeeNotice',
			'A guest link triggers when this trigger first sees its guest in the room: also while the guest is still connected, and also when the guest only waited in the waiting room. Minutes count only up to that moment. A later visit with the same link does not trigger again, unless this trigger has not seen the guest for more than 40 days. With Everyone, other people trigger once per day. Attendance can take a minute to show up. For final minutes, use Attendance > Get for Guest Link. To be told while someone waits, use New Participant in Waiting Room.',
		),
		requiredRoomField(),
		{
			displayName: 'Attendees',
			name: 'attendeeScope',
			type: 'options',
			options: [
				{ name: 'People with a Guest Link', value: 'guest_links' },
				{ name: 'Everyone', value: 'everyone' },
			],
			default: 'guest_links',
			description:
				'Everyone also includes users of your company and people who joined with a group link',
		},
	],
	start,
};
