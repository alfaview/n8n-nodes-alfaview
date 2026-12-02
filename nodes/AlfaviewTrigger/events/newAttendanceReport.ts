// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New Attendance Report: one report per event, the guest links of a room that share
// Valid From and Valid Until. A poll reads the attendance of at most MAX_EVENTS_PER_POLL unseen
// events, and later polls report the rest.
import type { IPollFunctions } from 'n8n-workflow';
import {
	buildReport,
	eventWindow,
	HOUR_MS,
	listAttendances,
	LOOKBACK_MS,
	MAX_EVENTS_PER_POLL,
	MINIMUM_MINUTES_LABEL,
	readMinimumMinutes,
	readyEvents,
	SAMPLE_EVENT_COUNT,
	type ApiUserAttendances,
	type AttendanceReportOutput,
	type ReportEvent,
} from '../../Alfaview/domain/attendance';
import {
	guestLinksHint,
	guestLinksPath,
	type ApiGuestLink,
} from '../../Alfaview/domain/guestLinks';
import type { Lookups } from '../../Alfaview/lookups';
import { readString } from '../../Alfaview/values/inputs';
import {
	keyText,
	notice,
	optionalRoomField,
	originContainsField,
	readLinkList,
	readRoomParameter,
	type EventPoll,
	type TriggerEvent,
} from './triggerEvent';

/** How long an event stays seen after its Valid Until: the 48-hour lookback, and an hour more. */
export const REPORT_SEEN_MS = LOOKBACK_MS + HOUR_MS;

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function start(ctx: IPollFunctions): EventPoll<ReportEvent> {
	const roomId = readString(readRoomParameter(ctx), 'Room');
	const originContains = readString(ctx.getNodeParameter('originContains', ''), 'Origin Contains');
	const minimumMinutes = readMinimumMinutes(ctx.getNodeParameter('minimumMinutes', 0));

	const readEvents = async (now: number, loadingSample: boolean): Promise<ReportEvent[]> => {
		const links = await readLinkList<ApiGuestLink>(ctx, {
			path: guestLinksPath(roomId),
			roomId,
			hint: guestLinksHint(roomId),
		});
		return readyEvents(links, { now, originContains, loadingSample });
	};

	/**
	 * Returns the reports of `events`, one attendance request after the other, with the room names.
	 * An event whose request fails is skipped and logged, so it stays unseen and the next poll
	 * tries it again. When every event fails, the call fails with the error of the first.
	 */
	const reports = async (
		events: readonly ReportEvent[],
		now: number,
		lookups: Lookups,
	): Promise<AttendanceReportOutput[]> => {
		const built: AttendanceReportOutput[] = [];
		let firstError: unknown;
		for (const event of events) {
			let entries: ApiUserAttendances[];
			try {
				entries = await listAttendances(ctx, event.roomId, eventWindow(event));
			} catch (error) {
				firstError ??= error;
				ctx.logger.warn(
					`New Attendance Report skipped the event in room ${event.roomId} from ${event.eventStart} to ${event.eventEnd} and tries it again on the next poll: ${messageOf(error)}`,
				);
				continue;
			}
			built.push(buildReport(event, entries, now, minimumMinutes));
		}
		if (events.length > 0 && built.length === 0) throw firstError;

		// One name request per room, also when the name cannot be read.
		const roomNames = new Map<string, string | null>();
		const named: AttendanceReportOutput[] = [];
		for (const report of built) {
			let roomName = roomNames.get(report.roomId);
			if (roomName === undefined) {
				roomName = await lookups.roomName(ctx, report.roomId);
				roomNames.set(report.roomId, roomName);
			}
			named.push({ ...report, roomName });
		}
		return named;
	};

	return {
		keyParameters: [keyText(roomId), keyText(originContains)],
		async sample(now, lookups) {
			const events = await readEvents(now, true);
			return reports(events.slice(0, SAMPLE_EVENT_COUNT), now, lookups);
		},
		async candidates(now) {
			return (await readEvents(now, false)).map((event) => {
				const eventEnd = Date.parse(event.eventEnd);
				return { id: event.id, expiresAt: eventEnd + REPORT_SEEN_MS, time: eventEnd, data: event };
			});
		},
		async outputs(fresh, now, lookups) {
			// The candidates come newest Valid Until first (readyEvents), so these are the newest.
			const selected = fresh.slice(0, MAX_EVENTS_PER_POLL).map((candidate) => candidate.data);
			return (await reports(selected, now, lookups)).map((json) => ({ id: json.id, json }));
		},
	};
}

export const newAttendanceReport: TriggerEvent = {
	shape: 'attendanceReport',
	fields: [
		notice(
			'newAttendanceReportNotice',
			'Only guest links with both Valid From and Valid Until are reported. Guests with the same Valid From and Valid Until form one report. A report arrives 30 minutes after Valid Until, for events that ended in the last 48 hours. Turn this workflow on before the event ends: an event that ended earlier never triggers. People who joined with a group link are not part of the report.',
		),
		optionalRoomField(),
		originContainsField(
			'Only guest links whose origin contains this text, for example the webinar name. Case does not matter.',
		),
		{
			displayName: MINIMUM_MINUTES_LABEL,
			name: 'minimumMinutes',
			type: 'number',
			typeOptions: { minValue: 0 },
			default: 0,
			description:
				'0 counts every connection, including time in the waiting room. For webinars, 10 is a good start.',
		},
	],
	start,
};
