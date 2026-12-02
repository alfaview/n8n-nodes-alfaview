// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The n8n error classes of the node and the reading of the errors of
// `httpRequestWithAuthentication`.

import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem401 from '../fixtures/core/problem-401.json';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem409 from '../fixtures/core/problem-409.json';
import problem422 from '../fixtures/core/problem-422.json';
import problem500 from '../fixtures/core/problem-500.json';
import {
	apiErrorFrom,
	inputErrorWithoutPersonalData,
	InvalidInputError,
	nodeError,
	readBackCreated,
	requestErrorWithoutPersonalData,
	responseError,
	statusOf,
} from '../../nodes/Alfaview/transport/errors';
import { AxiosError, httpError, networkError, TEST_NODE } from '../helpers/requests';

const text = (body: unknown): string => JSON.stringify(body);
const GUEST_LINK_PATH = '/v2/guest-links/3f2a9c1e-7b4d-5e21-a3c4-14b7e9d0f6a2';

describe('statusOf', () => {
	it.each([
		['a NodeApiError of an HTTP answer', httpError(404, problem404), 404],
		['an httpCode number', { httpCode: 503 }, 503],
		['a network error', networkError('socket hang up'), undefined],
		['a code that is not a status', { httpCode: 'ECONNRESET' }, undefined],
		['a status below 100', { httpCode: '99' }, undefined],
		['a status above 599', { httpCode: '600' }, undefined],
		['no httpCode', new Error('plain'), undefined],
		['not an object', 'text', undefined],
	])('reads %s', (_case, error, expected) => {
		expect(statusOf(error)).toBe(expected);
	});
});

describe('apiErrorFrom', () => {
	it('builds a new NodeApiError with the mapped message, the status and the detail', () => {
		const error = apiErrorFrom(TEST_NODE, httpError(403, problem403), '/v2/rooms/r1');
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe(
			"The API key's user is not allowed to do this (missing room join permissions). Give that user the needed room or user permission.",
		);
		expect(error.httpCode).toBe('403');
		expect(error.description).toBe('missing room join permissions');
	});

	it('names the resource of the path in a 404', () => {
		const error = apiErrorFrom(TEST_NODE, httpError(404, problem404), GUEST_LINK_PATH);
		expect(error.message).toBe(
			"alfaview could not find the guest link. It was deleted, or the API key's user cannot see it.",
		);
		expect(error.httpCode).toBe('404');
	});

	it('reads a text body that is not JSON from the axios error', () => {
		const error = apiErrorFrom(TEST_NODE, httpError(400, '<html>oops</html>'), '/v2/rooms');
		expect(error.message).toBe('alfaview rejected the request: Bad Request.');
		expect(error.httpCode).toBe('400');
	});

	it('reads a text body that is JSON', () => {
		const error = apiErrorFrom(TEST_NODE, httpError(409, text(problem409)), '/v2/rooms/r1');
		expect(error.message).toBe('Permissions for this participant already exist.');
	});

	it('reads a text body that is JSON but not an object as a body without detail', () => {
		const error = apiErrorFrom(TEST_NODE, httpError(403, text('Access denied')), '/v2/rooms/r1');
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe(
			"The API key's user is not allowed to do this (Forbidden). Give that user the needed room or user permission.",
		);
		expect(error.httpCode).toBe('403');
		expect(error.description).toBeFalsy();
	});

	it('reads an error without a body', () => {
		const error = apiErrorFrom(TEST_NODE, httpError(502, undefined), '/v2/rooms');
		expect(error.message).toBe('alfaview had a temporary problem (HTTP 502). Try again later.');
		expect(error.httpCode).toBe('502');
	});

	it('reads an error with a status but neither context nor cause', () => {
		const error = apiErrorFrom(TEST_NODE, { httpCode: '500' }, '/v2/rooms');
		expect(error.message).toBe('alfaview had a temporary problem (HTTP 500). Try again later.');
	});

	it('returns an error without a status unchanged', () => {
		const original = networkError('socket hang up');
		expect(apiErrorFrom(TEST_NODE, original, '/v2/rooms')).toBe(original);
		expect(original.message).toBe('socket hang up');
	});

	it('wraps a plain error without a status', () => {
		const error = apiErrorFrom(TEST_NODE, new Error('timeout of 60000ms exceeded'), '/v2/rooms');
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe('timeout of 60000ms exceeded');
	});
});

