// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The options of the dropdown fields: their requests, labels and order.
import { NodeApiError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import languagesFixture from '../fixtures/rooms/languages.json';
import roomTypesFixture from '../fixtures/rooms/room-types.json';
import subroomsFixture from '../fixtures/rooms/subrooms.json';
import { loadOptions } from '../../nodes/Alfaview/methods/loadOptions';
import { loadOptionsContext } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import { permissionGroupsRequest, ROOM_ID } from '../helpers/links';
import { errorOf, locator } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';

const SUBROOMS_PATH = `/v2/rooms/${ROOM_ID}/subrooms`;

const request = (path: string, body: unknown, status = 200): ExpectedRequest => ({
	method: 'GET',
	path,
	respond: { status, body },
});

describe('getPermissionGroups', () => {
	it('lists the groups in the order of the company', async () => {
		const ctx = loadOptionsContext({ requests: [permissionGroupsRequest()] });
		const options = await loadOptions.getPermissionGroups.call(ctx);
		expect(options.map((option) => option.name)).toEqual([
			'Admin',
			'Moderator',
			'Participant',
			'Spectator',
			'Guest',
		]);
		expect(options[4]).toEqual({ name: 'Guest', value: 'd2b3c4d5-e6f7-5081-9a2b-c3d4e5f6a7b8' });
	});
});

describe('getBreakoutRooms', () => {
	const subrooms = (roomId: unknown, requests: ExpectedRequest[] = []) =>
		loadOptions.getBreakoutRooms.call(
			loadOptionsContext({ currentParameters: { roomId }, requests }),
		);

	it('lists the breakout rooms of the chosen room by sort order, labeled by name', async () => {
		expect(
			await subrooms(locator(ROOM_ID), [request(SUBROOMS_PATH, fixture(subroomsFixture))]),
		).toEqual([
			{ name: 'Breakout 1', value: '2d4f6a8c-1e3b-5d7f-9a0c-2e4f6a8c0e11' },
			{ name: 'Breakout 2', value: '4e5f6a7b-8c9d-5e0f-9a1b-2c3d4e5f6a7b' },
		]);
	});

	it('sorts equal sort orders by ID, labels a nameless breakout room by its ID, and skips entries without an ID', async () => {
		expect(
			await subrooms(locator(ROOM_ID), [
				request(SUBROOMS_PATH, [
					{ id: 'b-2', sort: 1, displayName: 'Group B' },
					{ id: 'a-9', sort: 1, displayName: '  ' },
					{ id: 'c-1', displayName: 'No sort' },
					{ sort: 0, displayName: 'No ID' },
				]),
			]),
		).toEqual([
			{ name: 'a-9', value: 'a-9' },
			{ name: 'Group B', value: 'b-2' },
			{ name: 'No sort', value: 'c-1' },
		]);
	});

	it('reads the breakout rooms of an uppercase room ID of the ID mode with the lowercase path', async () => {
		expect(
			await subrooms(locator(ROOM_ID.toUpperCase(), 'id'), [request(SUBROOMS_PATH, 'null')]),
		).toEqual([]);
	});

	it('gives no options and sends no request when no room is chosen', async () => {
		expect(await subrooms(undefined)).toEqual([]);
		expect(await subrooms(locator('  '))).toEqual([]);
	});

	it('shows alfaview errors for a chosen room', async () => {
		const error = await errorOf(
			subrooms(locator(ROOM_ID), [request(SUBROOMS_PATH, problem404, 404)]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ httpCode: '404' });
	});
});

describe('getSpokenLanguages and getTranslationLanguages', () => {
	const languagesRequest = () => request('/v2/languages', fixture(languagesFixture));

	it('lists each spoken language once, labeled with its name and code, sorted by label', async () => {
		const ctx = loadOptionsContext({ requests: [languagesRequest()] });
		expect(await loadOptions.getSpokenLanguages.call(ctx)).toEqual([
			{ name: 'American English, en-US', value: 'en-US' },
			{ name: 'European Spanish, es-ES', value: 'es-ES' },
			{ name: 'French (France), fr-FR', value: 'fr-FR' },
			{ name: 'German (Germany), de-DE', value: 'de-DE' },
			{ name: 'Italian (Italy), it-IT', value: 'it-IT' },
		]);
	});

	it('lists every target language of any spoken language once', async () => {
		const ctx = loadOptionsContext({ requests: [languagesRequest()] });
		expect(await loadOptions.getTranslationLanguages.call(ctx)).toEqual([
			{ name: 'American English, en-US', value: 'en-US' },
			{ name: 'European Spanish, es-ES', value: 'es-ES' },
			{ name: 'French (France), fr-FR', value: 'fr-FR' },
			{ name: 'German (Germany), de-DE', value: 'de-DE' },
			{ name: 'Japanese (Japan), ja-JP', value: 'ja-JP' },
		]);
	});
});

describe('getPlanRoomTypes', () => {
	const roomTypes = (body: unknown, status = 200) =>
		loadOptions.getPlanRoomTypes.call(
			loadOptionsContext({ requests: [request('/v2/room-types', body, status)] }),
		);

	it('lists the named room types of the plan, smallest first, with the counts at load time', async () => {
		// The nameless entry counts the rooms that fit no room type, and the list leaves it out.
		expect(await roomTypes(fixture(roomTypesFixture))).toEqual([
			{
				name: 'Advisory (10 active and 0 spectator participants, 4 of 10 rooms used when loaded)',
				value: 'Advisory',
			},
			{
				name: 'Webinar (50 active and 450 spectator participants, 2 of 2 rooms used when loaded)',
				value: 'Webinar',
			},
		]);
	});

	it('sorts by active participants, then spectators, then name, and shows a missing number as ?', async () => {
		const options = await roomTypes([
			{ name: 'Large', maxSpectatorOnlyParticipants: 0, total: 1, used: 0 },
			{
				name: 'b-Small',
				maxActiveParticipants: 5,
				maxSpectatorOnlyParticipants: 10,
				total: 1,
				used: 0,
			},
			{
				name: 'A-Small',
				maxActiveParticipants: 5,
				maxSpectatorOnlyParticipants: 10,
				total: 1,
				used: 0,
			},
			{
				name: 'Tiny',
				maxActiveParticipants: 5,
				maxSpectatorOnlyParticipants: 0,
				total: 3,
				used: 1,
			},
			{ name: '  ', maxActiveParticipants: 1, maxSpectatorOnlyParticipants: 0, total: 0, used: 1 },
		]);
		expect(options.map((option) => option.value)).toEqual(['Tiny', 'A-Small', 'b-Small', 'Large']);
		expect(options[3].name).toBe(
			'Large (? active and 0 spectator participants, 0 of 1 rooms used when loaded)',
		);
	});

	it('gives no options for null and shows alfaview errors', async () => {
		expect(await roomTypes('null')).toEqual([]);
		const error = await errorOf(roomTypes(problem403, 403));
		expect(error).toMatchObject({ httpCode: '403' });
	});
});
