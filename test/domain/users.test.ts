// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import problem422 from '../fixtures/core/problem-422.json';
import userFixture from '../fixtures/users/user.json';
import usersFixture from '../fixtures/users/users.json';
import { findUsersByEmail, listUsers } from '../../nodes/Alfaview/domain/users';
import { executeContext } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import type { ExpectedRequest } from '../helpers/requests';

const ANNA = 'anna.example@example.com';
const ANNA_ID = '6c1d9e4f-2a7b-5c3d-9e8f-0a1b2c3d4e5f';

describe('listUsers', () => {
	const answer = (body: unknown): ExpectedRequest => ({
		method: 'GET',
		path: '/v2/users',
		respond: { status: 200, body },
	});

	it('reads every user in one request without a filter', async () => {
		expect(
			await listUsers(executeContext({ requests: [answer(fixture(usersFixture))] })),
		).toHaveLength(4);
	});

	it('treats null as no users and skips entries without an ID', async () => {
		const ctx = executeContext({
			requests: [answer('null'), answer([{ emailAddress: 'x@example.com' }, fixture(userFixture)])],
		});
		expect(await listUsers(ctx)).toEqual([]);
		expect((await listUsers(ctx)).map((user) => user.id)).toEqual([ANNA_ID]);
	});

	it('rejects a body that is not a list', async () => {
		await expect(
			listUsers(executeContext({ requests: [answer({ data: [] })] })),
		).rejects.toMatchObject({ message: 'alfaview sent an unexpected response for /v2/users.' });
	});
});

describe('findUsersByEmail', () => {
	const answer = (respond: ExpectedRequest['respond']): ExpectedRequest => ({
		method: 'GET',
		path: '/v2/users',
		qs: { emailAddress: ANNA },
		respond,
	});

	it('filters by email address', async () => {
		const ctx = executeContext({
			requests: [answer({ status: 200, body: [fixture(userFixture)] })],
		});
		expect((await findUsersByEmail(ctx, ANNA)).map((user) => user.id)).toEqual([ANNA_ID]);
	});

	it('gives an empty list for an allowed error status', async () => {
		const ctx = executeContext({ requests: [answer({ status: 422, body: problem422 })] });
		expect(await findUsersByEmail(ctx, ANNA, [422])).toEqual([]);
	});

	it('throws the mapped error for a status that is not allowed', async () => {
		const ctx = executeContext({ requests: [answer({ status: 422, body: problem422 })] });
		await expect(findUsersByEmail(ctx, ANNA, [404])).rejects.toMatchObject({ httpCode: '422' });
	});
});
