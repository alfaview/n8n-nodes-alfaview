// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The n8n platform of the input readers and checks in ./shared: a refused input throws
// InvalidInputError, and a yes/no field names true and false, the values of n8n's boolean
// parameters.
import type { Platform } from './shared/platform';
import { InvalidInputError } from './transport/errors';

export const platform: Platform = {
	invalidInput: (message) => new InvalidInputError(message),
	booleanWords: 'true or false',
};
