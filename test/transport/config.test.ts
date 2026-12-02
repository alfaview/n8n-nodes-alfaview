// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The host is always the alfaview API, with no override.
import { apiBaseUrl, apiUrl, REQUEST_TIMEOUT_MS } from '../../nodes/Alfaview/transport/config';

describe('apiBaseUrl', () => {
	it('is the alfaview API', () => {
		expect(apiBaseUrl()).toBe('https://apis.alfaview.com');
	});
});

describe('apiUrl', () => {
	it('joins the base URL and the path', () => {
		expect(apiUrl('/v2/users/me')).toBe('https://apis.alfaview.com/v2/users/me');
	});

	it('rejects paths outside /v2/', () => {
		expect(() => apiUrl('/users/me')).toThrow(TypeError);
		expect(() => apiUrl('https://apis.example.com/v2/users')).toThrow(TypeError);
	});
});

describe('REQUEST_TIMEOUT_MS', () => {
	it('is one minute', () => {
		expect(REQUEST_TIMEOUT_MS).toBe(60000);
	});
});
