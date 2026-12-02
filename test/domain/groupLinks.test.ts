// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import problem404 from '../fixtures/core/problem-404.json';
import {
	getGroupLink,
	getGroupLinkIfExists,
	groupLinkOutputs,
	type GroupLinkOutput,
} from '../../nodes/Alfaview/domain/groupLinks';
import { createLookups } from '../../nodes/Alfaview/lookups';
import { executeContext } from '../helpers/context';
import {
	GROUP_LINK_ID,
	groupLink,
	GUEST_GROUP_ID,
	nameRequests,
	ROOM_ID,
	ROOM_NAME,
} from '../helpers/links';

const BERLIN = 'Europe/Berlin';

const GROUP_LINK_OUTPUT: GroupLinkOutput = {
	id: GROUP_LINK_ID,
	roomId: ROOM_ID,
	roomName: ROOM_NAME,
	description: 'Open house',
	joinUrl: `https://app.alfaview.com/#/join/0123456789ABCDEFGHIJKLMNOP/${ROOM_ID}/Pq4wE6rT8yU0iO2pA3sD5fG7hJ9kL1zX`,
	permissionGroupId: GUEST_GROUP_ID,
	permissionGroupName: 'Guest',
	validFrom: '2026-10-07T08:45:00.000Z',
	validFromLocal: '2026-10-07 10:45 Europe/Berlin',
	validUntil: '2026-10-07T10:15:00.000Z',
	validUntilLocal: '2026-10-07 12:15 Europe/Berlin',
	dialInAllowed: false,
	dialInCode: null,
	origin: 'Zapier',
	createdAt: '2026-09-25T10:00:00.000Z',
	createdBy: '6c1d9e4f-2a7b-5c3d-9e8f-0a1b2c3d4e5f',
};

describe('group link outputs and requests', () => {
	it('groupLinkOutputs reads the names once per room, and nothing for an empty list', async () => {
		expect(await groupLinkOutputs(executeContext(), createLookups(), [], BERLIN)).toEqual([]);

		const ctx = executeContext({ requests: nameRequests() });
		const outputs = await groupLinkOutputs(
			ctx,
			createLookups(),
			[groupLink({ id: 'a' }), groupLink({ id: 'b' })],
			BERLIN,
		);
		expect(outputs.map((output) => output.roomName)).toEqual([ROOM_NAME, ROOM_NAME]);
		expect(outputs[0]).toEqual({ ...GROUP_LINK_OUTPUT, id: 'a' });
	});

	it('getGroupLink reads the link and refuses a body without ID', async () => {
		const path = `/v2/group-links/${GROUP_LINK_ID}`;
		const ctx = executeContext({
			requests: [
				{ method: 'GET', path, respond: { status: 200, body: groupLink() } },
				{ method: 'GET', path, respond: { status: 200, body: { description: 'x' } } },
			],
		});
		expect(await getGroupLink(ctx, GROUP_LINK_ID)).toEqual(groupLink());
		await expect(getGroupLink(ctx, GROUP_LINK_ID)).rejects.toMatchObject({
			message: 'alfaview did not return the group link.',
		});
	});

	it('getGroupLink shows a 404; getGroupLinkIfExists gives undefined', async () => {
		const path = `/v2/group-links/${GROUP_LINK_ID}`;
		const ctx = executeContext({
			requests: [
				{ method: 'GET', path, respond: { status: 404, body: problem404 } },
				{ method: 'GET', path, respond: { status: 404, body: problem404 } },
			],
		});
		await expect(getGroupLink(ctx, GROUP_LINK_ID)).rejects.toMatchObject({
			httpCode: '404',
			message:
				"alfaview could not find the group link. It was deleted, or the API key's user cannot see it.",
		});
		expect(await getGroupLinkIfExists(ctx, GROUP_LINK_ID)).toBeUndefined();
	});
});
