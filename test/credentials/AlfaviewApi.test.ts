// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The token exchange runs in preAuthentication with a fake of this.helpers.httpRequest, and the
// rest of the credential is checked as data.
import type {
	ICredentialDataDecryptedObject,
	IHttpRequestHelper,
	IHttpRequestOptions,
	INodeProperties,
} from 'n8n-workflow';
import accessTokenFixture from '../fixtures/core/access-token.json';
import problem401 from '../fixtures/core/problem-401.json';
import problem403 from '../fixtures/core/problem-403.json';
import problem422 from '../fixtures/core/problem-422.json';
import problem500 from '../fixtures/core/problem-500.json';
import { AlfaviewApi, PERSONAL_DATA_DESCRIPTION } from '../../credentials/AlfaviewApi.credentials';
import {
	PERSONAL_DATA_LABEL,
	readPersonalDataMode,
} from '../../nodes/Alfaview/shared/personalData';
import { checkRequestContract } from '../helpers/requests';

const CREDENTIALS = {
	companyId: 'company-1',
	clientId: 'n8n',
	apiKey: 'secret',
	accessToken: '',
};

type Answer = { statusCode: number; body: unknown } | Error;

/**
 * Calls preAuthentication with a fake httpRequest that gives `answer`. The fake checks the login
 * against the API spec. n8n adds Content-Type for the JSON body after the fake.
 */
function login(answer: Answer, credentials: ICredentialDataDecryptedObject = CREDENTIALS) {
	const httpRequest = jest.fn<Promise<unknown>, [IHttpRequestOptions]>(async (options) => {
		checkRequestContract(options, ['content-type']);
		if (answer instanceof Error) throw answer;
		return { ...answer, headers: {}, statusMessage: '' };
	});
	const helper = { helpers: { httpRequest } } as unknown as IHttpRequestHelper;
	const credential = new AlfaviewApi();
	const result = credential.preAuthentication.call(helper, credentials);
	return { httpRequest, result };
}

function property(name: string): INodeProperties {
	const found = new AlfaviewApi().properties.find((entry) => entry.name === name);
	if (found === undefined) throw new Error(`No property ${name}`);
	return found;
}

describe('credential definition', () => {
	const credential = new AlfaviewApi();

	it('names the credential and links the help page', () => {
		expect(credential.name).toBe('alfaviewApi');
		expect(credential.displayName).toBe('Alfaview API');
		expect(credential.documentationUrl).toBe(
			'https://support.alfaview.com/en/developers/request-your-api-credentials/',
		);
		expect(credential.icon).toEqual({
			light: 'file:../nodes/Alfaview/alfaview.svg',
			dark: 'file:../nodes/Alfaview/alfaview.dark.svg',
		});
	});

	it('has the three login fields, Personal data and the hidden expirable token', () => {
		expect(
			credential.properties.map((entry) => [
				entry.displayName,
				entry.name,
				entry.type,
				entry.required === true,
				entry.default,
			]),
		).toEqual([
			['Company ID', 'companyId', 'string', true, ''],
			['Client ID', 'clientId', 'string', true, ''],
			['API Key', 'apiKey', 'string', true, ''],
			['Personal data', 'personalData', 'options', false, 'include'],
			['Access Token', 'accessToken', 'hidden', false, ''],
		]);
		expect(property('apiKey').typeOptions).toEqual({ password: true });
		expect(property('accessToken').typeOptions).toEqual({ expirable: true, password: true });
		expect(property('companyId').typeOptions).toBeUndefined();
	});

	it('has no field Environment: the package knows one host only', () => {
		expect(credential.properties.map((entry) => entry.name)).not.toContain('environment');
		expect(credential.properties.map((entry) => entry.displayName)).not.toContain('Environment');
	});

	it('offers Include and Leave out for Personal data, with values that readPersonalDataMode reads', () => {
		const personalData = property('personalData');
		expect(personalData.displayName).toBe(PERSONAL_DATA_LABEL);
		expect(personalData.options).toEqual([
			{ name: 'Include', value: 'include' },
			{ name: 'Leave out', value: 'omit' },
		]);
		for (const option of personalData.options as { value: string }[]) {
			expect(readPersonalDataMode(option.value)).toEqual({ mode: option.value });
		}
		expect(readPersonalDataMode(personalData.default)).toEqual({ mode: 'include' });
	});

	it('says in the description of Personal data what Leave out removes and what stays', () => {
		expect(property('personalData').description).toBe(PERSONAL_DATA_DESCRIPTION);
		expect(PERSONAL_DATA_DESCRIPTION).toBe(
			'Include, the default, gives your workflows every value. Leave out empties names and email addresses, the title, city and initials of users, and meeting titles, agendas, welcome notes and origins. This applies to outputs and to the lists of the fields. A meeting room carries its meeting title, so its name is empty too. IDs, times, counts, other room names and join URLs stay. A change applies to every workflow of this credential. For new workflows without names, add a second credential with Leave out.',
		);
	});

	it('describes Company ID and API Key with their help texts', () => {
		expect(property('companyId').description).toBe(
			'Your alfaview company ID. See <a href="https://support.alfaview.com/en/developers/request-your-api-credentials/">Request your API credentials</a>.',
		);
		expect(property('apiKey').description).toMatch(
			/^Create the key for a dedicated alfaview user with the user permissions Room Admin and List Rooms\./,
		);
	});

	it('sends the raw token without Bearer', () => {
		expect(credential.authenticate).toEqual({
			type: 'generic',
			properties: { headers: { Authorization: '={{$credentials.accessToken}}' } },
		});
	});

	it('tests with GET /v2/users/me on the alfaview API, without redirects', () => {
		expect(credential.test).toEqual({
			request: {
				baseURL: 'https://apis.alfaview.com',
				url: '/v2/users/me',
				method: 'GET',
				disableFollowRedirect: true,
			},
		});
	});
});

