// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import meetingFixture from '../fixtures/meetings/meeting-listed.json';
import { mapMeetingSummary, type ApiMeeting } from '../../nodes/Alfaview/domain/meetings';
import { newMeeting } from '../../nodes/AlfaviewTrigger/events/newMeeting';
import { staticDataRoot } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import type { ExpectedRequest } from '../helpers/requests';
import { idsOf, runPoll, storedData, storedSeen } from '../helpers/trigger';

const NOW = Date.parse('2026-09-25T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const PARAMETERS = { event: 'newMeeting' };

function meeting(id: string, ageDays: number, overrides: Partial<ApiMeeting> = {}): ApiMeeting {
	return {
		...(fixture(meetingFixture) as ApiMeeting),
		id,
		createdAt: new Date(NOW - ageDays * DAY).toISOString(),
		...overrides,
	};
}

/**
 * Returns one instance of a recurring meeting in the list: no guest links, group links or Can
 * Join After.
 */
function listedInstance(id: string, ageDays: number, start: string): ApiMeeting {
	return meeting(id, ageDays, {
		start,
		end: new Date(Date.parse(start) + HOUR).toISOString(),
		recurrenceRule: 'FREQ=WEEKLY;BYDAY=MO',
		externallyManaged: false,
		guestLinks: undefined,
		groupLinks: undefined,
		canJoinAfter: undefined,
	});
}

/** Returns the meeting list request for the window at `now`: one day back, 366 days ahead. */
function meetingsRequest(meetings: ApiMeeting[], now = NOW): ExpectedRequest {
	return {
		method: 'GET',
		path: '/v2/meetings',
		qs: {
			from: new Date(now - DAY).toISOString(),
			to: new Date(now + 366 * DAY).toISOString(),
		},
		respond: { status: 200, body: meetings },
	};
}

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('New Meeting', () => {
	it('lists the meetings around now and emits those created in the last 7 days as Meeting summary', async () => {
		const root = staticDataRoot();
		await runPoll({
			parameters: PARAMETERS,
			requests: [meetingsRequest([meeting('seen', 2)])],
			staticData: root,
		});
		expect(storedSeen(root)).toEqual({ seen: NOW - 2 * DAY + 7 * DAY + HOUR });
		expect(storedData(root)?.configKey).toBe('["newMeeting","credential-1","company-1"]');

		const canceled = meeting('canceled', 0.5, { state: 'canceled' });
		const items = await runPoll({
			parameters: PARAMETERS,
			requests: [
				meetingsRequest([meeting('seen', 2), canceled, meeting('new', 1), meeting('old', 8)]),
			],
			staticData: root,
		});
		expect(idsOf(items)).toEqual(['new', 'canceled']);
		expect(items?.[1]).toEqual(mapMeetingSummary(canceled, 'Europe/Berlin'));
		expect(items?.[1]).toMatchObject({ state: 'canceled' });
		expect(items?.[1]).not.toHaveProperty('joinUrl');
	});

	it('emits a recurring meeting once, with its ongoing or next instance', async () => {
		const root = staticDataRoot();
		await runPoll({ parameters: PARAMETERS, requests: [meetingsRequest([])], staticData: root });

		const next = listedInstance('m-series', 1, '2026-10-05T08:00:00Z');
		const items = await runPoll({
			parameters: PARAMETERS,
			requests: [
				meetingsRequest([
					next,
					listedInstance('m-series', 1, '2026-10-12T08:00:00Z'),
					meeting('m-single', 0.5),
					listedInstance('m-series', 1, '2026-10-19T08:00:00Z'),
				]),
			],
			staticData: root,
		});
		expect(idsOf(items)).toEqual(['m-series', 'm-single']);
		expect(items?.[0]).toEqual(mapMeetingSummary(next, 'Europe/Berlin'));
		expect(items?.[0]).toMatchObject({
			start: '2026-10-05T08:00:00.000Z',
			recurrenceRule: 'FREQ=WEEKLY;BYDAY=MO',
			externallyManaged: false,
			guestLinkIds: [],
		});
		expect(items?.[0]).not.toHaveProperty('nextInstance');
	});

	it('counts a recurring meeting once in a manual run', async () => {
		const items = await runPoll({
			parameters: PARAMETERS,
			mode: 'manual',
			requests: [
				meetingsRequest([
					listedInstance('m-series', 1, '2026-10-05T08:00:00Z'),
					listedInstance('m-series', 1, '2026-10-12T08:00:00Z'),
					listedInstance('m-series', 1, '2026-10-19T08:00:00Z'),
					meeting('a', 40),
					meeting('b', 30),
				]),
			],
		});
		expect(idsOf(items)).toEqual(['m-series', 'b', 'a']);
	});

	it('says in its notice how a recurring meeting triggers', () => {
		expect(newMeeting.fields[0].displayName).toBe(
			'Only meetings of the alfaview user who owns the API key trigger this, for example meetings from Meeting > Create. Meetings that other users schedule do not. Each meeting triggers once. A recurring meeting triggers once, for the whole series. A series whose first occurrence starts more than 97 days after its creation does not trigger. A meeting that is canceled before this trigger sees it still triggers, with the State canceled.',
		);
	});

	it('moves the listing window with the clock', async () => {
		const root = staticDataRoot();
		await runPoll({ parameters: PARAMETERS, requests: [meetingsRequest([])], staticData: root });
		const later = NOW + 3 * HOUR;
		jest.setSystemTime(later);
		const items = await runPoll({
			parameters: PARAMETERS,
			requests: [meetingsRequest([meeting('new', 0)], later)],
			staticData: root,
		});
		expect(idsOf(items)).toEqual(['new']);
	});

	it('returns the newest 3 meetings whatever their age in a manual run', async () => {
		const items = await runPoll({
			parameters: PARAMETERS,
			mode: 'manual',
			requests: [
				meetingsRequest([meeting('a', 40), meeting('b', 30), meeting('c', 20), meeting('d', 50)]),
			],
		});
		expect(idsOf(items)).toEqual(['c', 'b', 'a']);
	});

	it.each([
		['America/New_York', '2026-10-12 04:00 America/New_York'],
		['DEFAULT', '2026-10-12 10:00 Europe/Berlin'],
	])('shows Start in the time zone of the workflow %s', async (timezone, startLocal) => {
		const items = await runPoll({
			parameters: PARAMETERS,
			mode: 'manual',
			requests: [meetingsRequest([meeting('a', 1)])],
			timezone,
		});
		expect(items?.[0]).toMatchObject({ start: '2026-10-12T08:00:00.000Z', startLocal });
	});
});
