// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem422 from '../fixtures/core/problem-422.json';
import userFixture from '../fixtures/users/user.json';
import usersFixture from '../fixtures/users/users.json';
import { fixture } from '../helpers/fixtures';
import { errorOf, locator, runNode } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';

const ANNA = 'anna.example@example.com';
const ANNA_ID = '6c1d9e4f-2a7b-5c3d-9e8f-0a1b2c3d4e5f';

/** The User output of the user fixture. */
const USER_OUTPUT = {
	id: ANNA_ID,
	emailAddress: ANNA,
	firstName: 'Anna',
	lastName: 'Example',
	title: null,
	city: 'Berlin',
	initials: 'AE',
	locale: 'de-DE',
};

const run = (
	operation: string,
	parameters: Record<string, unknown>,
	requests: ExpectedRequest[] = [],
) => runNode({ parameters: { resource: 'user', operation, ...parameters }, requests });

const findRequest = (
	respond: ExpectedRequest['respond'],
	emailAddress = ANNA,
): ExpectedRequest => ({
	method: 'GET',
	path: '/v2/users',
	qs: { emailAddress },
	respond,
});

describe('User > Delete', () => {
	it('deletes the user and outputs the delete result', async () => {
		expect(
			await run('delete', { userId: locator(ANNA_ID) }, [
				{ method: 'DELETE', path: `/v2/users/${ANNA_ID}`, respond: { status: 204 } },
			]),
		).toEqual([{ id: ANNA_ID, deleted: true }]);
	});

	it('requires a user before any request', async () => {
		const error = await errorOf(run('delete', { userId: locator('') }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('User is required.');
	});

	it('shows the alfaview error of the delete', async () => {
		const error = await errorOf(
			run('delete', { userId: locator(ANNA_ID, 'id') }, [
				{
					method: 'DELETE',
					path: `/v2/users/${ANNA_ID}`,
					respond: { status: 404, body: problem404 },
				},
			]),
		);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the user. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});
});

describe('User > Get Many', () => {
	const ids = (outputs: { id?: unknown }[]) => outputs.map((output) => output.id);

	it('asks alfaview for the trimmed email address and returns the user', async () => {
		const output = await run('getAll', { filters: { emailAddress: `  ${ANNA} ` } }, [
			findRequest({ status: 200, body: [fixture(userFixture)] }),
		]);
		expect(output).toEqual([USER_OUTPUT]);
		expect(Object.keys(output[0])).toEqual(Object.keys(USER_OUTPUT));
	});

	it('gives a null Language for a user whose language alfaview answers as unknown', async () => {
		const output = await run('getAll', { filters: { emailAddress: ANNA } }, [
			findRequest({ status: 200, body: [{ ...fixture(userFixture), locale: 'unknown' }] }),
		]);
		expect(output).toEqual([{ ...USER_OUTPUT, locale: null }]);
	});

	it.each([
		['an empty list', { status: 200, body: [] }],
		['404', { status: 404, body: problem404 }],
	] as [string, ExpectedRequest['respond']][])('gives no item for %s', async (_case, respond) => {
		expect(
			await run('getAll', { filters: { emailAddress: ANNA } }, [findRequest(respond)]),
		).toEqual([]);
	});

	it('shows a missing permission instead of reporting no match', async () => {
		const error = await errorOf(
			run('getAll', { filters: { emailAddress: ANNA } }, [
				findRequest({ status: 403, body: problem403 }),
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ httpCode: '403' });
	});

	it('shows the alfaview validation error for an address it cannot read', async () => {
		const error = await errorOf(
			run('getAll', { filters: { emailAddress: 'not-an-address' } }, [
				{
					...findRequest(
						{
							status: 422,
							body: {
								title: 'Unprocessable Entity',
								status: 422,
								detail: 'validation failed',
								errors: [
									{
										message: 'expected string to be RFC 5322 email',
										location: 'query.emailAddress',
									},
								],
							},
						},
						'not-an-address',
					),
					contract: {
						skip: 'Invalid on purpose: the node leaves the check of the address to alfaview, and the test shows its 422.',
					},
				},
			]),
		);
		expect(error.message).toBe(
			'alfaview could not process the input: validation failed. query.emailAddress: expected string to be RFC 5322 email.',
		);
	});

	it('without an email address, lists every user sorted by ID', async () => {
		const output = await run('getAll', { returnAll: true }, [
			{ method: 'GET', path: '/v2/users', respond: { status: 200, body: fixture(usersFixture) } },
		]);
		expect(ids(output)).toEqual([
			'1a2b3c4d-5e6f-5a7b-8c9d-0e1f2a3b4c5d',
			'3b4c5d6e-7f8a-5b9c-8d0e-1f2a3b4c5d6e',
			ANNA_ID,
			'7e8f9a0b-1c2d-5e3f-8a4b-5c6d7e8f9a0b',
		]);
		expect(output[2]).toEqual(USER_OUTPUT);
	});

	it('applies the limit after the sort, 50 by default', async () => {
		const many = Array.from({ length: 60 }, (_value, index) => ({
			id: `u-${String(index).padStart(3, '0')}`,
			emailAddress: `user${index}@example.com`,
		}));
		const listRequest: ExpectedRequest = {
			method: 'GET',
			path: '/v2/users',
			respond: { status: 200, body: [...many].reverse() },
		};
		const byDefault = await run('getAll', {}, [listRequest]);
		expect(byDefault).toHaveLength(50);
		expect(byDefault[0].id).toBe('u-000');
		expect(ids(await run('getAll', { limit: 2 }, [listRequest]))).toEqual(['u-000', 'u-001']);
	});

	it('gives no item when alfaview lists no users', async () => {
		expect(
			await run('getAll', {}, [
				{ method: 'GET', path: '/v2/users', respond: { status: 200, body: 'null' } },
			]),
		).toEqual([]);
	});

	it.each([
		[{ filters: { emailAddress: ['a'] } }, 'Email Address must be text.'],
		[{ limit: '0' }, 'Limit must be 1 or more.'],
	])('refuses %p before any request', async (parameters, message) => {
		expect((await errorOf(run('getAll', parameters))).message).toBe(message);
	});
});

describe('User > Invite', () => {
	const REQUIRED = { emailAddress: ANNA, firstName: 'Anna', lastName: 'Example' };

	const NO_PERMISSIONS = {
		manageCompany: false,
		userAdmin: false,
		userList: false,
		userShow: false,
		roomAdmin: false,
		roomList: false,
		roomCreate: false,
	};

	const invitation = (body: object): ExpectedRequest => ({
		method: 'POST',
		path: '/v2/users/invitation',
		body,
		respond: { status: 202 },
	});

	it('sends the invitation with every permission off by default, then returns the listed user', async () => {
		const output = await run('invite', REQUIRED, [
			invitation({
				user: { emailAddress: ANNA, firstName: 'Anna', lastName: 'Example' },
				permissions: NO_PERMISSIONS,
			}),
			findRequest({ status: 200, body: [fixture(userFixture)] }),
		]);
		expect(output).toEqual([{ ...USER_OUTPUT, invited: true }]);
	});

	it('sends title, language and the permissions that are set, with text values converted', async () => {
		await run(
			'invite',
			{
				emailAddress: ` ${ANNA} `,
				firstName: ' Anna ',
				lastName: 'Example',
				additionalFields: { title: 'Dr.', locale: 'de-de' },
				userPermissions: {
					roomAdmin: true,
					roomList: 'yes',
					userShow: '1',
					manageCompany: 'false',
					userAdmin: '',
				},
			},
			[
				invitation({
					user: {
						emailAddress: ANNA,
						firstName: 'Anna',
						lastName: 'Example',
						title: 'Dr.',
						locale: 'de-DE',
					},
					permissions: { ...NO_PERMISSIONS, roomAdmin: true, roomList: true, userShow: true },
				}),
				findRequest({ status: 200, body: [fixture(userFixture)] }),
			],
		);
	});

	it('reports the invitation without an ID while alfaview does not list the user yet', async () => {
		const output = await run(
			'invite',
			{ ...REQUIRED, additionalFields: { locale: 'en-US', title: 'Dr.' } },
			[
				invitation({
					user: {
						emailAddress: ANNA,
						firstName: 'Anna',
						lastName: 'Example',
						title: 'Dr.',
						locale: 'en-US',
					},
					permissions: NO_PERMISSIONS,
				}),
				findRequest({ status: 200, body: [] }),
			],
		);
		expect(output).toEqual([
			{
				id: null,
				emailAddress: ANNA,
				firstName: 'Anna',
				lastName: 'Example',
				title: 'Dr.',
				city: null,
				initials: null,
				locale: 'en-US',
				invited: true,
			},
		]);
		expect(Object.keys(output[0])).toEqual([...Object.keys(USER_OUTPUT), 'invited']);
	});

	it.each([
		[403, problem403],
		[404, problem404],
		[422, problem422],
	])(
		'reports the invitation without an ID when the lookup answers %i, so a retry does not invite twice',
		async (status, body) => {
			const [output] = await run('invite', REQUIRED, [
				invitation({ user: REQUIRED, permissions: NO_PERMISSIONS }),
				findRequest({ status, body }),
			]);
			expect(output).toMatchObject({ id: null, emailAddress: ANNA, invited: true });
		},
	);

	it('shows the alfaview error when the invitation is rejected, without a lookup', async () => {
		const error = await errorOf(
			run('invite', { ...REQUIRED, emailAddress: 'anna' }, [
				{
					method: 'POST',
					path: '/v2/users/invitation',
					body: { user: { ...REQUIRED, emailAddress: 'anna' }, permissions: NO_PERMISSIONS },
					respond: {
						status: 422,
						body: {
							title: 'Unprocessable Entity',
							status: 422,
							detail: 'validation failed',
							errors: [
								{
									message: 'expected string to be RFC 5322 email',
									location: 'body.user.emailAddress',
								},
							],
						},
					},
					contract: {
						skip: 'Invalid on purpose: the node leaves the check of the address to alfaview, and the test shows its 422.',
					},
				},
			]),
		);
		expect(error).toMatchObject({
			message:
				'alfaview could not process the input: validation failed. user.emailAddress: expected string to be RFC 5322 email.',
			httpCode: '422',
		});
	});

	it.each([
		['Email Address', { emailAddress: '' }],
		['First Name', { firstName: '  ' }],
		['Last Name', { lastName: undefined }],
	])('requires %s before any request', async (label, override) => {
		const error = await errorOf(run('invite', { ...REQUIRED, ...override }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(`${label} is required.`);
	});

	it('refuses an unknown language and a permission that is not true or false', async () => {
		const language = await errorOf(
			run('invite', { ...REQUIRED, additionalFields: { locale: 'fr-FR' } }),
		);
		expect(language.message).toBe('Language must be German (de-DE) or English (en-US).');

		const permission = await errorOf(
			run('invite', { ...REQUIRED, userPermissions: { roomAdmin: 'sometimes', userAdmin: 'x' } }),
		);
		expect(permission.message).toBe('User Admin must be true or false.');
	});
});
