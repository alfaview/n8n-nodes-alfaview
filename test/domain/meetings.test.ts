// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The meeting requests and the Meeting output. The expected outputs are written out in full.
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import meetingFixture from '../fixtures/meetings/meeting.json';
import meetingListedFixture from '../fixtures/meetings/meeting-listed.json';
import meetingSparseFixture from '../fixtures/meetings/meeting-sparse.json';
import {
	getMeeting,
	getMeetingOutput,
	listingWindow,
	listMeetings,
	type ApiMeeting,
	type MeetingOutput,
	type MeetingSummaryOutput,
} from '../../nodes/Alfaview/domain/meetings';
import { createLookups } from '../../nodes/Alfaview/lookups';
import { executeContext } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import { permissionGroupsRequest } from '../helpers/links';
import type { ExpectedRequest } from '../helpers/requests';

const MEETING_ID = '7e9a1c3d-5b2f-5a4e-8c6d-22f0a1b2c3d4';
const NOW = Date.parse('2026-09-25T12:00:00.000Z');
const BERLIN = 'Europe/Berlin';
const JOIN_PREFIX = `https://app.alfaview.com/#/join/0123456789ABCDEFGHIJKLMNOP/${MEETING_ID}/`;

const meeting = () => fixture(meetingFixture) as ApiMeeting;
const listedMeeting = () => fixture(meetingListedFixture) as ApiMeeting;
const sparseMeeting = () => fixture(meetingSparseFixture) as ApiMeeting;

const MEETING_SUMMARY: MeetingSummaryOutput = {
	id: MEETING_ID,
	title: 'Quarterly Review',
	start: '2026-10-12T08:00:00.000Z',
	startLocal: '2026-10-12 10:00 Europe/Berlin',
	end: '2026-10-12T09:00:00.000Z',
	endLocal: '2026-10-12 11:00 Europe/Berlin',
	timezone: 'Europe/Berlin',
	state: 'scheduled',
	agenda: 'Portfolio review and next steps.',
	earlyAccessMinutes: 10,
	canJoin: false,
	canJoinAfter: '2026-10-12T07:50:00.000Z',
	canceledAt: null,
	roomAvailable: false,
	createdAt: '2026-09-25T10:00:00.000Z',
	createdBy: '6c1d9e4f-2a7b-5c3d-9e8f-0a1b2c3d4e5f',
	guestLinkIds: [],
	recurrenceRule: null,
	externallyManaged: null,
};

const MEETING_OUTPUT: MeetingOutput = {
	...MEETING_SUMMARY,
	nextInstance: null,
	moderatorJoinUrl: `${JOIN_PREFIX}Mx8kP2qR7tV9wY3zA5bC1dE4fG6hJ0kL`,
	participantJoinUrl: `${JOIN_PREFIX}Qw3eR5tY7uI9oP1aS2dF4gH6jK8lZ0xC`,
	guestJoinUrl: `${JOIN_PREFIX}Vb6nM8qW1eR3tY5uI7oP9aS0dF2gH4jK`,
	spectatorJoinUrl: `${JOIN_PREFIX}Zx1cV3bN5mQ7wE9rT0yU2iO4pA6sD8fG`,
	groupLinks: [
		{
			permissionGroupId: 'd2b3c4d5-e6f7-5081-9a2b-c3d4e5f6a7b8',
			permissionGroupName: 'Guest',
			joinUrl: `${JOIN_PREFIX}Vb6nM8qW1eR3tY5uI7oP9aS0dF2gH4jK`,
		},
		{
			permissionGroupId: 'c1a2b3c4-d5e6-5f70-8192-a3b4c5d6e7f8',
			permissionGroupName: 'Moderator',
			joinUrl: `${JOIN_PREFIX}Mx8kP2qR7tV9wY3zA5bC1dE4fG6hJ0kL`,
		},
		{
			permissionGroupId: 'e3f4a5b6-c7d8-5e9f-8a0b-1c2d3e4f5a6b',
			permissionGroupName: 'Participant',
			joinUrl: `${JOIN_PREFIX}Qw3eR5tY7uI9oP1aS2dF4gH6jK8lZ0xC`,
		},
		{
			permissionGroupId: 'f4a5b6c7-d8e9-5f0a-9b1c-2d3e4f5a6b7c',
			permissionGroupName: 'Spectator',
			joinUrl: `${JOIN_PREFIX}Zx1cV3bN5mQ7wE9rT0yU2iO4pA6sD8fG`,
		},
	],
};