describe('preAuthentication', () => {
	const accessToken = accessTokenFixture.accessToken;

	it('exchanges the trimmed credentials for an access token, with every request option', async () => {
		const { httpRequest, result } = login(
			{ statusCode: 200, body: { accessToken } },
			{ ...CREDENTIALS, companyId: ' company-1 ', clientId: 'n8n\n', apiKey: '  secret' },
		);
		expect(await result).toEqual({ accessToken });
		expect(httpRequest).toHaveBeenCalledTimes(1);
		expect(httpRequest.mock.calls[0][0]).toEqual({
			method: 'POST',
			url: 'https://apis.alfaview.com/v2/auth/api-key',
			body: { companyId: 'company-1', clientId: 'n8n', key: 'secret' },
			json: true,
			ignoreHttpStatusErrors: true,
			returnFullResponse: true,
			timeout: 60000,
			disableFollowRedirect: true,
		});
	});

	it.each([['production'], ['https://apis.example.com'], ['test system']])(
		'logs in on the alfaview API and ignores a stored Environment %p',
		async (environment) => {
			const { httpRequest, result } = login(
				{ statusCode: 200, body: { accessToken } },
				{ ...CREDENTIALS, environment },
			);
			expect(await result).toEqual({ accessToken });
			expect(httpRequest.mock.calls[0][0].url).toBe('https://apis.alfaview.com/v2/auth/api-key');
		},
	);

	it('sends empty texts for missing values instead of failing', async () => {
		const { httpRequest, result } = login({ statusCode: 401, body: problem401 }, {});
		await expect(result).rejects.toThrow();
		expect(httpRequest.mock.calls[0][0].body).toEqual({ companyId: '', clientId: '', key: '' });
		expect(httpRequest.mock.calls[0][0].url).toBe('https://apis.alfaview.com/v2/auth/api-key');
	});

	it.each([
		['no body', undefined],
		['no token', {}],
		['an empty token', { accessToken: '' }],
		['a token that is not text', { accessToken: 42 }],
		['a text body', 'ok'],
	])('fails when a 2xx answer has %s', async (_case, body) => {
		const { result } = login({ statusCode: 200, body });
		await expect(result).rejects.toThrow('alfaview did not return an access token.');
	});

	it('turns a 401 into a readable message about the three values', async () => {
		const { httpRequest, result } = login({ statusCode: 401, body: problem401 });
		await expect(result).rejects.toThrow(
			'alfaview rejected the Company ID, Client ID or API Key. Check the three values.',
		);
		expect(httpRequest).toHaveBeenCalledTimes(1);
	});

	it('turns a 403 into the inactive account message', async () => {
		const { result } = login({ statusCode: 403, body: problem403 });
		await expect(result).rejects.toThrow(
			'The alfaview account that owns this API key is not active.',
		);
	});

	it('maps other statuses with the API error texts', async () => {
		await expect(login({ statusCode: 500, body: problem500 }).result).rejects.toThrow(
			'alfaview had a temporary problem (HTTP 500). Try again later.',
		);
		await expect(login({ statusCode: 422, body: problem422 }).result).rejects.toThrow(
			'alfaview could not process the input: validation failed.',
		);
		await expect(login({ statusCode: 307, body: '' }).result).rejects.toThrow(
			'alfaview answered with HTTP 307: HTTP 307.',
		);
	});

	it('throws plain errors, so n8n does not log in a second time', async () => {
		const { result } = login({ statusCode: 401, body: problem401 });
		const error = await result.catch((thrown: unknown) => thrown);
		expect(error).toBeInstanceOf(Error);
		expect(error).not.toHaveProperty('response');
	});

	it('passes a network error through unchanged', async () => {
		const networkError = new Error('socket hang up');
		const { result } = login(networkError);
		await expect(result).rejects.toBe(networkError);
	});
});
