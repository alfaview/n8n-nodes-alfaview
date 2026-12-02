// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The n8n parts of the attendance module: the Minimum Minutes label, the guest links by guest and
// the attendance request.
import { NodeApiError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import {
	ATTENDANCE_DENIED_MESSAGE,
	listAttendances,
	MINIMUM_MINUTES_LABEL,
	readGuestLinksByUserId,
} from '../../nodes/Alfaview/domain/attendance';
import {
	ADVISOR_USER_ID,
	attendanceRequest,
	attendances,
	GUEST_USER_ID,
	linkIdFor,
	session,
	userIdFor,
	VISITOR_USER_ID,
} from '../helpers/attendance';
import { executeContext } from '../helpers/context';
import { guestLink, linkPages, ROOM_ID } from '../helpers/links';

const at = (iso: string) => Date.parse(iso);

describe('MINIMUM_MINUTES_LABEL', () => {
	it('names the field in Title Case', () => {
		expect(MINIMUM_MINUTES_LABEL).toBe('Minimum Minutes to Count as Attended');
	});
});

describe('readGuestLinksByUserId', () => {
	const LINKS_PATH = `/v2/rooms/${ROOM_ID}/guest-links`;

	it('reads every page of the room once and maps each guest to its link by the userId of the link', async () => {
		const jane = guestLink();
		const ctx = executeContext({
			requests: linkPages(LINKS_PATH, [
				[guestLink({ id: linkIdFor(1), userId: userIdFor(1) })],
				[jane],
			]),
		});
		const map = await readGuestLinksByUserId(ctx, ROOM_ID);
		expect([...map.keys()]).toEqual([userIdFor(1), GUEST_USER_ID]);
		expect(map.get(GUEST_USER_ID)).toEqual(jane);
	});

	it('leaves out a link without the userId of its guest, so a group link guest matches no link', async () => {
		const ctx = executeContext({
			requests: linkPages(LINKS_PATH, [[guestLink(), guestLink({ id: linkIdFor(2), userId: '' })]]),
		});
		const map = await readGuestLinksByUserId(ctx, ROOM_ID);
		expect(map.has(VISITOR_USER_ID)).toBe(false);
		expect([...map.keys()]).toEqual([GUEST_USER_ID]);
	});

	it('asks for the list of the room in lowercase', async () => {
		const ctx = executeContext({ requests: linkPages(LINKS_PATH, [[]]) });
		expect(await readGuestLinksByUserId(ctx, ROOM_ID.toUpperCase())).toEqual(new Map());
	});

	it('names the cleanup of the room when the list is too long', async () => {
		const pages = Array.from({ length: 51 }, (_, index) => [
			{ id: linkIdFor(index), userId: userIdFor(index) },
		]);
		const ctx = executeContext({ requests: linkPages(LINKS_PATH, pages) });
		await expect(readGuestLinksByUserId(ctx, ROOM_ID)).rejects.toMatchObject({
			message:
				'alfaview returned more than 50 pages of guest links. Delete old links with Guest Link > Delete Expired.',
		});
	});
});

describe('listAttendances', () => {
	const window = { from: at('2026-10-07T08:45:00Z'), to: at('2026-10-07T10:15:00Z') };
	const FROM = '2026-10-07T08:45:00.000Z';
	const TO = '2026-10-07T10:15:00.000Z';
	const answer = (respond: { status: number; body?: unknown }) => ({
		...attendanceRequest(ROOM_ID, FROM, TO, undefined),
		respond,
	});

	it('asks for the window as UTC ISO times and returns the entries', async () => {
		const ctx = executeContext({ requests: [attendanceRequest(ROOM_ID, FROM, TO, attendances())] });
		expect(await listAttendances(ctx, ROOM_ID, window)).toEqual(attendances());
	});

	it('treats null as no attendance and leaves out entries without a userId', async () => {
		const ctx = executeContext({
			requests: [
				answer({ status: 200, body: 'null' }),
				answer({
					status: 200,
					body: [
						{ attendances: [] },
						{ userId: '', attendances: [] },
						'text',
						{ userId: GUEST_USER_ID, attendances: null },
						{
							userId: ADVISOR_USER_ID,
							attendances: [null, session('2026-10-07T09:00:00Z', '2026-10-07T09:10:00Z')],
						},
					],
				}),
			],
		});
		expect(await listAttendances(ctx, ROOM_ID, window)).toEqual([]);
		expect(await listAttendances(ctx, ROOM_ID, window)).toEqual([
			{ userId: GUEST_USER_ID, attendances: [] },
			{
				userId: ADVISOR_USER_ID,
				attendances: [session('2026-10-07T09:00:00Z', '2026-10-07T09:10:00Z')],
			},
		]);
	});

	it('explains a 403, which alfaview also gives for a room that does not exist', async () => {
		const ctx = executeContext({ requests: [answer({ status: 403, body: problem403 })] });
		const promise = listAttendances(ctx, ROOM_ID, window);
		await expect(promise).rejects.toBeInstanceOf(NodeApiError);
		await expect(promise).rejects.toMatchObject({
			message: ATTENDANCE_DENIED_MESSAGE,
			httpCode: '403',
		});
	});

	it('shows the validation error of alfaview for a window it refuses', async () => {
		const ctx = executeContext({
			requests: [
				answer({
					status: 422,
					body: { title: 'Unprocessable Entity', status: 422, detail: 'time range too long' },
				}),
			],
		});
		await expect(listAttendances(ctx, ROOM_ID, window)).rejects.toMatchObject({
			httpCode: '422',
			message: 'alfaview could not process the input: time range too long.',
		});
	});

	it('refuses a response that is not a list', async () => {
		const ctx = executeContext({ requests: [answer({ status: 200, body: { data: [] } })] });
		await expect(listAttendances(ctx, ROOM_ID, window)).rejects.toMatchObject({
			message: 'alfaview sent an unexpected attendance response.',
		});
	});
});
