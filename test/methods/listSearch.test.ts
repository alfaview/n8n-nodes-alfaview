// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The lists of the resource locators: their requests, labels and order, and the search text of
// n8n's lists.
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import meetingListedFixture from '../fixtures/meetings/meeting-listed.json';
import departmentsFixture from '../fixtures/rooms/departments.json';
import roomChoicesPage1 from '../fixtures/rooms/room-choices-page-1.json';
import roomChoicesPage2 from '../fixtures/rooms/room-choices-page-2.json';
import usersFixture from '../fixtures/rooms/users.json';
import type { ApiMeeting } from '../../nodes/Alfaview/domain/meetings';
import { listSearch } from '../../nodes/Alfaview/methods/listSearch';
import { loadOptionsContext } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import { groupLink, guestLink, linkPages, ROOM_ID } from '../helpers/links';
import { errorOf, locator } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';

/** The `nextPageToken` of the first room page fixture. */
const SECOND_PAGE = 'cm9vbXMtcGFnZS0y';

const roomsRequest = (
	roomType: string,
	body: unknown,
	pageToken?: string,
	status = 200,
): ExpectedRequest => ({
	method: 'GET',
	path: '/v2/rooms',
	qs: { roomTypes: roomType, limit: '50', ...(pageToken !== undefined ? { pageToken } : {}) },
	respond: { status, body },
});

const usersRequest = (body: unknown = fixture(usersFixture)): ExpectedRequest => ({
	method: 'GET',
	path: '/v2/users',
	respond: { status: 200, body },
});

describe('searchRooms', () => {
	it('reads the first page of rooms without a search text and sorts it by name, case-insensitive', async () => {
		const ctx = loadOptionsContext({
			requests: [roomsRequest('room', fixture(roomChoicesPage1))],
		});
		expect(await listSearch.searchRooms.call(ctx)).toEqual({
			results: [
				{ name: 'advisory Room Anna Example', value: '0b7c5d2e-91a4-5f3b-8e27-0f4a6c9d1e22' },
				{ name: 'Beratung Ben Beispiel', value: '9f8e7d6c-5b4a-5c3d-9e2f-1a0b9c8d7e6f' },
				{ name: 'Webinar Room', value: '5a6b7c8d-9e0f-5a1b-8c2d-3e4f5a6b7c8d' },
			],
			paginationToken: SECOND_PAGE,
		});
	});

	it('passes the pagination token as pageToken, labels a nameless room by its ID and ends without a token', async () => {
		const ctx = loadOptionsContext({
			requests: [roomsRequest('room', fixture(roomChoicesPage2), SECOND_PAGE)],
		});
		expect(await listSearch.searchRooms.call(ctx, '  ', SECOND_PAGE)).toEqual({
			results: [
				{
					name: '3c4d5e6f-7a8b-5c9d-8e0f-1a2b3c4d5e6f',
					value: '3c4d5e6f-7a8b-5c9d-8e0f-1a2b3c4d5e6f',
				},
			],
		});
	});

	it('with a search text, reads every page and keeps the labels that contain it, in any case', async () => {
		const ctx = loadOptionsContext({
			requests: [
				roomsRequest('room', fixture(roomChoicesPage1)),
				roomsRequest('room', fixture(roomChoicesPage2), SECOND_PAGE),
			],
		});
		expect(await listSearch.searchRooms.call(ctx, ' ROOM ', 'ignored-page')).toEqual({
			results: [
				{ name: 'advisory Room Anna Example', value: '0b7c5d2e-91a4-5f3b-8e27-0f4a6c9d1e22' },
				{ name: 'Webinar Room', value: '5a6b7c8d-9e0f-5a1b-8c2d-3e4f5a6b7c8d' },
			],
		});
	});

	it('gives no result for a search text that matches nothing', async () => {
		const ctx = loadOptionsContext({
			requests: [
				roomsRequest('room', fixture(roomChoicesPage1)),
				roomsRequest('room', fixture(roomChoicesPage2), SECOND_PAGE),
			],
		});
		expect(await listSearch.searchRooms.call(ctx, 'Town hall')).toEqual({ results: [] });
	});

	it('shows alfaview errors', async () => {
		const ctx = loadOptionsContext({
			requests: [roomsRequest('room', problem403, undefined, 403)],
		});
		const error = await errorOf(listSearch.searchRooms.call(ctx));
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ httpCode: '403' });
	});
});

