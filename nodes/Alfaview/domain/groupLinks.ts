// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// A group link is one link that many people share. People who join with it get a random user ID,
// so they cannot be matched to a person in attendance data.
import type { Lookups } from '../lookups';
import {
	groupLinkPath,
	mapGroupLink,
	type ApiGroupLink,
	type GroupLinkOutput,
} from '../shared/groupLinks';
import { responseError } from '../transport/errors';
import { apiRequest, type AlfaviewContext } from '../transport/request';
import { readLinkNames } from './guestLinks';

export {
	groupLinkLabel,
	groupLinkPath,
	groupLinksHint,
	groupLinksPath,
	mapGroupLink,
	roomGroupLinkPath,
} from '../shared/groupLinks';
export type { ApiGroupLink, GroupLinkOutput } from '../shared/groupLinks';

// Outputs

/**
 * Returns the Group Link outputs of `links`, with the room and permission group names and the
 * local times in `timeZone`.
 */
export async function groupLinkOutputs(
	ctx: AlfaviewContext,
	lookups: Lookups,
	links: readonly ApiGroupLink[],
	timeZone: string,
): Promise<GroupLinkOutput[]> {
	const names = await readLinkNames(ctx, lookups, links);
	return links.map((link) => mapGroupLink(link, names, timeZone));
}

// Requests

async function readGroupLink(
	ctx: AlfaviewContext,
	groupLinkId: string,
	allowNotFound: boolean,
): Promise<ApiGroupLink | undefined> {
	const { status, data } = await apiRequest<unknown>(ctx, {
		method: 'GET',
		path: groupLinkPath(groupLinkId),
		allowNotFound,
	});
	if (status === 404) return undefined;
	if (typeof data !== 'object' || data === null || typeof (data as ApiGroupLink).id !== 'string') {
		throw responseError(ctx.getNode(), 'alfaview did not return the group link.');
	}
	return data as ApiGroupLink;
}

/** Returns the group link (`GET /v2/group-links/{id}`). */
export async function getGroupLink(
	ctx: AlfaviewContext,
	groupLinkId: string,
): Promise<ApiGroupLink> {
	return (await readGroupLink(ctx, groupLinkId, false)) as ApiGroupLink;
}

/**
 * Returns the group link (`GET /v2/group-links/{id}`), or `undefined` when alfaview answers 404.
 */
export function getGroupLinkIfExists(
	ctx: AlfaviewContext,
	groupLinkId: string,
): Promise<ApiGroupLink | undefined> {
	return readGroupLink(ctx, groupLinkId, true);
}
