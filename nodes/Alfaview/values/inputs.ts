// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The input readers of the node, bound to the n8n platform. An empty value gives `undefined`,
// except in readRequiredString. A value that a reader cannot use throws InvalidInputError with a
// message that names the field. readDateTime also reads a Date and a luxon DateTime.
import { platform } from '../platform';
import { createInputReaders } from '../shared/inputs';

export { compact } from '../shared/inputs';

const readers = createInputReaders(platform);

export const {
	readString,
	readRequiredString,
	readStringList,
	readBoolean,
	readInteger,
	readDateTime,
} = readers;

/**
 * Reads a time zone: an IANA time zone name, `UTC` or `Local`, the values that alfaview accepts.
 * Without a label, a message names the Time Zone field.
 */
export function readTimeZone(value: unknown, label = 'Time Zone'): string | undefined {
	return readers.readTimeZone(value, label);
}