describe('responseError', () => {
	it('builds a NodeApiError with the message and, when given, the status', () => {
		const withStatus = responseError(TEST_NODE, 'alfaview did not return the room.', 200);
		expect(withStatus).toBeInstanceOf(NodeApiError);
		expect(withStatus.message).toBe('alfaview did not return the room.');
		expect(withStatus.httpCode).toBe('200');

		const withoutStatus = responseError(TEST_NODE, 'alfaview did not return the room.');
		expect(withoutStatus.message).toBe('alfaview did not return the room.');
		expect(withoutStatus.httpCode).toBeNull();
	});
});

describe('inputErrorWithoutPersonalData', () => {
	it('names the field locations of a 422 without the texts of alfaview, also of a text body', () => {
		for (const body of [problem422, text(problem422)]) {
			const error = inputErrorWithoutPersonalData(TEST_NODE, httpError(422, body));
			expect(error).toBeInstanceOf(NodeApiError);
			expect(error.message).toBe(
				'alfaview could not process the input. Check create[0].emailAddress, create[0].locale. The reason from alfaview is hidden because Personal data is set to Leave out.',
			);
			expect(error.httpCode).toBe('422');
			expect(error.description).toBeFalsy();
		}
	});

	it('leaves out the sentence with the fields for a 422 without locations', () => {
		const error = inputErrorWithoutPersonalData(TEST_NODE, httpError(422, '<html>oops</html>'));
		expect(error.message).toBe(
			'alfaview could not process the input. The reason from alfaview is hidden because Personal data is set to Leave out.',
		);
	});
});

describe('requestErrorWithoutPersonalData', () => {
	it("keeps n8n's message, description, code and messages, and leaves out the cause", () => {
		const original = networkError('socket hang up');
		const error = requestErrorWithoutPersonalData(TEST_NODE, original);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).not.toBe(original);
		expect([error.message, error.description, error.httpCode, error.messages]).toEqual([
			original.message,
			original.description,
			original.httpCode,
			original.messages,
		]);
		expect(original.cause).toBeDefined();
		expect(error.cause).toBeUndefined();
	});
});

describe('readBackCreated', () => {
	it('returns what the read returns', async () => {
		expect(await readBackCreated(TEST_NODE, 'created', () => Promise.resolve('output'))).toBe(
			'output',
		);
	});

	it.each([
		['an HTTP error', httpError(503, problem500)],
		['a 401 after the refresh', httpError(401, problem401)],
		['a network error', networkError('socket hang up')],
		['a plain error', new Error('unexpected')],
	])('turns %s into the given message, so nobody retries the create', async (_name, cause) => {
		const promise = readBackCreated(TEST_NODE, 'The room was created.', () =>
			Promise.reject(cause),
		);
		await expect(promise).rejects.toBeInstanceOf(NodeApiError);
		await expect(promise).rejects.toMatchObject({ message: 'The room was created.' });
	});
});

describe('nodeError', () => {
	it('keeps a NodeApiError and adds the item index when it has none', () => {
		const error = httpError(404, problem404);
		expect(nodeError(TEST_NODE, error, 2)).toBe(error);
		expect(error.context.itemIndex).toBe(2);
	});

	it('keeps an item index that is already set', () => {
		const error = new NodeOperationError(TEST_NODE, 'bad', { itemIndex: 1 });
		expect(nodeError(TEST_NODE, error, 3)).toBe(error);
		expect(error.context.itemIndex).toBe(1);
	});

	it('adds no item index for a poll', () => {
		const error = httpError(500, problem500);
		expect(nodeError(TEST_NODE, error)).toBe(error);
		expect(error.context.itemIndex).toBeUndefined();
	});

	it('turns an input error into a NodeOperationError with the same text', () => {
		const cause = new InvalidInputError('Room is required.');
		const error = nodeError(TEST_NODE, cause, 0);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(cause.message);
		expect(error.context.itemIndex).toBe(0);
	});

	it('wraps any other error in a NodeOperationError', () => {
		const error = nodeError(TEST_NODE, new TypeError('broken'), 4);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('broken');
		expect(error.context.itemIndex).toBe(4);
	});

	it('keeps the axios error name the fake depends on', () => {
		expect(new AxiosError('x').constructor.name).toBe('AxiosError');
	});
});
