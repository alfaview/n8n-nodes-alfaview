// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New Meeting: the meetings of the API key's user in listingWindow (one day back to 366
// days ahead) that were created in the last 7 days, with the Meeting summary output. A recurring
// meeting counts once, with its ongoing or next instance.
import type { IPollFunctions } from 'n8n-workflow';
import {
	firstEntryOfEachMeeting,
	listingWindow,
	listMeetings,
	mapMeetingSummary,
	type MeetingSummaryOutput,
} from '../../Alfaview/domain/meetings';
import { newestItems, SAMPLE_ITEM_COUNT } from '../../Alfaview/shared/polling';
import { platformTimeZone } from '../../Alfaview/shared/time';
import { createdItemCandidates, notice, type EventPoll, type TriggerEvent } from './triggerEvent';

function start(ctx: IPollFunctions): EventPoll<MeetingSummaryOutput> {
	const timeZone = platformTimeZone(ctx.getTimezone());
	const listCreatedMeetings = async (now: number) =>
		firstEntryOfEachMeeting(await listMeetings(ctx, listingWindow(now))).map((meeting) => {
			const summary = mapMeetingSummary(meeting, timeZone);
			return { id: summary.id, createdAt: summary.createdAt, data: summary };
		});

	return {
		keyParameters: [],
		async sample(now) {
			return newestItems(await listCreatedMeetings(now), SAMPLE_ITEM_COUNT).map(
				(item) => item.data,
			);
		},
		async candidates(now) {
			return createdItemCandidates(await listCreatedMeetings(now), now);
		},
		async outputs(fresh) {
			return fresh.map((candidate) => ({ id: candidate.id, json: candidate.data }));
		},
	};
}

export const newMeeting: TriggerEvent = {
	shape: 'meeting',
	fields: [
		notice(
			'newMeetingNotice',
			'Only meetings of the alfaview user who owns the API key trigger this, for example meetings from Meeting > Create. Meetings that other users schedule do not. Each meeting triggers once. A recurring meeting triggers once, for the whole series. A series whose first occurrence starts more than 97 days after its creation does not trigger. A meeting that is canceled before this trigger sees it still triggers, with the State canceled.',
		),
	],
	start,
};
