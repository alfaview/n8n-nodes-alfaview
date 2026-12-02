// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Each request goes through the fake of httpRequestWithAuthentication, which checks every option
// that n8n receives.
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem409 from '../fixtures/core/problem-409.json';
import problem422 from '../fixtures/core/problem-422.json';
import problem500 from '../fixtures/core/problem-500.json';
import { apiRequest, type ApiRequest } from '../../nodes/Alfaview/transport/request';
import { executeContext } from '../helpers/context';
import { createdGuestLinks } from '../helpers/links';
import type { ExpectedRequest } from '../helpers/requests';

function send(
	request: ApiRequest,
	expected: ExpectedRequest[],
	credentials?: Record<string, unknown>,
) {
	const ctx = executeContext({ requests: expected, credentials });
	return { ctx, result: apiRequest<unknown>(ctx, request) };
}

describe('apiRequest', () => {
	it('sends query parameters, drops undefined ones and returns the parsed body', async () => {
		const { result } = send(
			{
				method: 'GET',
				path: '/v2/rooms',
				qs: { roomTypes: 'room,department', limit: 50, pageToken: undefined },
			},
			[
				{
					method: 'GET',
					path: '/v2/rooms',
					qs: { roomTypes: 'room,department', limit: '50' },
					respond: { status: 200, body: { data: [] } },
				},
			],
		);
		expect(await result).toEqual({ status: 200, data: { data: [] } });
	});

	it('leaves the query out when every parameter is undefined', async () => {
		const { ctx, result } = send(
			{ method: 'GET', path: '/v2/meetings', qs: { from: undefined, to: undefined } },
			[{ method: 'GET', path: '/v2/meetings', respond: { status: 200, body: [] } }],
		);
		expect(await result).toEqual({ status: 200, data: [] });
		const options = ctx.helpers.httpRequestWithAuthentication.mock.calls[0][1];
		expect('qs' in options).toBe(false);
	});

	it('sends the body as JSON text with the JSON content type, and every request option', async () => {
		const body = {
			create: [
				{
					emailAddress: 'jane.doe@example.com',
					displayName: 'Jane Doe',
					locale: 'en-US',
					permissionGroupId: 'c0a8e7d2-4b1f-4e3a-9d6c-2f5b8a1e7c34',
					dialInAllowed: false,
					sendEmail: false,
				},
			],
			origin: 'n8n',
		};
		const created = createdGuestLinks();
		const { ctx, result } = send({ method: 'POST', path: '/v2/rooms/r1/guest-links', body }, [
			{
				method: 'POST',
				path: '/v2/rooms/r1/guest-links',
				body,
				respond: { status: 201, body: created },
			},
		]);
		expect(await result).toEqual({ status: 201, data: created });
		expect(ctx.helpers.httpRequestWithAuthentication.mock.calls[0]).toEqual([
			'alfaviewApi',
			{
				method: 'POST',
				url: 'https://apis.alfaview.com/v2/rooms/r1/guest-links',
				json: true,
				returnFullResponse: true,
				timeout: 60000,
				disableFollowRedirect: true,
				body: JSON.stringify(body),
				headers: { 'Content-Type': 'application/json' },
			},
		]);
	});

	it('sends an empty object, which n8n would drop as an object', async () => {
		const { ctx, result } = send({ method: 'POST', path: '/v2/rooms/r1/subrooms', body: {} }, [
			{ method: 'POST', path: '/v2/rooms/r1/subrooms', body: {}, respond: { status: 201 } },
		]);
		expect(await result).toEqual({ status: 201, data: undefined });
		expect(ctx.helpers.httpRequestWithAuthentication.mock.calls[0][1].body).toBe('{}');
	});

	it.each(['GET', 'DELETE'] as const)('sends no body and no headers for %s', async (method) => {
		const { ctx, result } = send({ method, path: '/v2/rooms/r1' }, [
			{ method, path: '/v2/rooms/r1', respond: { status: method === 'GET' ? 200 : 204 } },
		]);
		await result;
		const options = ctx.helpers.httpRequestWithAuthentication.mock.calls[0][1];
		expect(options.body).toBeUndefined();
		expect(options.headers).toBeUndefined();
		expect(options.timeout).toBe(60000);
		expect(options.disableFollowRedirect).toBe(true);
	});

	it('parses JSON that arrives as text', async () => {
		const { result } = send({ method: 'GET', path: '/v2/users/me' }, [
			{ method: 'GET', path: '/v2/users/me', respond: { status: 200, body: '{"id":"u1"}' } },
		]);
		expect(await result).toEqual({ status: 200, data: { id: 'u1' } });
	});

	it.each([
		['an empty text', ''],
		['a blank text', '  '],
		['null', null],
		['undefined', undefined],
	])('returns undefined data for %s', async (_case, body) => {
		const { result } = send(
			{ method: 'PATCH', path: '/v2/rooms/r1', body: { displayName: 'New' } },
			[
				{
					method: 'PATCH',
					path: '/v2/rooms/r1',
					body: { displayName: 'New' },
					respond: { status: 204, body },
				},
			],
		);
		expect(await result).toEqual({ status: 204, data: undefined });
	});

	it('keeps a body that is neither text nor an object', async () => {
		const { result } = send({ method: 'GET', path: '/v2/users/me' }, [
			{ method: 'GET', path: '/v2/users/me', respond: { status: 200, body: true } },
		]);
		expect(await result).toEqual({ status: 200, data: true });
	});

	it('fails with a NodeApiError when a success body is not JSON', async () => {
		const { result } = send({ method: 'GET', path: '/v2/users/me' }, [
			{
				method: 'GET',
				path: '/v2/users/me',
				respond: { status: 200, body: '<html>maintenance</html>' },
			},
		]);
		await expect(result).rejects.toBeInstanceOf(NodeApiError);
		await expect(result).rejects.toMatchObject({
			message: 'alfaview sent a response that is not JSON (HTTP 200).',
			httpCode: '200',
		});
	});

	it('maps an error answer to its message and status', async () => {
		const body = {
			create: [
				{
					emailAddress: 'jane',
					displayName: 'Jane Doe',
					locale: 'fr-FR',
					permissionGroupId: 'c0a8e7d2-4b1f-4e3a-9d6c-2f5b8a1e7c34',
					dialInAllowed: false,
					sendEmail: false,
				},
			],
		};
		const { result } = send({ method: 'POST', path: '/v2/rooms/r1/guest-links', body }, [
			{
				method: 'POST',
				path: '/v2/rooms/r1/guest-links',
				body,
				respond: { status: 422, body: problem422 },
				contract: {
					skip: "Invalid on purpose: the address and the locale are wrong, and the test maps alfaview's 422 for them.",
				},
			},
		]);
		await expect(result).rejects.toBeInstanceOf(NodeApiError);
		await expect(result).rejects.toMatchObject({
			httpCode: '422',
			message: expect.stringContaining(
				'create[0].emailAddress: expected string to be RFC 5322 email.',
			),
		});
	});

	it('gives a 302 the text of any other status: no request follows a redirect', async () => {
		const { result } = send({ method: 'GET', path: '/v2/users/me' }, [
			{ method: 'GET', path: '/v2/users/me', respond: { status: 302, body: '' } },
		]);
		await expect(result).rejects.toMatchObject({
			httpCode: '302',
			message: 'alfaview answered with HTTP 302: HTTP 302.',
		});
	});

	it('passes a network error through unchanged', async () => {
		const { result } = send({ method: 'GET', path: '/v2/users/me' }, [
			{ method: 'GET', path: '/v2/users/me', respond: { networkError: 'socket hang up' } },
		]);
		await expect(result).rejects.toBeInstanceOf(NodeApiError);
		await expect(result).rejects.toMatchObject({ message: 'socket hang up' });
	});

	describe('allowNotFound', () => {
		it('returns status 404 without data', async () => {
			const { result } = send({ method: 'GET', path: '/v2/guest-links/g1', allowNotFound: true }, [
				{ method: 'GET', path: '/v2/guest-links/g1', respond: { status: 404, body: problem404 } },
			]);
			expect(await result).toEqual({ status: 404, data: undefined });
		});

		it('still throws for other error statuses', async () => {
			const { result } = send({ method: 'GET', path: '/v2/guest-links/g1', allowNotFound: true }, [
				{ method: 'GET', path: '/v2/guest-links/g1', respond: { status: 403, body: problem403 } },
			]);
			await expect(result).rejects.toMatchObject({ httpCode: '403' });
		});

		it('returns the data of a successful answer', async () => {
			const { result } = send({ method: 'GET', path: '/v2/guest-links/g1', allowNotFound: true }, [
				{ method: 'GET', path: '/v2/guest-links/g1', respond: { status: 200, body: { id: 'g1' } } },
			]);
			expect(await result).toEqual({ status: 200, data: { id: 'g1' } });
		});
	});

	describe('allowStatuses', () => {
		const body = {
			participantId: 'u1',
			permissions: {
				admin: false,
				voice: true,
				video: true,
				promote: false,
				join: true,
				screen: true,
				vip: false,
				chat: true,
				upload: true,
			},
		};

		it('returns a listed error status to the caller', async () => {
			const { result } = send(
				{ method: 'POST', path: '/v2/rooms/r1/permissions', body, allowStatuses: [409, 500] },
				[
					{
						method: 'POST',
						path: '/v2/rooms/r1/permissions',
						body,
						respond: { status: 409, body: problem409 },
					},
				],
			);
			expect(await result).toEqual({ status: 409, data: undefined });
		});

		it('still throws for statuses that are not listed', async () => {
			const { result } = send(
				{ method: 'POST', path: '/v2/rooms/r1/permissions', body, allowStatuses: [409] },
				[
					{
						method: 'POST',
						path: '/v2/rooms/r1/permissions',
						body,
						respond: { status: 500, body: problem500 },
					},
				],
			);
			await expect(result).rejects.toMatchObject({
				httpCode: '500',
				message: 'alfaview had a temporary problem (HTTP 500). Try again later.',
			});
		});

		it('never returns a network error as a status', async () => {
			const { result } = send(
				{ method: 'GET', path: '/v2/users/me', allowStatuses: [500], allowNotFound: true },
				[{ method: 'GET', path: '/v2/users/me', respond: { networkError: 'ECONNRESET' } }],
			);
			await expect(result).rejects.toBeInstanceOf(NodeApiError);
		});
	});

	it.each([['production'], ['https://apis.example.com'], ['test system']])(
		'sends to the alfaview API and ignores a stored Environment %p',
		async (environment) => {
			const { result } = send(
				{ method: 'GET', path: '/v2/users/me' },
				[{ method: 'GET', path: '/v2/users/me', respond: { status: 200, body: { id: 'u1' } } }],
				{ environment },
			);
			expect(await result).toEqual({ status: 200, data: { id: 'u1' } });
		},
	);

	it('refuses a path outside /v2/ before any request', async () => {
		const { result } = send({ method: 'GET', path: '/users/me' }, []);
		await expect(result).rejects.toBeInstanceOf(NodeOperationError);
	});

	it('reads the credential of the node', async () => {
		const { ctx, result } = send({ method: 'GET', path: '/v2/users/me' }, [
			{ method: 'GET', path: '/v2/users/me', respond: { status: 200, body: { id: 'u1' } } },
		]);
		await result;
		expect(ctx.getCredentials).toHaveBeenCalledWith('alfaviewApi');
	});
});
