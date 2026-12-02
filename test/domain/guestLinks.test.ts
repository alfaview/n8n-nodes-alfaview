// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The n8n parts of the guest link module: the default origin, the texts, the names in the outputs,
// the requests and the errors of createdLinkId. The link lists are tested in
// ../transport/pagination.test.ts.
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import {
	allRoomsDeniedError,
	createdLinkId,
	DEFAULT_ORIGIN,
	getGuestLink,
	getGuestLinkIfExists,
	guestLinkOutputs,
	guestLinksHint,
	LINK_LIST_ROOM_HELP,
	LINK_PAGE_SIZE,
	MAX_ORIGIN_LENGTH,
	NO_LINK_NAMES,
	readLinkNames,
	roomOfLinkToDelete,
	UNCERTAIN_CREATE_STATUSES,
	type GuestLinkOutput,
} from '../../nodes/Alfaview/domain/guestLinks';
import { createLookups } from '../../nodes/Alfaview/lookups';
import { executeContext } from '../helpers/context';
import {
	createdGuestLinks,
	GUEST_GROUP_ID,
	GUEST_LINK_ID,
	guestLink,
	nameRequests,
	OTHER_ROOM_ID,
	permissionGroupsRequest,
	ROOM_ID,
	ROOM_NAME,
} from '../helpers/links';
import { TEST_NODE, type ExpectedRequest } from '../helpers/requests';

const BERLIN = 'Europe/Berlin';

/** The Guest Link output of the fixture with its names. */
const GUEST_LINK_OUTPUT: GuestLinkOutput = {
	id: GUEST_LINK_ID,
	roomId: ROOM_ID,
	roomName: ROOM_NAME,
	emailAddress: 'jane.doe@example.com',
	displayName: 'Jane Doe',
	joinUrl: `https://app.alfaview.com/#/join/0123456789ABCDEFGHIJKLMNOP/${ROOM_ID}/Hj7kL9zX2cV4bN6mQ8wE0rT1yU3iO5pA`,
	locale: 'de-DE',
	validFrom: '2026-10-07T08:45:00.000Z',
	validFromLocal: '2026-10-07 10:45 Europe/Berlin',
	validUntil: '2026-10-07T10:15:00.000Z',
	validUntilLocal: '2026-10-07 12:15 Europe/Berlin',
	permissionGroupId: GUEST_GROUP_ID,
	permissionGroupName: 'Guest',
	dialInAllowed: false,
	dialInCode: null,
	origin: 'Zapier',
	createdAt: '2026-09-25T10:00:00.000Z',
	createdBy: '6c1d9e4f-2a7b-5c3d-9e8f-0a1b2c3d4e5f',
};

describe('constants', () => {
	it('names n8n as the origin of links without one, and keeps the link limits', () => {
		expect(DEFAULT_ORIGIN).toBe('n8n');
		expect(LINK_PAGE_SIZE).toBe(500);
		expect(MAX_ORIGIN_LENGTH).toBe(256);
		expect(UNCERTAIN_CREATE_STATUSES).toEqual([500, 502, 503, 504]);
		expect(LINK_LIST_ROOM_HELP).toBe(
			'The room of the link. The list of the link field shows the links of this room. If you map the link ID, map the Room ID from the same node.',
		);
	});
});

describe('readLinkNames and guestLinkOutputs', () => {
	it('sends no request for an empty list', async () => {
		const ctx = executeContext();
		expect(await guestLinkOutputs(ctx, createLookups(), [], BERLIN)).toEqual([]);
		expect(await readLinkNames(ctx, createLookups(), [])).toBe(NO_LINK_NAMES);
	});

	it('reads the permission groups once and each distinct room once', async () => {
		const ctx = executeContext({ requests: nameRequests([ROOM_ID, OTHER_ROOM_ID]) });
		const links = [
			guestLink({ id: 'a' }),
			guestLink({ id: 'b', roomId: ROOM_ID.toUpperCase() }),
			guestLink({ id: 'c', roomId: OTHER_ROOM_ID }),
		];
		const outputs = await guestLinkOutputs(ctx, createLookups(), links, 'UTC');
		expect(
			outputs.map((output) => [
				output.id,
				output.roomName,
				output.permissionGroupName,
				output.validFromLocal,
			]),
		).toEqual([
			['a', ROOM_NAME, 'Guest', '2026-10-07 08:45 UTC'],
			['b', ROOM_NAME, 'Guest', '2026-10-07 08:45 UTC'],
			['c', `Room ${OTHER_ROOM_ID}`, 'Guest', '2026-10-07 08:45 UTC'],
		]);
	});

	it('skips links without a room and keeps a room name of null for rooms it cannot see', async () => {
		const ctx = executeContext({
			requests: [
				permissionGroupsRequest(),
				{
					method: 'GET',
					path: `/v2/rooms/${OTHER_ROOM_ID}`,
					respond: { status: 403, body: problem403 },
				},
			],
		});
		const names = await readLinkNames(ctx, createLookups(), [
			{ roomId: undefined },
			{ roomId: '' },
			{ roomId: OTHER_ROOM_ID },
		]);
		expect([...names.roomNames]).toEqual([[OTHER_ROOM_ID, null]]);
		expect(names.groupNames.get(GUEST_GROUP_ID)).toBe('Guest');
	});

	it.each([503, 403, 401, 429])(
		'gives null names instead of an error when both lookups answer %i',
		async (status) => {
			const failing = (path: string): ExpectedRequest => ({
				method: 'GET',
				path,
				respond: { status, body: { title: 'x', status } },
			});
			const ctx = executeContext({
				requests: [failing('/v2/permission-groups'), failing(`/v2/rooms/${ROOM_ID}`)],
			});
			const [output] = await guestLinkOutputs(ctx, createLookups(), [guestLink()], BERLIN);
			expect(output).toEqual({ ...GUEST_LINK_OUTPUT, roomName: null, permissionGroupName: null });
		},
	);

	it('gives null names instead of an error for network errors', async () => {
		const ctx = executeContext({
			requests: [
				{
					method: 'GET',
					path: '/v2/permission-groups',
					respond: { networkError: 'socket hang up' },
				},
				{
					method: 'GET',
					path: `/v2/rooms/${ROOM_ID}`,
					respond: { networkError: 'socket hang up' },
				},
			],
		});
		const names = await readLinkNames(ctx, createLookups(), [guestLink()]);
		expect([...names.groupNames]).toEqual([]);
		expect([...names.roomNames]).toEqual([[ROOM_ID, null]]);
	});
});

