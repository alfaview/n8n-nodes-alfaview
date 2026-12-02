// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The credential of the alfaview API: the login with an API key, and the Personal data option.
import type {
	IAuthenticateGeneric,
	ICredentialDataDecryptedObject,
	ICredentialTestRequest,
	ICredentialType,
	IDataObject,
	IHttpRequestHelper,
	INodeProperties,
	Icon,
} from 'n8n-workflow';
import { apiBaseUrl, apiUrl, REQUEST_TIMEOUT_MS } from '../nodes/Alfaview/transport/config';
import {
	describeApiError,
	INACTIVE_ACCOUNT_MESSAGE,
	INVALID_CREDENTIALS_MESSAGE,
} from '../nodes/Alfaview/transport/errors';
import { PERSONAL_DATA_LABEL } from '../nodes/Alfaview/shared/personalData';
import { readString } from '../nodes/Alfaview/values/inputs';

const CREDENTIALS_HELP_URL =
	'https://support.alfaview.com/en/developers/request-your-api-credentials/';

/**
 * The help text of the Personal data option: what Leave out removes, what stays, and that a change
 * reaches every workflow of the credential. n8n gives a node no way to stop the change, so the
 * text recommends a second credential. alfaview names a meeting room after the meeting title, so
 * Leave out removes that name too. The names of other rooms stay.
 */
export const PERSONAL_DATA_DESCRIPTION =
	'Include, the default, gives your workflows every value. Leave out empties names and email addresses, the title, city and initials of users, and meeting titles, agendas, welcome notes and origins. This applies to outputs and to the lists of the fields. A meeting room carries its meeting title, so its name is empty too. IDs, times, counts, other room names and join URLs stay. A change applies to every workflow of this credential. For new workflows without names, add a second credential with Leave out.';

const LOGIN_PATH = '/v2/auth/api-key';

export class AlfaviewApi implements ICredentialType {
	name = 'alfaviewApi';

	displayName = 'Alfaview API';

	icon: Icon = {
		light: 'file:../nodes/Alfaview/alfaview.svg',
		dark: 'file:../nodes/Alfaview/alfaview.dark.svg',
	};

	documentationUrl = 'https://support.alfaview.com/en/developers/request-your-api-credentials/';

	properties: INodeProperties[] = [
		{
			displayName: 'Company ID',
			name: 'companyId',
			type: 'string',
			required: true,
			default: '',
			description: `Your alfaview company ID. See <a href="${CREDENTIALS_HELP_URL}">Request your API credentials</a>.`,
		},
		{
			displayName: 'Client ID',
			name: 'clientId',
			type: 'string',
			required: true,
			default: '',
			description: 'The alias of the API key, also called client ID',
		},
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'Create the key for a dedicated alfaview user with the user permissions Room Admin and List Rooms. Then it can manage guest links in every room.',
		},
		{
			displayName: PERSONAL_DATA_LABEL,
			name: 'personalData',
			type: 'options',
			options: [
				{ name: 'Include', value: 'include' },
				{ name: 'Leave out', value: 'omit' },
			],
			default: 'include',
			description: PERSONAL_DATA_DESCRIPTION,
		},
		{
			displayName: 'Access Token',
			name: 'accessToken',
			type: 'hidden',
			typeOptions: { expirable: true, password: true },
			default: '',
		},
	];

	/**
	 * Exchanges the API credentials for an access token. n8n calls it when the stored token is
	 * empty, after a 401, and in every credential test, and stores the token it returns. A refused
	 * login throws a plain error with a message for the user. The error carries no response, so n8n
	 * does not log in a second time.
	 */
	async preAuthentication(
		this: IHttpRequestHelper,
		credentials: ICredentialDataDecryptedObject,
	): Promise<IDataObject> {
		const response = (await this.helpers.httpRequest({
			method: 'POST',
			url: apiUrl(LOGIN_PATH),
			body: {
				companyId: readString(credentials.companyId, 'Company ID') ?? '',
				clientId: readString(credentials.clientId, 'Client ID') ?? '',
				key: readString(credentials.apiKey, 'API Key') ?? '',
			},
			json: true,
			ignoreHttpStatusErrors: true,
			returnFullResponse: true,
			timeout: REQUEST_TIMEOUT_MS,
			disableFollowRedirect: true,
		})) as { statusCode: number; body: unknown };

		const { statusCode, body } = response;
		if (statusCode >= 200 && statusCode <= 299) {
			const accessToken =
				typeof body === 'object' && body !== null
					? (body as { accessToken?: unknown }).accessToken
					: undefined;
			if (typeof accessToken !== 'string' || accessToken === '') {
				throw new Error('alfaview did not return an access token.');
			}
			return { accessToken };
		}
		if (statusCode === 401) throw new Error(INVALID_CREDENTIALS_MESSAGE);
		if (statusCode === 403) throw new Error(INACTIVE_ACCOUNT_MESSAGE);
		throw new Error(describeApiError(statusCode, body, LOGIN_PATH).message);
	}

	/**
	 * The Authorization header: the token exactly as the login returns it, without a Bearer prefix,
	 * as the API docs describe it.
	 */
	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '={{$credentials.accessToken}}' } },
	};

	/**
	 * The credential test: `GET /v2/users/me`, which answers 401 for a stale token. n8n runs
	 * preAuthentication before every test, so the test checks the login and the token.
	 */
	test: ICredentialTestRequest = {
		request: {
			baseURL: apiBaseUrl(),
			url: '/v2/users/me',
			method: 'GET',
			disableFollowRedirect: true,
		},
	};
}
