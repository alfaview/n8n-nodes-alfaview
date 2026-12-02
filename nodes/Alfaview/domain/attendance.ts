// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Attendance for the n8n node: the field readers with the n8n labels, the attendance request and
// the guest links by guest. The attendance rules and the API shapes are in ../shared/attendance.ts.
import { platform } from '../platform';
import {
	ATTENDANCE_DENIED_MESSAGE,
	createAttendanceReaders,
	guestLinksByUserId,
	type ApiAttendanceSession,
	type ApiUserAttendances,
	type TimeWindow,
} from '../shared/attendance';
import type { ApiGuestLink } from '../shared/guestLinks';
import { responseError } from '../transport/errors';
import { fetchAllPages } from '../transport/pagination';
import { apiRequest, type AlfaviewContext } from '../transport/request';
import { guestLinksHint, guestLinksPath, LINK_PAGE_SIZE } from './guestLinks';
import { roomPath } from './rooms';

export {
	ATTENDANCE_DENIED_MESSAGE,
	ATTENDEE_WINDOW_MS,
	attendeeItems,
	buildReport,
	DAY_MS,
	dropExpiredUsers,
	eventWindow,
	groupSessions,
	HOUR_MS,
	LOOKBACK_MS,
	mapGuestLinkAttendance,
	MAX_EVENTS_PER_POLL,
	readyEvents,
	RETENTION_LIMIT_MS,
	SAMPLE_EVENT_COUNT,
	sessionsOfUser,
	summarize,
} from '../shared/attendance';
export type {
	ApiAttendanceSession,
	ApiUserAttendances,
	AttendanceReportOutput,
	AttendeeGroup,
	AttendeeOutput,
	AttendeeScope,
	GuestLinkAttendanceOutput,
	ReportEvent,
	TimeWindow,
} from '../shared/attendance';

// Readers

/** The label of the Minimum Minutes field in the action node and in the trigger. */
export const MINIMUM_MINUTES_LABEL = 'Minimum Minutes to Count as Attended';

/** The attendance readers with the n8n field labels. */
export const { checkWindow, readMinimumMinutes, readAttendeeScope } = createAttendanceReaders(
	platform,
	{
		from: 'From',
		to: 'To',
		minimumMinutes: MINIMUM_MINUTES_LABEL,
		attendees: 'Attendees',
		guestLinkChoice: 'People with a Guest Link',
		everyoneChoice: 'Everyone',
	},
);

// Requests

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Returns the attendance of a room in `window` (`GET /v2/rooms/{roomId}/attendances`). alfaview
 * answers 403 both for a room that does not exist and for a missing permission, so both give
 * ATTENDANCE_DENIED_MESSAGE. Entries without a userId and sessions that are not objects are left
 * out. A `null` body or session list counts as empty.
 */
export async function listAttendances(
	ctx: AlfaviewContext,
	roomId: string,
	window: TimeWindow,
): Promise<ApiUserAttendances[]> {
	const { status, data } = await apiRequest<unknown>(ctx, {
		method: 'GET',
		path: `${roomPath(roomId)}/attendances`,
		qs: { from: new Date(window.from).toISOString(), to: new Date(window.to).toISOString() },
		allowStatuses: [403],
	});
	if (status === 403) throw responseError(ctx.getNode(), ATTENDANCE_DENIED_MESSAGE, 403);
	if (data === undefined || data === null) return [];
	if (!Array.isArray(data)) {
		throw responseError(ctx.getNode(), 'alfaview sent an unexpected attendance response.');
	}
	return data.filter(isObject).flatMap((entry): ApiUserAttendances[] =>
		typeof entry.userId === 'string' && entry.userId !== ''
			? [
					{
						userId: entry.userId,
						attendances: Array.isArray(entry.attendances)
							? (entry.attendances.filter(isObject) as ApiAttendanceSession[])
							: [],
					},
				]
			: [],
	);
}

/**
 * Returns the guest links of a room by the userId of their guest, from every page of the room's
 * guest link list. The key is the userId that alfaview returns with each link, and a link without
 * one is left out. The attendance has no guest flag, so New Attendee in Room always reads the list.
 * The participant outputs read it only when a guest is connected.
 */
export async function readGuestLinksByUserId(
	ctx: AlfaviewContext,
	roomId: string,
): Promise<Map<string, ApiGuestLink>> {
	const { items } = await fetchAllPages<ApiGuestLink>(ctx, guestLinksPath(roomId), {
		pageSize: LINK_PAGE_SIZE,
		tooManyResultsHint: guestLinksHint(roomId),
	});
	return guestLinksByUserId(items);
}
