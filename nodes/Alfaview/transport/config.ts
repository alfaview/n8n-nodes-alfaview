// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The node talks only to the alfaview API at PRODUCTION_BASE_URL. n8n nodes may not read
// environment variables, and the credential has no field for a host, so every request and the
// credential test go there.
import { PRODUCTION_BASE_URL } from '../shared/apiHosts';

/** The name of the credential type (credentials/AlfaviewApi.credentials.ts). */
export const CREDENTIAL_NAME = 'alfaviewApi';

/** The time after which a request to alfaview fails, in milliseconds. */
export const REQUEST_TIMEOUT_MS = 60000;

/** Returns the origin of the alfaview API. */
export function apiBaseUrl(): string {
	return PRODUCTION_BASE_URL;
}

/** Returns the absolute URL of an API path. A path that does not start with `/v2/` throws. */
export function apiUrl(path: string): string {
	if (!path.startsWith('/v2/')) {
		throw new TypeError(`API paths start with /v2/, got ${path}`);
	}
	return `${apiBaseUrl()}${path}`;
}
