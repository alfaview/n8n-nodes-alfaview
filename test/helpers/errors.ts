// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { InvalidInputError } from '../../nodes/Alfaview/transport/errors';

/** Returns the message for a date and time in no accepted form, for the field `label`. */
export function unrecognizedDateTime(label: string): string {
	return `${label} is not a valid date and time. Use 2026-10-27 10:00 or 27.10.2026 10:00 (local time), 2026-10-27T10:00:00+01:00 (with an offset), 27/10/2026 10:00 or 10/27/2026 10:00 (only when the day is above 12), or Unix time in seconds or milliseconds.`;
}

/** Calls `read`, expects an InvalidInputError, and returns its message. */
export function inputErrorOf(read: () => unknown): string {
	let thrown: unknown;
	try {
		read();
	} catch (error) {
		thrown = error;
	}
	if (!(thrown instanceof InvalidInputError)) {
		throw new Error(`Expected an InvalidInputError, got ${String(thrown)}`);
	}
	return thrown.message;
}
