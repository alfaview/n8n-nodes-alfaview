// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Meetings belong to the API key's user: `GET /v2/meetings` lists only that user's meetings, and
// only that user can read, change or cancel them.
import type { Lookups } from '../lookups';
import { platform } from '../platform';
import {
	createMeetingChecks,
	createRecurrenceChecks,
	mapMeeting,
	meetingPath,
	type ApiMeeting,
	type MeetingOutput,
	type MeetingWindow,
	type RecurrenceLabels,
} from '../shared/meetings';
import { responseError } from '../transport/errors';
import { apiRequest, type AlfaviewContext } from '../transport/request';
import { readString } from '../values/inputs';

export {
	byRelevance,
	byStart,
	CLOSED_STATES,
	firstEntryOfEachMeeting,
	listingWindow,
	mapMeetingSummary,
	meetingLabel,
	meetingPath,
	titleMatches,
} from '../shared/meetings';
export type {
	ApiMeeting,
	MeetingGroupLinkOutput,
	MeetingOutput,
	MeetingSummaryOutput,
	MeetingWindow,
} from '../shared/meetings';

// Input readers and checks

/**
 * The meeting checks with the n8n field labels: `readMeetingId`, and `checkSchedule`, which
 * refuses an End that is not after Start, a meeting longer than MAX_MEETING_DURATION_MS, an End in
 * the past and a Start more than MAX_START_AHEAD_MS from now. The limits are in
 * ../shared/meetings.ts.
 */
export const { readMeetingId, checkSchedule } = createMeetingChecks(platform, {
	meeting: 'Meeting',
	start: 'Start',
	end: 'End',
});

/**
 * The names of the recurrence fields in the messages of the recurrence checks. The field Ends
 * After (Occurrences) is "Ends After" in a message.
 */
const RECURRENCE_LABELS = {
	repeat: 'Repeat',
	every: 'Every',
	endsAfter: 'Ends After',
	until: 'Until',
	rule: 'Recurrence Rule',
	start: 'Start',
} as const satisfies RecurrenceLabels;

const recurrenceChecks = createRecurrenceChecks(platform, RECURRENCE_LABELS);

/**
 * Returns the rule to send as `recurrenceRule`, or `undefined` when no recurrence field is set.
 * `fields` is the collection of Meeting > Create or Update. A Recurrence Rule wins: it is sent as
 * written once it passes the checks, and the other fields are not read. Otherwise the rule is
 * built from Repeat, Every, Ends After and Until. Until without an offset is read in `timeZone`,
 * the time zone of the step, and a date only is the end of that day. A value that alfaview would
 * refuse gives an InvalidInputError. `start` is the Start of the step, when it has one: an UNTIL
 * before it is refused too.
 */
export function readRecurrence(
	fields: Record<string, unknown>,
	timeZone: string,
	now: number,
	start?: string,
): string | undefined {
	const rule = readString(fields.recurrenceRule, RECURRENCE_LABELS.rule);
	return recurrenceChecks.readRecurrenceRule(
		{
			repeat: fields.repeat,
			every: fields.every,
			endsAfter: fields.endsAfter,
			until: rule === undefined ? recurrenceChecks.readUntil(fields.until, timeZone) : undefined,
			rule,
			start,
		},
		now,
	);
}

// Requests

/**
 * Returns the meetings of the API key's user whose scheduled time overlaps the window
 * (`GET /v2/meetings`). alfaview lists each instance of a recurring meeting as an entry of its
 * own, with the same ID. It lists no past instance, and no instance more than 90 days after the
 * later of `from` and now, or more than 5 years after now. The spec does not say whether the 90
 * days also apply to a meeting that does not recur. Every entry with an ID is kept, also a
 * repeated ID.
 */
export async function listMeetings(
	ctx: AlfaviewContext,
	window: Partial<MeetingWindow> = {},
): Promise<ApiMeeting[]> {
	const { data } = await apiRequest<unknown>(ctx, {
		method: 'GET',
		path: '/v2/meetings',
		qs: { from: window.from, to: window.to },
	});
	if (data !== undefined && data !== null && !Array.isArray(data)) {
		throw responseError(ctx.getNode(), 'alfaview sent an unexpected response for /v2/meetings.');
	}
	return ((data ?? []) as ApiMeeting[]).filter((meeting) => typeof meeting?.id === 'string');
}

/** Returns the meeting (`GET /v2/meetings/{id}`). */
export async function getMeeting(ctx: AlfaviewContext, meetingId: string): Promise<ApiMeeting> {
	const { data } = await apiRequest<ApiMeeting>(ctx, {
		method: 'GET',
		path: meetingPath(meetingId),
	});
	if (typeof data !== 'object' || data === null || typeof data.id !== 'string') {
		throw responseError(ctx.getNode(), 'alfaview did not return the meeting.');
	}
	return data;
}

/**
 * Returns the full Meeting output: the meeting (`GET /v2/meetings/{id}`) with the permission group
 * names of its group links. The names are read only when the meeting has group links. An error of
 * that read fails the call, because the join URL fields are picked by group name. The local times
 * use `timeZone`, the time zone of the step.
 */
export async function getMeetingOutput(
	ctx: AlfaviewContext,
	lookups: Lookups,
	meetingId: string,
	timeZone: string,
): Promise<MeetingOutput> {
	const meeting = await getMeeting(ctx, meetingId);
	const hasGroupLinks =
		typeof meeting.groupLinks === 'object' &&
		meeting.groupLinks !== null &&
		Object.keys(meeting.groupLinks).length > 0;
	const groupNames = hasGroupLinks
		? new Map((await lookups.permissionGroups(ctx)).map((group) => [group.id, group.name] as const))
		: new Map<string, string>();
	return mapMeeting(meeting, groupNames, timeZone);
}
