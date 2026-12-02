// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Attendance test data: the IDs of the attendance fixture, numbered guest link IDs with their
// guests' userIds, sessions, and the attendance request.
import attendancesFixture from '../fixtures/attendance/attendances.json';
import type {
	ApiAttendanceSession,
	ApiUserAttendances,
} from '../../nodes/Alfaview/domain/attendance';
import { fixture } from './fixtures';
import type { ExpectedRequest } from './requests';

/** The guest of the guest link fixture (test/fixtures/guestLinks/guest-link.json). */
export const GUEST_USER_ID = '3f2a9c1e-7b4d-5e21-a3c4-18b7e9d0f6a2';
/** A company user (byte 10 is not a guest kind). Still connected in the fixture. */
export const ADVISOR_USER_ID = '6c1d9e4f-2a7b-5c3d-9e8f-0a1b2c3d4e5f';
/** A group link guest: kind 24 like a guest-link guest, but no guest link belongs to it. */
export const VISITOR_USER_ID = '9e8d7c6b-5a49-5382-a716-18f5e4d3c2b1';

/**
 * Returns the attendance fixture: Anna (open session), Jane (two sessions), an expired row and a
 * visitor.
 */
export function attendances(): ApiUserAttendances[] {
	return fixture(attendancesFixture) as ApiUserAttendances[];
}

/** Returns guest link ID number `n`: version 5, IETF variant, byte 10 = 0x14. */
export function linkIdFor(n: number): string {
	return `0b000000-0000-5000-8000-14${String(n).padStart(10, '0')}`;
}

/**
 * Returns the userId that alfaview gives with the link `linkIdFor(n)` for its guest. Byte 10 is
 * 0x18.
 */
export function userIdFor(n: number): string {
	return `0b000000-0000-5000-8000-18${String(n).padStart(10, '0')}`;
}

export function session(from: string, to: string, displayName = 'Guest'): ApiAttendanceSession {
	return { displayName, from, to };
}

/** Returns the request `GET /v2/rooms/{roomId}/attendances?from=&to=`, answered with `body`. */
export function attendanceRequest(
	roomId: string,
	from: string,
	to: string,
	body: unknown,
): ExpectedRequest {
	return {
		method: 'GET',
		path: `/v2/rooms/${roomId}/attendances`,
		qs: { from, to },
		respond: { status: 200, body },
	};
}
