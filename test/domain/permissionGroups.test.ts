// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The permission group request and the default group of guest links. The cached names are tested
// in ../lookups.test.ts.
import permissionGroupsFixture from '../fixtures/rooms/permission-groups.json';
import {
	DEFAULT_GUEST_GROUP_NAME,
	listPermissionGroups,
	resolvePermissionGroupId,
	type PermissionGroup,
} from '../../nodes/Alfaview/domain/permissionGroups';
import { executeContext } from '../helpers/context';
import { inputErrorOf } from '../helpers/errors';
import { fixture } from '../helpers/fixtures';

const GUEST_ID = 'd2b3c4d5-e6f7-5081-9a2b-c3d4e5f6a7b8';
const groups = () => fixture(permissionGroupsFixture) as PermissionGroup[];

function groupsAnswer(body: unknown) {
	return executeContext({
		requests: [{ method: 'GET', path: '/v2/permission-groups', respond: { status: 200, body } }],
	});
}

describe('listPermissionGroups', () => {
	it('returns the groups in the order the company configured', async () => {
		const result = await listPermissionGroups(groupsAnswer(groups()));
		expect(result.map((group) => group.name)).toEqual([
			'Admin',
			'Moderator',
			'Participant',
			'Spectator',
			'Guest',
		]);
	});

	it('treats null as an empty list', async () => {
		expect(await listPermissionGroups(groupsAnswer('null'))).toEqual([]);
	});

	it('drops entries without ID or name', async () => {
		expect(
			await listPermissionGroups(
				groupsAnswer([{ id: 'g1' }, { name: 'No ID' }, null, { id: 'g2', name: 'Kept' }]),
			),
		).toEqual([{ id: 'g2', name: 'Kept' }]);
	});

	it('fails with a NodeApiError when the body is not a list', async () => {
		await expect(listPermissionGroups(groupsAnswer({ data: [] }))).rejects.toMatchObject({
			message: 'alfaview sent an unexpected response for /v2/permission-groups.',
		});
	});
});

describe('resolvePermissionGroupId', () => {
	it('returns a chosen group, trimmed', () => {
		expect(resolvePermissionGroupId(' chosen-group ', [])).toBe('chosen-group');
	});

	it.each([undefined, '', '   '])('uses the group named Guest when the value is %p', (value) => {
		expect(resolvePermissionGroupId(value, groups())).toBe(GUEST_ID);
		expect(DEFAULT_GUEST_GROUP_NAME).toBe('Guest');
	});

	it('finds the Guest group in any case and with surrounding spaces', () => {
		expect(
			resolvePermissionGroupId(undefined, [
				{ id: 'moderator', name: 'Moderator' },
				{ id: 'renamed-guest', name: ' GUEST ' },
			]),
		).toBe('renamed-guest');
	});

	it('asks the user to choose a group when the company has no group named Guest', () => {
		expect(
			inputErrorOf(() =>
				resolvePermissionGroupId(undefined, [{ id: 'visitor', name: 'Besucher' }]),
			),
		).toBe('Choose a permission group. This company has no group named Guest.');
	});
});
