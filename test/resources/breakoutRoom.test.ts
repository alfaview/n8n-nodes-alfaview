// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The API calls a breakout room a subroom, so the paths, the fixture and the ID constants keep that
// name.
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem401 from '../fixtures/core/problem-401.json';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem500 from '../fixtures/core/problem-500.json';
import subroomsFixture from '../fixtures/rooms/subrooms.json';
import {
	SUBROOM_NAME_TOO_LONG_MESSAGE,
	subroomNotFoundMessage,
} from '../../nodes/Alfaview/resources/breakoutRoom';
import { fixture } from '../helpers/fixtures';
import { ROOM_ID } from '../helpers/links';
import { errorOf, locator, runNode } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';

const NEW_ID = '4e5f6a7b-8c9d-5e0f-9a1b-2c3d4e5f6a7b';
const SUBROOM_ID = '2d4f6a8c-1e3b-5d7f-9a0c-2e4f6a8c0e11';
/** A breakout room of another room: alfaview answers its DELETE in this room with 204. */
const OTHER_SUBROOM_ID = '9c8b7a6d-5e4f-5a3b-8c2d-1e0f9a8b7c6d';
const SUBROOMS_PATH = `/v2/rooms/${ROOM_ID}/subrooms`;
const SUBROOM_PATH = `${SUBROOMS_PATH}/${SUBROOM_ID}`;

const run = (
	operation: string,
	parameters: Record<string, unknown>,
	requests: ExpectedRequest[] = [],
) => runNode({ parameters: { resource: 'breakoutRoom', operation, ...parameters }, requests });

const subroomList = (
	respond: ExpectedRequest['respond'] = { status: 200, body: fixture(subroomsFixture) },
): ExpectedRequest => ({ method: 'GET', path: SUBROOMS_PATH, respond });

