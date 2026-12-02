// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem500 from '../fixtures/core/problem-500.json';
import featuresFixture from '../fixtures/rooms/features.json';
import { FEATURE_KEYS } from '../../nodes/Alfaview/domain/rooms';
import { fixture } from '../helpers/fixtures';
import { ROOM_ID } from '../helpers/links';
import { errorOf, locator, runNode } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';

const FEATURES_PATH = `/v2/rooms/${ROOM_ID}/features`;

const features = () => fixture(featuresFixture) as Record<string, string>;
const defaults = () => Object.fromEntries(FEATURE_KEYS.map((key) => [key, 'default']));

const run = (
	operation: string,
	parameters: Record<string, unknown>,
	requests: ExpectedRequest[] = [],
) =>
	runNode({
		parameters: { resource: 'roomFeature', operation, roomId: locator(ROOM_ID), ...parameters },
		requests,
	});

const featureRead = (
	respond: ExpectedRequest['respond'] = { status: 200, body: features() },
): ExpectedRequest => ({ method: 'GET', path: FEATURES_PATH, respond });

describe('Room Feature > Update', () => {
	const patch = (body: object): ExpectedRequest => ({
		method: 'PATCH',
		path: FEATURES_PATH,
		body,
		respond: { status: 204 },
	});

	it('sends only the set features, then reads all features back', async () => {
		const output = await run(
			'update',
			{
				updateFields: {
					sixteenByNineVideos: 'enabled',
					blockWebclient: 'disabled',
					raiseHands: 'default',
					liveStreaming: '',
				},
			},
			[
				patch({
					sixteenByNineVideos: 'enabled',
					blockWebclient: 'disabled',
					raiseHands: 'default',
				}),
				featureRead(),
			],
		);
		expect(output).toEqual([{ roomId: ROOM_ID, ...features() }]);
		expect(Object.keys(output[0])).toEqual(['roomId', ...FEATURE_KEYS]);
	});

	it('accepts the labels On and Off and any case, as an expression can give', async () => {
		await run(
			'update',
			{ updateFields: { raiseHands: 'On', localRecording: 'OFF', examScreenshare: 'Default' } },
			[
				patch({ raiseHands: 'enabled', localRecording: 'disabled', examScreenshare: 'default' }),
				featureRead(),
			],
		);
	});

	it('refuses a value that is not On, Off or Default, naming the field, before any request', async () => {
		const error = await errorOf(run('update', { updateFields: { blockWebclient: 'maybe' } }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('Hide Browser Join Button must be On, Off or Default.');
	});

	it.each([[{}], [{ raiseHands: ' ' }]])(
		'refuses the Update Fields %p before any request',
		async (updateFields) => {
			const error = await errorOf(run('update', { updateFields }));
			expect(error.message).toBe('Choose at least one feature to change.');
		},
	);

	it('requires a room before any request', async () => {
		const error = await errorOf(
			run('update', { roomId: locator(''), updateFields: { raiseHands: 'enabled' } }),
		);
		expect(error.message).toBe('Room is required.');
	});

	it('shows the alfaview error', async () => {
		const error = await errorOf(
			run('update', { updateFields: { raiseHands: 'enabled' } }, [
				{
					method: 'PATCH',
					path: FEATURES_PATH,
					body: { raiseHands: 'enabled' },
					respond: { status: 403, body: problem403 },
				},
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ httpCode: '403' });
	});
});

describe('Room Feature > Reset', () => {
	const reset: ExpectedRequest = {
		method: 'DELETE',
		path: FEATURES_PATH,
		respond: { status: 204 },
	};

	it('deletes the room features, then reads every feature back', async () => {
		expect(await run('reset', {}, [reset, featureRead({ status: 200, body: defaults() })])).toEqual(
			[{ roomId: ROOM_ID, ...defaults() }],
		);
	});

	it('outputs what alfaview reads back, with null for a missing feature', async () => {
		const rest = features();
		delete rest.raiseHands;
		expect(await run('reset', {}, [reset, featureRead({ status: 200, body: rest })])).toEqual([
			{ roomId: ROOM_ID, ...rest, raiseHands: null },
		]);
	});

	it('sends an uppercase room ID in lowercase', async () => {
		const [output] = await run('reset', { roomId: locator(ROOM_ID.toUpperCase(), 'id') }, [
			reset,
			featureRead({ status: 200, body: defaults() }),
		]);
		expect(output.roomId).toBe(ROOM_ID.toUpperCase());
	});

	it('names the room when alfaview cannot find it', async () => {
		const error = await errorOf(
			run('reset', {}, [{ ...reset, respond: { status: 404, body: problem404 } }]),
		);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the room. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});

	it('fails normally when the read after the reset fails, because a retry is safe', async () => {
		const error = await errorOf(
			run('reset', {}, [reset, featureRead({ status: 503, body: problem500 })]),
		);
		expect(error).toMatchObject({ httpCode: '503' });
	});

	it('requires a room before any request', async () => {
		expect((await errorOf(run('reset', { roomId: locator('') }))).message).toBe(
			'Room is required.',
		);
	});
});