describe('hints', () => {
	it('asks to choose a room only when none is chosen, and names the n8n operation', () => {
		expect(guestLinksHint(undefined)).toBe(
			'Delete old links with Guest Link > Delete Expired, or choose a room.',
		);
		expect(guestLinksHint(ROOM_ID)).toBe('Delete old links with Guest Link > Delete Expired.');
	});
});

describe('single guest links', () => {
	const linkPath = `/v2/guest-links/${GUEST_LINK_ID}`;

	it('getGuestLink reads the link', async () => {
		const ctx = executeContext({
			requests: [{ method: 'GET', path: linkPath, respond: { status: 200, body: guestLink() } }],
		});
		expect(await getGuestLink(ctx, GUEST_LINK_ID)).toEqual(guestLink());
	});

	it('getGuestLink shows a 404 and refuses a body without ID', async () => {
		const ctx = executeContext({
			requests: [
				{ method: 'GET', path: linkPath, respond: { status: 404, body: problem404 } },
				{ method: 'GET', path: linkPath, respond: { status: 200, body: {} } },
			],
		});
		await expect(getGuestLink(ctx, GUEST_LINK_ID)).rejects.toMatchObject({
			httpCode: '404',
			message:
				"alfaview could not find the guest link. It was deleted, or the API key's user cannot see it.",
		});
		const promise = getGuestLink(ctx, GUEST_LINK_ID);
		await expect(promise).rejects.toBeInstanceOf(NodeApiError);
		await expect(promise).rejects.toMatchObject({
			message: 'alfaview did not return the guest link.',
		});
	});

	it('getGuestLinkIfExists gives undefined for 404 and still throws other errors', async () => {
		const ctx = executeContext({
			requests: [
				{ method: 'GET', path: linkPath, respond: { status: 404, body: problem404 } },
				{ method: 'GET', path: linkPath, respond: { status: 403, body: problem403 } },
			],
		});
		expect(await getGuestLinkIfExists(ctx, GUEST_LINK_ID)).toBeUndefined();
		await expect(getGuestLinkIfExists(ctx, GUEST_LINK_ID)).rejects.toMatchObject({
			httpCode: '403',
		});
	});

	// A guest link create answers the created GuestLink objects, and a group link create answers
	// only the IDs.
	it('createdLinkId reads the ID of the first entry of a create answer', () => {
		expect(createdLinkId(TEST_NODE, createdGuestLinks(), 'guest link')).toBe(GUEST_LINK_ID);
		expect(createdLinkId(TEST_NODE, [{ id: 'new-1' }, { id: 'new-2' }], 'group link')).toBe(
			'new-1',
		);
		for (const data of [[], undefined, [{}], [{ id: '' }], { id: 'x' }, ['x']]) {
			const read = () => createdLinkId(TEST_NODE, data, 'guest link');
			expect(read).toThrow(NodeApiError);
			expect(read).toThrow('alfaview did not return the ID of the new guest link.');
		}
	});

	it('roomOfLinkToDelete returns the room and refuses a link of another room', () => {
		expect(roomOfLinkToDelete(TEST_NODE, { roomId: ROOM_ID }, undefined, 'guest link')).toBe(
			ROOM_ID,
		);
		expect(
			roomOfLinkToDelete(TEST_NODE, { roomId: ROOM_ID }, ROOM_ID.toUpperCase(), 'guest link'),
		).toBe(ROOM_ID);

		let wrongRoom: unknown;
		try {
			roomOfLinkToDelete(TEST_NODE, { roomId: ROOM_ID }, OTHER_ROOM_ID, 'group link');
		} catch (error) {
			wrongRoom = error;
		}
		expect(wrongRoom).toBeInstanceOf(NodeOperationError);
		expect((wrongRoom as Error).message).toBe('This group link belongs to another room.');

		let noRoom: unknown;
		try {
			roomOfLinkToDelete(TEST_NODE, {}, undefined, 'guest link');
		} catch (error) {
			noRoom = error;
		}
		expect(noRoom).toBeInstanceOf(NodeApiError);
		expect((noRoom as Error).message).toBe('alfaview did not return the room of the guest link.');
	});

	it('allRoomsDeniedError names both user permissions', () => {
		const error = allRoomsDeniedError(TEST_NODE, 'Searching');
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(
			'Searching all rooms needs the user permissions List Rooms and Room Admin. Choose a room instead.',
		);
		expect(allRoomsDeniedError(TEST_NODE, 'Watching').message).toMatch(/^Watching all rooms/);
	});
});
