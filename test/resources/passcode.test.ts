// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem500 from '../fixtures/core/problem-500.json';
import passcodeFixture from '../fixtures/rooms/passcode.json';
import {
	passcodeNotReturnedMessage,
	ROOM_NOT_FOUND_MESSAGE,
} from '../../nodes/Alfaview/resources/passcode';
import { executeContext } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import { ROOM_ID, ROOM_NAME, roomRequest } from '../helpers/links';
import { errorOf, execute, locator, runNode } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';

const PASSCODE_PATH = `/v2/rooms/${ROOM_ID}/passcode`;

/** The Passcode output of the passcode fixture. */
const PASSCODE_OUTPUT = {
	roomId: ROOM_ID,
	roomName: ROOM_NAME,
	passcode: 'Kx7#mQ2p',
	passcodeRequired: true,
};

const run = (
	operation: string,
	parameters: Record<string, unknown>,
	requests: ExpectedRequest[] = [],
) =>
	runNode({
		parameters: { resource: 'passcode', operation, roomId: locator(ROOM_ID), ...parameters },
		requests,
	});

const passcodeRequest = (
	method: 'GET' | 'POST',
	respond: ExpectedRequest['respond'] = { status: 200, body: fixture(passcodeFixture) },
): ExpectedRequest => ({ method, path: PASSCODE_PATH, respond });

const roomNameFails = (status: number, body: unknown): ExpectedRequest => ({
	method: 'GET',
	path: `/v2/rooms/${ROOM_ID}`,
	respond: { status, body },
});

describe('Passcode > Get', () => {
	it('reads the passcode, then the room name', async () => {
		const output = await run('get', {}, [passcodeRequest('GET'), roomRequest()]);
		expect(output).toEqual([PASSCODE_OUTPUT]);
		expect(Object.keys(output[0])).toEqual(['roomId', 'roomName', 'passcode', 'passcodeRequired']);
	});

	it('sends an uppercase room ID in lowercase and outputs the Room input', async () => {
		expect(
			await run('get', { roomId: locator(` ${ROOM_ID.toUpperCase()} `, 'id') }, [
				passcodeRequest('GET', { status: 200, body: { passcode: 'Ab3$Cd4%', required: false } }),
				roomRequest(),
			]),
		).toEqual([
			{
				...PASSCODE_OUTPUT,
				roomId: ROOM_ID.toUpperCase(),
				passcode: 'Ab3$Cd4%',
				passcodeRequired: false,
			},
		]);
	});

	it("fails with the not-found error when alfaview answers 404, for a room that it does not find or that the API key's user cannot see", async () => {
		const error = await errorOf(
			run('get', {}, [passcodeRequest('GET', { status: 404, body: problem404 })]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ message: ROOM_NOT_FOUND_MESSAGE, httpCode: '404' });
		expect(ROOM_NOT_FOUND_MESSAGE).toBe(
			'alfaview could not find the room. It was deleted, or this credential cannot see it.',
		);
	});

	it('gives no item and reads no room name for a room without a passcode, which alfaview answers with 200 and an empty passcode', async () => {
		expect(
			await run('get', {}, [
				passcodeRequest('GET', { status: 200, body: { passcode: '', required: false } }),
			]),
		).toEqual([]);
	});

	it('gives no item when the answer has no passcode', async () => {
		expect(
			await run('get', {}, [
				passcodeRequest('GET', { status: 200, body: { passcode: '', required: true } }),
			]),
		).toEqual([]);
	});

	it('gives a null room name when the room read fails', async () => {
		expect(await run('get', {}, [passcodeRequest('GET'), roomNameFails(503, problem500)])).toEqual([
			{ ...PASSCODE_OUTPUT, roomName: null },
		]);
	});

	it('reads the room name once for several items of the same room', async () => {
		const ctx = executeContext({
			items: [{}, {}],
			parameters: { resource: 'passcode', operation: 'get', roomId: locator(ROOM_ID) },
			requests: [passcodeRequest('GET'), roomRequest(), passcodeRequest('GET')],
		});
		const items = await execute(ctx);
		expect(items.map((item) => item.json.roomName)).toEqual([ROOM_NAME, ROOM_NAME]);
	});

	it('shows a missing permission', async () => {
		const error = await errorOf(
			run('get', {}, [passcodeRequest('GET', { status: 403, body: problem403 })]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ httpCode: '403' });
	});

	it('requires a room before any request', async () => {
		const error = await errorOf(run('get', { roomId: locator('') }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('Room is required.');
	});
});

describe('Passcode > Regenerate', () => {
	it('posts without a body, then reads the room name', async () => {
		expect(await run('regenerate', {}, [passcodeRequest('POST'), roomRequest()])).toEqual([
			PASSCODE_OUTPUT,
		]);
	});

	it.each([
		['an empty passcode', { passcode: '', required: true }],
		['no passcode', { required: true }],
		['no body', ''],
	])('fails and points to Passcode > Get when alfaview returns %s', async (_case, body) => {
		const error = await errorOf(
			run('regenerate', {}, [passcodeRequest('POST', { status: 200, body })]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe(passcodeNotReturnedMessage(ROOM_ID));
		expect(error.message).toBe(
			`alfaview made a new passcode for the room ${ROOM_ID}, but did not return it. Use Passcode > Get to read it.`,
		);
	});

	it('gives a null room name when the room read fails, because the passcode is already new', async () => {
		expect(
			await run('regenerate', {}, [passcodeRequest('POST'), roomNameFails(404, problem404)]),
		).toEqual([{ ...PASSCODE_OUTPUT, roomName: null }]);
	});

	it('names the room when alfaview cannot find it', async () => {
		const error = await errorOf(
			run('regenerate', {}, [passcodeRequest('POST', { status: 404, body: problem404 })]),
		);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the room. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});

	it('requires a room before any request', async () => {
		expect((await errorOf(run('regenerate', { roomId: locator('') }))).message).toBe(
			'Room is required.',
		);
	});
});