describe('searchDepartments', () => {
	it('lists departments, sorted by name', async () => {
		const ctx = loadOptionsContext({
			requests: [roomsRequest('department', fixture(departmentsFixture))],
		});
		expect(await listSearch.searchDepartments.call(ctx)).toEqual({
			results: [
				{ name: 'Advisory', value: '1d2e3f4a-5b6c-5d7e-8f9a-0b1c2d3e4f5a' },
				{ name: 'Sales', value: '8e1f2a3b-4c5d-5e6f-8a7b-9c0d1e2f3a4b' },
			],
		});
	});

	it('with a search text, keeps the departments whose name contains it', async () => {
		const ctx = loadOptionsContext({
			requests: [roomsRequest('department', fixture(departmentsFixture))],
		});
		expect(await listSearch.searchDepartments.call(ctx, 'sal')).toEqual({
			results: [{ name: 'Sales', value: '8e1f2a3b-4c5d-5e6f-8a7b-9c0d1e2f3a4b' }],
		});
	});
});

describe('searchUsers', () => {
	it('lists users as "First Last (email)", sorted by last name, then first name', async () => {
		const ctx = loadOptionsContext({ requests: [usersRequest()] });
		expect(await listSearch.searchUsers.call(ctx)).toEqual({
			results: [
				{ name: 'zapier-service@example.com', value: '7e8f9a0b-1c2d-5e3f-8a4b-5c6d7e8f9a0b' },
				{
					name: 'Anna Example (anna.example@example.com)',
					value: '6c1d9e4f-2a7b-5c3d-9e8f-0a1b2c3d4e5f',
				},
				{
					name: 'Ben example (ben.example@example.com)',
					value: '3b4c5d6e-7f8a-5b9c-8d0e-1f2a3b4c5d6e',
				},
				{
					name: 'Max Mustermann (max.mustermann@example.com)',
					value: '1a2b3c4d-5e6f-5a7b-8c9d-0e1f2a3b4c5d',
				},
			],
		});
	});

	it('with a search text, keeps the users whose label contains it, in any case', async () => {
		const ctx = loadOptionsContext({ requests: [usersRequest()] });
		expect(
			(await listSearch.searchUsers.call(ctx, 'EXAMPLE.COM')).results.map((user) => user.value),
		).toHaveLength(4);

		const again = loadOptionsContext({ requests: [usersRequest()] });
		expect(await listSearch.searchUsers.call(again, 'mustermann')).toEqual({
			results: [
				{
					name: 'Max Mustermann (max.mustermann@example.com)',
					value: '1a2b3c4d-5e6f-5a7b-8c9d-0e1f2a3b4c5d',
				},
			],
		});
	});

	it('treats null as no users and refuses a body that is not a list', async () => {
		const ctx = loadOptionsContext({ requests: [usersRequest('null')] });
		expect(await listSearch.searchUsers.call(ctx)).toEqual({ results: [] });

		const wrong = loadOptionsContext({ requests: [usersRequest({ data: [] })] });
		const error = await errorOf(listSearch.searchUsers.call(wrong));
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe('alfaview sent an unexpected response for /v2/users.');
	});
});

