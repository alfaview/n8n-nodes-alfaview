// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import problem403 from '../fixtures/core/problem-403.json';
import limitsFixture from '../fixtures/rooms/file-share-limits.json';
import settingsFixture from '../fixtures/rooms/file-share-settings.json';
import {
	readRoomFileSharing,
	type FileSharingOutput,
} from '../../nodes/Alfaview/domain/fileSharing';
import { executeContext } from '../helpers/context';
import { fixture } from '../helpers/fixtures';

const ROOM_ID = '0b7c5d2e-91a4-5f3b-8e27-0f4a6c9d1e22';

const settings = () => fixture(settingsFixture);
const limits = () => fixture(limitsFixture);

const FILE_SHARING_OUTPUT: FileSharingOutput = {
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

describe('readRoomFileSharing', () => {
	it('reads the settings, then the limits', async () => {
		const ctx = executeContext({
			requests: [
				{
					method: 'GET',
					path: `/v2/rooms/${ROOM_ID}/file-share-settings`,
					respond: { status: 200, body: settings() },
				},
				{
					method: 'GET',
					path: `/v2/rooms/${ROOM_ID}/file-share-limits`,
					respond: { status: 200, body: limits() },
				},
			],
		});
		expect(await readRoomFileSharing(ctx, ROOM_ID)).toEqual(FILE_SHARING_OUTPUT);
	});

	it('shows alfaview errors of either read', async () => {
		const ctx = executeContext({
			requests: [
				{
					method: 'GET',
					path: `/v2/rooms/${ROOM_ID}/file-share-settings`,
					respond: { status: 200, body: settings() },
				},
				{
					method: 'GET',
					path: `/v2/rooms/${ROOM_ID}/file-share-limits`,
					respond: { status: 403, body: problem403 },
				},
			],
		});
		await expect(readRoomFileSharing(ctx, ROOM_ID)).rejects.toMatchObject({ httpCode: '403' });
	});
});