describe('Breakout Room > Create', () => {
	const create = (parameters: Record<string, unknown>, requests: ExpectedRequest[] = []) =>
		run('create', { roomId: locator(ROOM_ID), ...parameters }, requests);

	const post = (body: object): ExpectedRequest => ({
		method: 'POST',
		path: SUBROOMS_PATH,
		body,
		respond: { status: 201, body: { id: NEW_ID } },
	});

	it('creates the breakout room, then picks it from the breakout rooms of the room', async () => {
		expect(
			await create({ displayName: ' Breakout 2 ' }, [
				post({ displayName: 'Breakout 2' }),
				subroomList(),
			]),
		).toEqual([{ id: NEW_ID, roomId: ROOM_ID, displayName: 'Breakout 2', sort: 2 }]);
	});

	it('sends an empty body without a name and outputs the name alfaview reports', async () => {
		expect(
			await create({ displayName: '' }, [
				post({}),
				subroomList({ status: 200, body: [{ id: NEW_ID, sort: 7 }] }),
			]),
		).toEqual([{ id: NEW_ID, roomId: ROOM_ID, displayName: null, sort: 7 }]);
	});

	it.each([
		['a list without the new breakout room', { status: 200, body: 'null' }],
		['503', { status: 503, body: problem500 }],
		['401', { status: 401, body: problem401 }],
		['429', { status: 429, body: '' }],
		['a network error', { networkError: 'socket hang up' }],
	] as [string, ExpectedRequest['respond']][])(
		'still succeeds after %s, so the execution is not retried',
		async (_case, respond) => {
			expect(
				await create({ displayName: 'Breakout 3' }, [
					post({ displayName: 'Breakout 3' }),
					subroomList(respond),
				]),
			).toEqual([{ id: NEW_ID, roomId: ROOM_ID, displayName: 'Breakout 3', sort: null }]);
		},
	);

	it('names the room when alfaview cannot find it', async () => {
		const error = await errorOf(
			create({}, [
				{
					method: 'POST',
					path: SUBROOMS_PATH,
					body: {},
					respond: { status: 404, body: problem404 },
				},
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the room. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});

	it.each([
		['an empty ID', { status: 201, body: { id: '' } }],
		['an empty body', { status: 201 }],
	])('fails when alfaview returns %s', async (_case, respond) => {
		const error = await errorOf(
			create({}, [{ method: 'POST', path: SUBROOMS_PATH, body: {}, respond }]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe('alfaview did not return the ID of the new breakout room.');
	});

	it('sends a number from an expression as the name', async () => {
		expect(
			await create({ displayName: 5 }, [
				post({ displayName: '5' }),
				subroomList({ status: 200, body: [] }),
			]),
		).toEqual([{ id: NEW_ID, roomId: ROOM_ID, displayName: '5', sort: null }]);
	});

	it('accepts a name of exactly 32 bytes', async () => {
		const name = 'a'.repeat(32);
		const [output] = await create({ displayName: name }, [
			post({ displayName: name }),
			subroomList({ status: 200, body: [{ id: NEW_ID, sort: 1, displayName: name }] }),
		]);
		expect(output.displayName).toBe(name);
	});

	// alfaview refuses a longer name with 422. It counts the length in bytes.
	it.each([
		['33 letters without accents', 'a'.repeat(33)],
		['17 letters with accents (34 bytes)', 'é'.repeat(17)],
		['8 emoji (32 bytes) and one letter', `${'\u{1F600}'.repeat(8)}a`],
	])('refuses %s before any request, as Update does', async (_case, displayName) => {
		const error = await errorOf(create({ displayName }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(SUBROOM_NAME_TOO_LONG_MESSAGE);
	});

	it.each([
		[{ roomId: locator('') }, 'Room is required.'],
		[{ displayName: {} }, 'Breakout Room Name must be text.'],
	])('checks %p before any request', async (parameters, message) => {
		const error = await errorOf(create(parameters));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});
});

describe('Breakout Room > Delete', () => {
	const remove = (parameters: Record<string, unknown>, requests: ExpectedRequest[] = []) =>
		run('delete', { roomId: locator(ROOM_ID), subroomId: SUBROOM_ID, ...parameters }, requests);

	it('reads the breakout rooms of the room, then deletes the listed one', async () => {
		expect(
			await remove({}, [
				subroomList(),
				{ method: 'DELETE', path: SUBROOM_PATH, respond: { status: 204 } },
			]),
		).toEqual([{ id: SUBROOM_ID, roomId: ROOM_ID, deleted: true }]);
	});

	it('sends uppercase room and breakout room IDs in lowercase and outputs the listed ID', async () => {
		expect(
			await remove(
				{ roomId: locator(ROOM_ID.toUpperCase(), 'id'), subroomId: SUBROOM_ID.toUpperCase() },
				[subroomList(), { method: 'DELETE', path: SUBROOM_PATH, respond: { status: 204 } }],
			),
		).toEqual([{ id: SUBROOM_ID, roomId: ROOM_ID.toUpperCase(), deleted: true }]);
	});

	it.each([
		['an unknown breakout room ID', 'not-a-breakout-room'],
		['a breakout room ID of another room', OTHER_SUBROOM_ID],
	])(
		'fails without a DELETE for %s, because alfaview would answer 204',
		async (_case, subroomId) => {
			const error = await errorOf(remove({ subroomId }, [subroomList()]));
			expect(error).toBeInstanceOf(NodeApiError);
			expect(error).toMatchObject({ message: subroomNotFoundMessage(subroomId), httpCode: '404' });
		},
	);

	it('fails a retry after a successful delete in the same way', async () => {
		const error = await errorOf(remove({}, [subroomList({ status: 200, body: 'null' })]));
		expect(error.message).toBe(
			`alfaview could not find the breakout room ${SUBROOM_ID} in this room, so this operation deleted nothing.`,
		);
	});

	it('names the room when alfaview cannot find it', async () => {
		const error = await errorOf(remove({}, [subroomList({ status: 404, body: problem404 })]));
		expect(error).toMatchObject({
			message:
				"alfaview could not find the room. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});

	it('shows a missing permission for the delete', async () => {
		const error = await errorOf(
			remove({}, [
				subroomList(),
				{ method: 'DELETE', path: SUBROOM_PATH, respond: { status: 403, body: problem403 } },
			]),
		);
		expect(error).toMatchObject({ httpCode: '403' });
	});

	it('fails when the breakout room list is not a list', async () => {
		const error = await errorOf(
			remove({}, [subroomList({ status: 200, body: { id: SUBROOM_ID } })]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe('alfaview sent an unexpected breakout room response.');
	});

	it.each([
		[{ roomId: locator('') }, 'Room is required.'],
		[{ subroomId: '' }, 'Breakout Room is required.'],
	])('requires %p before any request', async (parameters, message) => {
		const error = await errorOf(remove(parameters));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});
});

describe('Breakout Room > Update', () => {
	const update = (parameters: Record<string, unknown>, requests: ExpectedRequest[] = []) =>
		run(
			'update',
			{ roomId: locator(ROOM_ID), subroomId: SUBROOM_ID, displayName: 'Breakout 1', ...parameters },
			requests,
		);

	const rename = (displayName: string): ExpectedRequest => ({
		method: 'PATCH',
		path: SUBROOM_PATH,
		body: { displayName },
		respond: { status: 204 },
	});

	it('sends only the trimmed name, then reads it from the breakout rooms of the room', async () => {
		expect(
			await update({ displayName: ' Beratung ' }, [
				rename('Beratung'),
				subroomList({
					status: 200,
					body: [
						{ id: SUBROOM_ID, sort: 1, displayName: 'Beratung' },
						{ id: NEW_ID, sort: 2, displayName: 'Breakout 2' },
					],
				}),
			]),
		).toEqual([{ id: SUBROOM_ID, roomId: ROOM_ID, displayName: 'Beratung', sort: 1 }]);
	});

	it('outputs the input name with no sort order when the list does not show the breakout room', async () => {
		expect(
			await update({ displayName: 'Beratung' }, [
				rename('Beratung'),
				subroomList({ status: 200, body: 'null' }),
			]),
		).toEqual([{ id: SUBROOM_ID, roomId: ROOM_ID, displayName: 'Beratung', sort: null }]);
	});

	it('sends uppercase room and breakout room IDs in lowercase and outputs the listed ID', async () => {
		expect(
			await update(
				{ roomId: locator(ROOM_ID.toUpperCase(), 'id'), subroomId: SUBROOM_ID.toUpperCase() },
				[rename('Breakout 1'), subroomList()],
			),
		).toEqual([
			{ id: SUBROOM_ID, roomId: ROOM_ID.toUpperCase(), displayName: 'Breakout 1', sort: 1 },
		]);
	});

	it('accepts a name of exactly 32 bytes', async () => {
		const name = 'a'.repeat(32);
		const [output] = await update({ displayName: name }, [
			rename(name),
			subroomList({ status: 200, body: [{ id: SUBROOM_ID, sort: 1, displayName: name }] }),
		]);
		expect(output.displayName).toBe(name);
	});

	it.each([
		['33 letters without accents', 'a'.repeat(33)],
		['17 letters with accents (34 bytes)', 'é'.repeat(17)],
		['8 emoji (32 bytes) and one letter', `${'\u{1F600}'.repeat(8)}a`],
	])('refuses %s before any request', async (_case, displayName) => {
		const error = await errorOf(update({ displayName }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(SUBROOM_NAME_TOO_LONG_MESSAGE);
		expect(SUBROOM_NAME_TOO_LONG_MESSAGE).toBe(
			'Breakout Room Name can have at most 32 bytes (32 letters without accents).',
		);
	});

	it.each([
		[{ roomId: locator('  '), subroomId: '', displayName: '' }, 'Room is required.'],
		[{ subroomId: '  ', displayName: '' }, 'Breakout Room is required.'],
		[{ displayName: '  ' }, 'Breakout Room Name is required.'],
	])('checks %p in order, before any request', async (parameters, message) => {
		const error = await errorOf(update(parameters));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it('names the breakout room when alfaview cannot find it', async () => {
		const error = await errorOf(
			update({}, [
				{
					method: 'PATCH',
					path: SUBROOM_PATH,
					body: { displayName: 'Breakout 1' },
					respond: { status: 404, body: problem404 },
				},
			]),
		);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the breakout room. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});

	it('fails normally when the list after the rename fails, because a retry is safe', async () => {
		const error = await errorOf(
			update({}, [rename('Breakout 1'), subroomList({ status: 503, body: problem500 })]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message: 'alfaview had a temporary problem (HTTP 503). Try again later.',
			httpCode: '503',
		});
	});
});