describe('searchMeetings', () => {
	const NOW = Date.parse('2026-09-25T12:00:00.000Z');
	const WINDOW = { from: '2026-09-24T12:00:00.000Z', to: '2027-09-26T12:00:00.000Z' };

	const listed = (overrides: Partial<ApiMeeting> & { id: string }): ApiMeeting => ({
		...(fixture(meetingListedFixture) as ApiMeeting),
		...overrides,
	});

	/**
	 * One instance of a recurring meeting in the list: no guest links, group links or Can Join
	 * After.
	 */
	const listedInstance = (overrides: Partial<ApiMeeting> & { id: string }): ApiMeeting =>
		listed({
			title: 'Weekly Sync',
			recurrenceRule: 'FREQ=WEEKLY;BYDAY=MO',
			externallyManaged: false,
			guestLinks: undefined,
			groupLinks: undefined,
			canJoinAfter: undefined,
			...overrides,
		});

	const meetingsRequest = (body: unknown, status = 200): ExpectedRequest => ({
		method: 'GET',
		path: '/v2/meetings',
		qs: WINDOW,
		respond: { status, body },
	});

	beforeEach(() => {
		jest.useFakeTimers({ now: NOW });
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('lists the open meetings of the window, sorted by start, labeled with the start in the workflow time zone', async () => {
		const ctx = loadOptionsContext({
			requests: [
				meetingsRequest([
					listed({ id: 'm-later', title: 'Budget Planning', start: '2026-11-02T13:00:00Z' }),
					listed({
						id: 'm-canceled',
						title: 'Old Slot',
						state: 'canceled',
						start: '2026-10-01T08:00:00Z',
					}),
					listed({
						id: 'm-ongoing',
						title: 'Team Sync',
						state: 'ongoing',
						start: '2026-09-25T11:30:00Z',
					}),
					listed({
						id: 'm-ended',
						title: 'Kickoff',
						state: 'ended',
						start: '2026-09-24T15:00:00Z',
					}),
					listed({ id: 'm-first', title: 'Quarterly Review', start: '2026-10-12T08:00:00Z' }),
				]),
			],
		});
		expect(await listSearch.searchMeetings.call(ctx)).toEqual({
			results: [
				{ name: 'Team Sync (2026-09-25 13:30)', value: 'm-ongoing' },
				{ name: 'Quarterly Review (2026-10-12 10:00)', value: 'm-first' },
				// 2026-11-02 is in winter time: UTC+1.
				{ name: 'Budget Planning (2026-11-02 14:00)', value: 'm-later' },
			],
		});
	});

	it('shows a recurring meeting once, with its ongoing or next instance', async () => {
		const ctx = loadOptionsContext({
			requests: [
				meetingsRequest([
					listedInstance({ id: 'm-series', start: '2026-09-28T08:00:00Z' }),
					listedInstance({ id: 'm-series', start: '2026-10-05T08:00:00Z' }),
					listed({ id: 'm-single', title: 'Budget Planning', start: '2026-10-01T08:00:00Z' }),
				]),
			],
		});
		expect(await listSearch.searchMeetings.call(ctx)).toEqual({
			results: [
				{ name: 'Weekly Sync (2026-09-28 10:00)', value: 'm-series' },
				{ name: 'Budget Planning (2026-10-01 10:00)', value: 'm-single' },
			],
		});
	});

	it('keeps a recurring meeting whose first listed entry ended early, with its next instance', async () => {
		const ctx = loadOptionsContext({
			requests: [
				meetingsRequest([
					listedInstance({ id: 'm-series', state: 'ended', start: '2026-09-25T08:00:00Z' }),
					listedInstance({ id: 'm-series', start: '2026-10-02T08:00:00Z' }),
				]),
			],
		});
		expect(await listSearch.searchMeetings.call(ctx)).toEqual({
			results: [{ name: 'Weekly Sync (2026-10-02 10:00)', value: 'm-series' }],
		});
	});

	it('shows the entry that alfaview lists first for a meeting, also when a later entry starts earlier', async () => {
		const ctx = loadOptionsContext({
			requests: [
				meetingsRequest([
					listedInstance({ id: 'm-series', start: '2026-10-05T08:00:00Z' }),
					listedInstance({ id: 'm-series', start: '2026-09-28T08:00:00Z' }),
				]),
			],
		});
		expect(await listSearch.searchMeetings.call(ctx)).toEqual({
			results: [{ name: 'Weekly Sync (2026-10-05 10:00)', value: 'm-series' }],
		});
	});

	it('shows the start in the time zone of the workflow', async () => {
		const ctx = loadOptionsContext({
			timezone: 'America/New_York',
			requests: [
				meetingsRequest([
					listed({ id: 'm-1', title: 'Quarterly Review', start: '2026-10-12T08:00:00Z' }),
				]),
			],
		});
		expect(await listSearch.searchMeetings.call(ctx)).toEqual({
			results: [{ name: 'Quarterly Review (2026-10-12 04:00)', value: 'm-1' }],
		});
	});

	it('labels a meeting without a title by its ID, one without a start by its title, keeps one without a state, and sorts equal starts by title', async () => {
		const ctx = loadOptionsContext({
			requests: [
				meetingsRequest([
					listed({ id: 'm-untitled', title: '', start: '2026-10-01T08:00:00Z' }),
					listed({ id: 'm-no-start', title: 'Open End', start: undefined }),
					listed({ id: 'm-b', title: 'beta' }),
					listed({ id: 'm-a', title: 'Alpha' }),
					listed({
						id: 'm-no-state',
						title: 'Kickoff',
						state: undefined,
						start: '2026-09-30T08:00:00Z',
					}),
				]),
			],
		});
		expect(await listSearch.searchMeetings.call(ctx)).toEqual({
			results: [
				{ name: 'Kickoff (2026-09-30 10:00)', value: 'm-no-state' },
				{ name: 'm-untitled (2026-10-01 10:00)', value: 'm-untitled' },
				{ name: 'Alpha (2026-10-12 10:00)', value: 'm-a' },
				{ name: 'beta (2026-10-12 10:00)', value: 'm-b' },
				{ name: 'Open End', value: 'm-no-start' },
			],
		});
	});

	it('with a search text, keeps the labels that contain it, in any case', async () => {
		const ctx = loadOptionsContext({
			requests: [
				meetingsRequest([
					listed({ id: 'm-1', title: 'Quarterly Review' }),
					listed({ id: 'm-2', title: 'Budget Planning' }),
				]),
			],
		});
		expect(await listSearch.searchMeetings.call(ctx, ' REVIEW ')).toEqual({
			results: [{ name: 'Quarterly Review (2026-10-12 10:00)', value: 'm-1' }],
		});
	});

	it('gives no result when alfaview lists no meetings, and shows alfaview errors', async () => {
		expect(
			await listSearch.searchMeetings.call(loadOptionsContext({ requests: [meetingsRequest([])] })),
		).toEqual({ results: [] });

		const error = await errorOf(
			listSearch.searchMeetings.call(
				loadOptionsContext({ requests: [meetingsRequest(problem403, 403)] }),
			),
		);
		expect(error).toMatchObject({ httpCode: '403' });
	});
});

describe('searchGuestLinks', () => {
	const LINKS_PATH = `/v2/rooms/${ROOM_ID}/guest-links`;

	const linksRequest = (body: unknown, pageToken?: string, status = 200): ExpectedRequest => ({
		method: 'GET',
		path: LINKS_PATH,
		qs: { limit: '500', ...(pageToken !== undefined ? { pageToken } : {}) },
		respond: { status, body },
	});

	const withRoom = (options: {
		requests?: ExpectedRequest[];
		timezone?: string;
		roomId?: unknown;
	}) =>
		loadOptionsContext({
			currentParameters: { roomId: options.roomId ?? locator(ROOM_ID) },
			requests: options.requests,
			timezone: options.timezone,
		});

	it('lists one page of the links of the chosen room, labeled by name, email and start date, sorted by label', async () => {
		const ctx = withRoom({
			requests: [
				linksRequest({
					data: [
						guestLink({ id: 'l-zoe', displayName: 'Zoe Roe', emailAddress: 'zoe@example.com' }),
						guestLink({
							id: 'l-jane',
							displayName: 'Jane Doe',
							emailAddress: 'jane.doe@example.com',
							// 23:30 UTC is already the next day in Berlin.
							validFrom: '2026-10-06T23:30:00Z',
						}),
					],
					nextPageToken: 'next-page',
				}),
			],
		});
		expect(await listSearch.searchGuestLinks.call(ctx)).toEqual({
			results: [
				{ name: 'Jane Doe <jane.doe@example.com> (valid from 2026-10-07)', value: 'l-jane' },
				{ name: 'Zoe Roe <zoe@example.com> (valid from 2026-10-07)', value: 'l-zoe' },
			],
			paginationToken: 'next-page',
		});
	});

	it('passes the pagination token as pageToken and ends without a token', async () => {
		const ctx = withRoom({ requests: [linksRequest({ data: [] }, 'next-page')] });
		expect(await listSearch.searchGuestLinks.call(ctx, '', 'next-page')).toEqual({ results: [] });
	});

	it('shows the start date in the time zone of the workflow', async () => {
		const ctx = withRoom({
			timezone: 'America/New_York',
			requests: [
				linksRequest({ data: [guestLink({ id: 'l-1', validFrom: '2026-10-07T02:00:00Z' })] }),
			],
		});
		expect(await listSearch.searchGuestLinks.call(ctx)).toEqual({
			results: [{ name: 'Jane Doe <jane.doe@example.com> (valid from 2026-10-06)', value: 'l-1' }],
		});
	});

	it('with a search text, reads every page of the room and keeps the labels that contain it', async () => {
		const ctx = withRoom({
			requests: linkPages(LINKS_PATH, [
				[
					guestLink({ id: 'l-jane' }),
					guestLink({ id: 'l-max', displayName: 'Max', emailAddress: 'max@example.com' }),
				],
				[
					guestLink({
						id: 'l-jane-2',
						displayName: 'JANE ROE',
						emailAddress: 'jane.roe@example.com',
					}),
				],
			]),
		});
		expect(await listSearch.searchGuestLinks.call(ctx, 'jane', 'ignored-page')).toEqual({
			results: [
				{ name: 'Jane Doe <jane.doe@example.com> (valid from 2026-10-07)', value: 'l-jane' },
				{ name: 'JANE ROE <jane.roe@example.com> (valid from 2026-10-07)', value: 'l-jane-2' },
			],
		});
	});

	it('asks to delete old links when a search reads more than 50 pages', async () => {
		const pages = Array.from({ length: 51 }, (_, index) => [guestLink({ id: `l-${index}` })]);
		const error = await errorOf(
			listSearch.searchGuestLinks.call(
				withRoom({ requests: linkPages(LINKS_PATH, pages) }),
				'jane',
			),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(
			'alfaview returned more than 50 pages of guest links. Delete old links with Guest Link > Delete Expired.',
		);
	});

	it('reads the room of the By ID mode in lowercase', async () => {
		const ctx = withRoom({
			roomId: locator(` ${ROOM_ID.toUpperCase()} `, 'id'),
			requests: [linksRequest({ data: [] })],
		});
		expect(await listSearch.searchGuestLinks.call(ctx)).toEqual({ results: [] });
	});

	it.each([[{}], [{ roomId: locator('') }], [{ roomId: locator('  ', 'id') }]])(
		'gives no result and sends no request without a room: %p',
		async (currentParameters) => {
			const ctx = loadOptionsContext({ currentParameters });
			expect(await listSearch.searchGuestLinks.call(ctx)).toEqual({ results: [] });
			expect(await listSearch.searchGuestLinks.call(ctx, 'jane')).toEqual({ results: [] });
		},
	);

	it('shows alfaview errors for a chosen room', async () => {
		const ctx = withRoom({ requests: [linksRequest(problem403, undefined, 403)] });
		const error = await errorOf(listSearch.searchGuestLinks.call(ctx));
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ httpCode: '403' });
	});
});

describe('searchGroupLinks', () => {
	const LINKS_PATH = `/v2/rooms/${ROOM_ID}/group-links`;

	const withRoom = (requests: ExpectedRequest[]) =>
		loadOptionsContext({ currentParameters: { roomId: locator(ROOM_ID) }, requests });

	it('lists one page of the group links of the chosen room, labeled by description, else by ID', async () => {
		const ctx = withRoom([
			{
				method: 'GET',
				path: LINKS_PATH,
				qs: { limit: '500' },
				respond: {
					status: 200,
					body: {
						data: [
							groupLink({ id: 'g-webinar', description: 'Webinar' }),
							groupLink({ id: 'g-open', description: 'Open house' }),
							groupLink({ id: 'g-none', description: ' ' }),
						],
						nextPageToken: 'next-page',
					},
				},
			},
		]);
		expect(await listSearch.searchGroupLinks.call(ctx)).toEqual({
			results: [
				{ name: 'g-none', value: 'g-none' },
				{ name: 'Open house', value: 'g-open' },
				{ name: 'Webinar', value: 'g-webinar' },
			],
			paginationToken: 'next-page',
		});
	});

	it('with a search text, reads every page of the room and keeps the labels that contain it', async () => {
		const ctx = withRoom(
			linkPages(LINKS_PATH, [
				[groupLink({ id: 'g-1', description: 'Open house' })],
				[groupLink({ id: 'g-2', description: 'Webinar' })],
			]),
		);
		expect(await listSearch.searchGroupLinks.call(ctx, 'WEB')).toEqual({
			results: [{ name: 'Webinar', value: 'g-2' }],
		});
	});

	it('gives no result and sends no request without a room', async () => {
		expect(await listSearch.searchGroupLinks.call(loadOptionsContext())).toEqual({ results: [] });
	});
});