describe('listMeetings', () => {
	const answer = (body: unknown, qs?: Record<string, string>): ExpectedRequest => ({
		method: 'GET',
		path: '/v2/meetings',
		...(qs ? { qs } : {}),
		respond: { status: 200, body },
	});

	it('sends both bounds of the window', async () => {
		const ctx = executeContext({
			requests: [
				answer([listedMeeting()], {
					from: '2026-09-24T12:00:00.000Z',
					to: '2027-09-26T12:00:00.000Z',
				}),
			],
		});
		expect((await listMeetings(ctx, listingWindow(NOW))).map((entry) => entry.id)).toEqual([
			MEETING_ID,
		]);
	});

	it('sends no bounds without a window', async () => {
		const ctx = executeContext({ requests: [answer([listedMeeting(), sparseMeeting()])] });
		expect(await listMeetings(ctx)).toHaveLength(2);
	});

	it('treats null as no meetings and skips entries without an ID', async () => {
		const ctx = executeContext({
			requests: [answer('null'), answer([{ title: 'No ID' }, null, listedMeeting()])],
		});
		expect(await listMeetings(ctx)).toEqual([]);
		expect((await listMeetings(ctx)).map((entry) => entry.id)).toEqual([MEETING_ID]);
	});

	it('rejects a body that is not a list, and shows alfaview errors', async () => {
		const ctx = executeContext({
			requests: [
				answer({ data: [] }),
				{ method: 'GET', path: '/v2/meetings', respond: { status: 403, body: problem403 } },
			],
		});
		await expect(listMeetings(ctx)).rejects.toMatchObject({
			message: 'alfaview sent an unexpected response for /v2/meetings.',
		});
		await expect(listMeetings(ctx)).rejects.toMatchObject({ httpCode: '403' });
	});
});

describe('getMeeting and getMeetingOutput', () => {
	const meetingAnswer = (respond: ExpectedRequest['respond']): ExpectedRequest => ({
		method: 'GET',
		path: `/v2/meetings/${MEETING_ID}`,
		respond,
	});

	it('reads the meeting and the permission group names for its group links', async () => {
		const ctx = executeContext({
			requests: [meetingAnswer({ status: 200, body: meeting() }), permissionGroupsRequest()],
		});
		expect(await getMeetingOutput(ctx, createLookups(), MEETING_ID, BERLIN)).toEqual(
			MEETING_OUTPUT,
		);
	});

	it('gives the local times in the time zone it gets', async () => {
		const ctx = executeContext({
			requests: [meetingAnswer({ status: 200, body: { ...meeting(), groupLinks: {} } })],
		});
		expect(await getMeetingOutput(ctx, createLookups(), MEETING_ID, 'UTC')).toMatchObject({
			startLocal: '2026-10-12 08:00 UTC',
			endLocal: '2026-10-12 09:00 UTC',
		});
	});

	it('does not read the permission groups when the meeting has no group links', async () => {
		const ctx = executeContext({
			requests: [meetingAnswer({ status: 200, body: { ...meeting(), groupLinks: {} } })],
		});
		const output = await getMeetingOutput(ctx, createLookups(), MEETING_ID, BERLIN);
		expect(output.groupLinks).toEqual([]);
		expect(output.guestJoinUrl).toBeNull();
	});

	it('fails when the permission groups cannot be read, because the join URL fields need them', async () => {
		const ctx = executeContext({
			requests: [
				meetingAnswer({ status: 200, body: meeting() }),
				{
					method: 'GET',
					path: '/v2/permission-groups',
					respond: { status: 403, body: problem403 },
				},
			],
		});
		await expect(getMeetingOutput(ctx, createLookups(), MEETING_ID, BERLIN)).rejects.toMatchObject({
			httpCode: '403',
		});
	});

	it('names the meeting when alfaview cannot find it', async () => {
		const ctx = executeContext({ requests: [meetingAnswer({ status: 404, body: problem404 })] });
		await expect(getMeetingOutput(ctx, createLookups(), MEETING_ID, BERLIN)).rejects.toMatchObject({
			httpCode: '404',
			message:
				"alfaview could not find the meeting. It was deleted, or the API key's user cannot see it.",
		});
	});

	it('rejects a response without a meeting ID', async () => {
		const ctx = executeContext({
			requests: [meetingAnswer({ status: 200, body: { title: 'No ID' } })],
		});
		await expect(getMeeting(ctx, MEETING_ID)).rejects.toMatchObject({
			message: 'alfaview did not return the meeting.',
		});
	});
});
