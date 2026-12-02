// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Permission groups of the company (`GET /v2/permission-groups`). Guest links, group links and
// room permissions refer to them by ID. The rules that do not depend on n8n are in
// ../shared/permissionGroups.ts.
import {
	findGuestGroup,
	readPermissionGroups,
	type PermissionGroup,
} from '../shared/permissionGroups';
import { InvalidInputError, responseError } from '../transport/errors';
import { apiRequest, type AlfaviewContext } from '../transport/request';

export { DEFAULT_GUEST_GROUP_NAME } from '../shared/permissionGroups';
export type { PermissionGroup } from '../shared/permissionGroups';

/** Returns every permission group, in the order the company configured. One request, no pages. */
export async function listPermissionGroups(ctx: AlfaviewContext): Promise<PermissionGroup[]> {
	const { data } = await apiRequest<unknown>(ctx, {
		method: 'GET',
		path: '/v2/permission-groups',
	});
	const groups = readPermissionGroups(data);
	if (groups === undefined) {
		throw responseError(
			ctx.getNode(),
			'alfaview sent an unexpected response for /v2/permission-groups.',
		);
	}
	return groups;
}

/**
 * Returns `value`, trimmed, when it is set. Otherwise the ID of the group named Guest (any case)
 * in `groups`, the default for guest links. Throws when the company has no such group. `groups` is
 * the list that ../lookups.ts reads once per execution.
 */
export function resolvePermissionGroupId(
	value: string | undefined,
	groups: readonly PermissionGroup[],
): string {
	const chosen = value?.trim();
	if (chosen) return chosen;

	const guest = findGuestGroup(groups);
	if (guest === undefined) {
		throw new InvalidInputError(
			'Choose a permission group. This company has no group named Guest.',
		);
	}
	return guest.id;
}
