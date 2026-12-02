// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New User. Users have no creation time, so the node keeps every user ID that it has
// seen, without expiry.
import usersFixture from '../fixtures/users/users.json';
import { mapUser, type ApiUser } from '../../nodes/Alfaview/domain/users';
import { staticDataRoot } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import type { ExpectedRequest } from '../helpers/requests';
import { idsOf, runPoll, storedSeen } from '../helpers/trigger';

const NOW = Date.parse('2026-09-25T12:00:00.000Z');
const PARAMETERS = { event: 'newUser' };

const users = () => fixture(usersFixture) as ApiUser[];

function usersRequest(body: unknown): ExpectedRequest {
	return { method: 'GET', path: '/v2/users', respond: { status: 200, body } };
}

function user(id: string, emailAddress: string): ApiUser {
	return { id, emailAddress, firstName: 'New', lastName: 'User', locale: 'de-DE' };
}

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('New User', () => {
	it('records every user without expiry, and emits the new users sorted by ID', async () => {
		const root = staticDataRoot();
		expect(
			await runPoll({
				parameters: PARAMETERS,
				requests: [usersRequest(users())],
				staticData: root,
			}),
		).toBeNull();
		expect(storedSeen(root)).toEqual(Object.fromEntries(users().map((entry) => [entry.id, null])));

		const late = user('ff000000-0000-5000-8000-000000000001', 'late@example.com');
		const early = user('00000000-0000-5000-8000-000000000001', 'early@example.com');
		const items = await runPoll({
			parameters: PARAMETERS,
			requests: [usersRequest([late, ...users(), early])],
			staticData: root,
		});
		expect(idsOf(items)).toEqual([early.id, late.id]);
		expect(items?.[0]).toEqual(mapUser(early));
	});

	it('gives a null Language for a new user whose language alfaview answers as unknown', async () => {
		const root = staticDataRoot();
		await runPoll({ parameters: PARAMETERS, requests: [usersRequest(users())], staticData: root });

		const id = 'ff000000-0000-5000-8000-000000000002';
		const items = await runPoll({
			parameters: PARAMETERS,
			requests: [usersRequest([...users(), { ...user(id, 'new@example.com'), locale: 'unknown' }])],
			staticData: root,
		});
		expect(items).toEqual([
			{
				id,
				emailAddress: 'new@example.com',
				firstName: 'New',
				lastName: 'User',
				title: null,
				city: null,
				initials: null,
				locale: null,
			},
		]);
	});

	it('keeps the IDs after an empty answer and after a year, so nobody triggers twice', async () => {
		const root = staticDataRoot();
		await runPoll({ parameters: PARAMETERS, requests: [usersRequest(users())], staticData: root });
		expect(
			await runPoll({ parameters: PARAMETERS, requests: [usersRequest(null)], staticData: root }),
		).toBeNull();
		expect(Object.keys(storedSeen(root) ?? {})).toHaveLength(users().length);

		jest.setSystemTime(NOW + 365 * 24 * 60 * 60 * 1000);
		expect(
			await runPoll({
				parameters: PARAMETERS,
				requests: [usersRequest(users())],
				staticData: root,
			}),
		).toBeNull();
	});

	it('returns the first 3 users by ID in a manual run', async () => {
		const items = await runPoll({
			parameters: PARAMETERS,
			mode: 'manual',
			requests: [usersRequest(users())],
		});
		const sorted = users()
			.map((entry) => entry.id)
			.sort();
		expect(idsOf(items)).toEqual(sorted.slice(0, 3));
	});
});
