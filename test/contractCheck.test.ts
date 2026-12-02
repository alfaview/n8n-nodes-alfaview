// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The spec contract check of the request fakes (test/helpers/requests.ts): it collects the
// problems of every request, also when the code under test catches the error of the answer, and
// the check after each test fails the test for them.
import type { IHttpRequestOptions } from 'n8n-workflow';
import {
	checkRequestContract,
	mockRequests,
	PRODUCTION_ORIGIN,
	takeContractProblems,
} from './helpers/requests';

/** Returns the options of a request as the node's apiRequest sends it. */
function options(path: string, extra: Partial<IHttpRequestOptions> = {}): IHttpRequestOptions {
	return {
		method: 'GET',
		url: `${PRODUCTION_ORIGIN}${path}`,
		json: true,
		returnFullResponse: true,
		timeout: 60000,
		disableFollowRedirect: true,
		...extra,
	};
}

describe('the contract check of the request fake', () => {
	it('collects a request that does not fit the spec, also when the code catches its error', async () => {
		const fake = mockRequests([
			{ method: 'GET', path: '/v2/no-such-path', respond: { status: 404, body: {} } },
		]);
		await expect(fake('alfaviewApi', options('/v2/no-such-path'))).rejects.toThrow();
		expect(takeContractProblems()).toEqual([
			'GET /v2/no-such-path does not fit the spec (no operation, operation): No path of the spec matches /v2/no-such-path.',
		]);
	});

	it('builds the query from qs and leaves Authorization to n8n', async () => {
		const fake = mockRequests([
			{
				method: 'GET',
				path: '/v2/rooms',
				qs: { limit: '51' },
				respond: { status: 200, body: { data: [] } },
			},
		]);
		await fake('alfaviewApi', options('/v2/rooms', { qs: { limit: '51' } }));
		expect(takeContractProblems()).toEqual([
			'GET /v2/rooms?limit=51 does not fit the spec (ListRooms, query): query parameter limit is 51, more than the maximum 50.',
		]);
	});

	it('checks nothing for an entry that gives a reason to skip the check', async () => {
		const fake = mockRequests([
			{
				method: 'GET',
				path: '/v2/no-such-path',
				respond: { status: 200, body: {} },
				contract: { skip: 'The path is invalid on purpose.' },
			},
		]);
		await fake('alfaviewApi', options('/v2/no-such-path'));
		expect(takeContractProblems()).toEqual([]);
	});

	it('refuses an entry that skips the check without a reason', () => {
		expect(() =>
			mockRequests([
				{
					method: 'GET',
					path: '/v2/users/me',
					respond: { status: 200, body: {} },
					contract: { skip: '' },
				},
			]),
		).toThrow(
			'The mock of GET /v2/users/me skips the contract check without a reason in contract.skip.',
		);
	});

	it('checks the request of a fake of its own, such as the login', () => {
		const login = options('/v2/auth/api-key', {
			method: 'POST',
			body: { companyId: 'company-1', clientId: 'n8n', key: 'secret' },
		});
		checkRequestContract(login, ['content-type']);
		expect(takeContractProblems()).toEqual([]);

		checkRequestContract({ ...login, headers: { Authorization: 'token-1' } }, ['content-type']);
		checkRequestContract({ ...login, body: { companyId: 'company-1' } }, ['content-type']);
		expect(takeContractProblems()).toEqual([
			'POST /v2/auth/api-key does not fit the spec (AuthenticateAPIKey, headers): The operation takes no Authorization header, but the request sends one.',
			'POST /v2/auth/api-key does not fit the spec (AuthenticateAPIKey, body): body lacks the required property clientId.',
			'POST /v2/auth/api-key does not fit the spec (AuthenticateAPIKey, body): body lacks the required property key.',
		]);
	});
});
