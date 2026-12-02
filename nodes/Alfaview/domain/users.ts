// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Users for the n8n node: the Language reader with the n8n label and the user requests. The API
// shape and the rules that do not depend on n8n are in ../shared/users.ts.
import { platform } from '../platform';
import { createUserReaders, readUserList, type ApiUser } from '../shared/users';
import { responseError } from '../transport/errors';
import { apiRequest, type AlfaviewContext } from '../transport/request';

export { byUserId, byUserName, mapUser, userLabel, userPath } from '../shared/users';
export type {
	ApiUser,
	InvitedUserOutput,
	Locale,
	UserDeleteOutput,
	UserOutput,
} from '../shared/users';

/** Reads a Language field: `de-DE` or `en-US` in any case. Empty gives `undefined`. */
export const { readLocale } = createUserReaders(platform, { language: 'Language' });

// Requests

/** Returns the users of a `GET /v2/users` response, and throws for a body that is not a list. */
function usersOfResponse(ctx: AlfaviewContext, data: unknown): ApiUser[] {
	const users = readUserList(data);
	if (users === undefined) {
		throw responseError(ctx.getNode(), 'alfaview sent an unexpected response for /v2/users.');
	}
	return users;
}

/** Returns every user of the company (`GET /v2/users`, one response). */
export async function listUsers(ctx: AlfaviewContext): Promise<ApiUser[]> {
	const { data } = await apiRequest<unknown>(ctx, { method: 'GET', path: '/v2/users' });
	return usersOfResponse(ctx, data);
}

/**
 * Returns the user with this email address, or none (`GET /v2/users?emailAddress=`). The statuses
 * in `allowStatuses` give `[]` instead of an error. alfaview can repeat the address in the texts of
 * a 422, so the request sets `personalInput`: with Personal data set to Leave out, its errors do
 * not show the address.
 */
export async function findUsersByEmail(
	ctx: AlfaviewContext,
	emailAddress: string,
	allowStatuses: number[] = [],
): Promise<ApiUser[]> {
	const { status, data } = await apiRequest<unknown>(ctx, {
		method: 'GET',
		path: '/v2/users',
		qs: { emailAddress },
		allowStatuses,
		personalInput: true,
	});
	if (status >= 400) return [];
	return usersOfResponse(ctx, data);
}
