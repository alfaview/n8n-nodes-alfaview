// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Fixtures are imported as JSON modules (no file system access in tests), so each test gets a
// deep copy it can change without touching the others.

/** Returns a deep copy of an imported JSON fixture. */
export function fixture<T>(json: T): T {
	return JSON.parse(JSON.stringify(json)) as T;
}
