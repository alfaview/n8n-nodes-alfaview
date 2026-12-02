// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem500 from '../fixtures/core/problem-500.json';
import limitsFixture from '../fixtures/rooms/file-share-limits.json';
import settingsFixture from '../fixtures/rooms/file-share-settings.json';
import { roomNotFoundMessage } from '../../nodes/Alfaview/resources/fileSharing';
import { fixture } from '../helpers/fixtures';
import { room, ROOM_ID } from '../helpers/links';
import { errorOf, locator, runNode } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';

const ROOM_PATH = `/v2/rooms/${ROOM_ID}`;
const SETTINGS_PATH = `${ROOM_PATH}/file-share-settings`;
const LIMITS_PATH = `${ROOM_PATH}/file-share-limits`;

/** The File Sharing output of the file sharing fixtures. */
const FILE_SHARING_OUTPUT = {
	roomId: ROOM_ID,
	enabled: true,
	defaultAccessLevel: 'visible',
	participantsCanUpload: false,
	maxFiles: 100,
	remainingFiles: 92,
	maxTotalMegabytes: 1024,
	remainingTotalMegabytes: 968,
	maxTotalBytes: 1073741824,
	remainingTotalBytes: 1015021568,
};

const run = (
	operation: string,
	parameters: Record<string, unknown>,
	requests: ExpectedRequest[] = [],
) =>
	runNode({
		parameters: { resource: 'fileSharing', operation, roomId: locator(ROOM_ID), ...parameters },
		requests,
	});

const roomRead = (
	respond: ExpectedRequest['respond'] = { status: 200, body: room() },
): ExpectedRequest => ({ method: 'GET', path: ROOM_PATH, respond });

const fileSharingReads = (): ExpectedRequest[] => [
	{ method: 'GET', path: SETTINGS_PATH, respond: { status: 200, body: fixture(settingsFixture) } },
	{ method: 'GET', path: LIMITS_PATH, respond: { status: 200, body: fixture(limitsFixture) } },
];

describe('File Sharing > Get', () => {
	it('reads the room, then the settings and limits', async () => {
		const output = await run('get', {}, [roomRead(), ...fileSharingReads()]);
		expect(output).toEqual([FILE_SHARING_OUTPUT]);
		expect(Object.keys(output[0])).toEqual(Object.keys(FILE_SHARING_OUTPUT));
	});

	it('sends an uppercase room ID in lowercase and outputs the Room input', async () => {
		expect(
			await run('get', { roomId: locator(ROOM_ID.toUpperCase(), 'id') }, [
				roomRead(),
				...fileSharingReads(),
			]),
		).toEqual([{ ...FILE_SHARING_OUTPUT, roomId: ROOM_ID.toUpperCase() }]);
	});

	it('gives no item for a room that alfaview does not find, without a file sharing request', async () => {
		expect(await run('get', {}, [roomRead({ status: 404, body: problem404 })])).toEqual([]);
	});

	it('shows a missing permission instead of finding nothing', async () => {
		const error = await errorOf(
			run('get', {}, [
				roomRead(),
				{ method: 'GET', path: SETTINGS_PATH, respond: { status: 403, body: problem403 } },
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ httpCode: '403' });
	});

	it('requires a room before any request', async () => {
		const error = await errorOf(run('get', { roomId: locator('') }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('Room is required.');
	});
});

describe('File Sharing > Update', () => {
	const updateRequests = (body: object): ExpectedRequest[] => [
		roomRead(),
		{ method: 'PATCH', path: SETTINGS_PATH, body, respond: { status: 204 } },
		...fileSharingReads(),
	];

	it('reads the room, sends the set fields, then reads the settings and limits back', async () => {
		expect(
			await run(
				'update',
				{
					updateFields: {
						enabled: 'yes',
						defaultAccessLevel: 'visible',
						participantsCanUpload: 'no',
					},
				},
				updateRequests({
					enabled: true,
					defaultAccessLevel: 'visible',
					participantsCanUpload: false,
				}),
			),
		).toEqual([FILE_SHARING_OUTPUT]);
	});

	it.each([
		[{ enabled: false }, { enabled: false }],
		[{ defaultAccessLevel: 'Downloadable' }, { defaultAccessLevel: 'downloadable' }],
		[{ defaultAccessLevel: ' HIDDEN ' }, { defaultAccessLevel: 'hidden' }],
		[{ participantsCanUpload: true, enabled: '' }, { participantsCanUpload: true }],
	])('sends exactly the set fields of %p', async (updateFields, body) => {
		await run('update', { updateFields }, updateRequests(body));
	});

	it.each([
		[
			{ defaultAccessLevel: 'private' },
			'Default Access to New Files must be Hidden, Visible or Downloadable.',
		],
		[{ enabled: 'maybe' }, 'Enable File Sharing must be true or false.'],
		[{ participantsCanUpload: 'maybe' }, 'Participants Can Upload must be true or false.'],
		[{}, 'Choose at least one field to change.'],
		[{ enabled: '', defaultAccessLevel: ' ' }, 'Choose at least one field to change.'],
	])('checks the Update Fields %p before any request', async (updateFields, message) => {
		const error = await errorOf(run('update', { updateFields }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it('requires a room before the fields', async () => {
		const error = await errorOf(
			run('update', { roomId: locator(' '), updateFields: { enabled: 'maybe' } }),
		);
		expect(error.message).toBe('Room is required.');
	});

	it('changes nothing for a room that alfaview does not find, because alfaview would store settings for it', async () => {
		const error = await errorOf(
			run('update', { updateFields: { enabled: true } }, [
				roomRead({ status: 404, body: problem404 }),
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ message: roomNotFoundMessage(ROOM_ID), httpCode: '404' });
		expect(error.message).toBe(
			`alfaview could not find the room ${ROOM_ID}, so this operation changed nothing.`,
		);
	});

	it('shows a missing permission of the change', async () => {
		const error = await errorOf(
			run('update', { updateFields: { enabled: true } }, [
				roomRead(),
				{
					method: 'PATCH',
					path: SETTINGS_PATH,
					body: { enabled: true },
					respond: { status: 403, body: problem403 },
				},
			]),
		);
		expect(error).toMatchObject({ httpCode: '403' });
	});

	it('fails normally when the read after the change fails, because a retry is safe', async () => {
		const error = await errorOf(
			run('update', { updateFields: { enabled: true } }, [
				roomRead(),
				{ method: 'PATCH', path: SETTINGS_PATH, body: { enabled: true }, respond: { status: 204 } },
				{ method: 'GET', path: SETTINGS_PATH, respond: { status: 503, body: problem500 } },
			]),
		);
		expect(error).toMatchObject({ httpCode: '503' });
	});
});
