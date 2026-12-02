// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// alfaview never answers 404 to a file sharing request: it gives default settings for a room that
// does not exist, and stores settings for one. So the operations read the room first. That read is
// the only way to find out that a room does not exist.
import {
	fileShareLimitsPath,
	fileShareSettingsPath,
	mapFileSharing,
	type ApiFileShareLimits,
	type ApiFileShareSettings,
	type FileSharingOutput,
} from '../shared/fileSharing';
import { apiRequest, type AlfaviewContext } from '../transport/request';

export { fileShareSettingsPath } from '../shared/fileSharing';
export type { FileSharingOutput } from '../shared/fileSharing';

/**
 * Returns the file sharing settings and storage limits of a room (`GET .../file-share-settings`,
 * then `GET .../file-share-limits`). Read the room first: these requests do not fail for a room
 * that does not exist.
 */
export async function readRoomFileSharing(
	ctx: AlfaviewContext,
	roomId: string,
): Promise<FileSharingOutput> {
	const { data: settings } = await apiRequest<ApiFileShareSettings>(ctx, {
		method: 'GET',
		path: fileShareSettingsPath(roomId),
	});
	const { data: limits } = await apiRequest<ApiFileShareLimits>(ctx, {
		method: 'GET',
		path: fileShareLimitsPath(roomId),
	});
	return mapFileSharing(roomId, settings, limits);
}
