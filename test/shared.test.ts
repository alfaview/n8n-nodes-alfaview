// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The modules of nodes/Alfaview/shared work in the node: they compile and load with the package's
// compiler and test runner, and the readers give the n8n errors with the n8n labels.
import { NodeOperationError } from 'n8n-workflow';
import { checkWindow } from '../nodes/Alfaview/domain/attendance';
import { checkValidity } from '../nodes/Alfaview/domain/guestLinks';
import { checkLanguageCodes } from '../nodes/Alfaview/domain/languages';
import { checkSchedule } from '../nodes/Alfaview/domain/meetings';
import { readLocation } from '../nodes/Alfaview/domain/participants';
import { checkSubroomName } from '../nodes/Alfaview/domain/rooms';
import { checkStatisticsWindow } from '../nodes/Alfaview/domain/statistics';
import { readLocale } from '../nodes/Alfaview/domain/users';
import { guestUserIdOf } from '../nodes/Alfaview/shared/attendance';
import { describeApiError } from '../nodes/Alfaview/transport/errors';
import { fetchAllPages } from '../nodes/Alfaview/transport/pagination';
import { readBoolean, readDateTime, readTimeZone } from '../nodes/Alfaview/values/inputs';
import { executeContext } from './helpers/context';
import { inputErrorOf } from './helpers/errors';

describe('the modules of nodes/Alfaview/shared', () => {
	it('read the userId of the guest from the guest link, not from its ID', () => {
		expect(
			guestUserIdOf({
				id: '3f2a9c1e-7b4d-5e21-a3c4-14b7e9d0f6a2',
				userId: '5D6E7F80-91A2-5B3C-8D4E-2F5A6B7C8D9E',
			}),
		).toBe('5d6e7f80-91a2-5b3c-8d4e-2f5a6b7c8d9e');
		expect(guestUserIdOf({ id: '3f2a9c1e-7b4d-5e21-a3c4-14b7e9d0f6a2', userId: '' })).toBeNull();
	});

	it('read a date and time in the time zone of the step', () => {
		expect(readDateTime('27.10.2026 10:00', 'Start', 'Europe/Berlin')).toBe(
			'2026-10-27T09:00:00.000Z',
		);
	});

	it('throw InvalidInputError and name true and false', () => {
		expect(inputErrorOf(() => readBoolean('maybe', 'Send Invitation Email'))).toBe(
			'Send Invitation Email must be true or false.',
		);
	});

	it('name the Time Zone field when no label is given', () => {
		expect(inputErrorOf(() => readTimeZone('Mars/Olympus_Mons'))).toBe(
			'Time Zone is not a valid time zone. Use a name such as Europe/Berlin.',
		);
	});

	it('bind the room readers to the n8n labels', () => {
		expect(inputErrorOf(() => checkSubroomName('é'.repeat(17)))).toBe(
			'Breakout Room Name can have at most 32 bytes (32 letters without accents).',
		);
	});

	it('bind the guest link checks to the n8n labels', () => {
		const now = Date.parse('2026-10-01T00:00:00Z');
		expect(
			inputErrorOf(() =>
				checkValidity('2026-10-02T10:00:00.000Z', '2026-10-01T10:00:00.000Z', now, 'Past.'),
			),
		).toBe('Valid Until must be after Valid From.');
	});

	it('bind the meeting checks to the n8n labels', () => {
		const start = '2026-10-27T09:00:00.000Z';
		expect(
			inputErrorOf(() => checkSchedule(start, start, Date.parse('2026-10-01T00:00:00Z'))),
		).toBe('End must be after Start.');
	});

	it('bind the attendance readers to the n8n labels', () => {
		const now = Date.parse('2026-10-07T12:00:00Z');
		expect(inputErrorOf(() => checkWindow(now + 1, now, now))).toBe('To must be after From.');
	});

	it('bind the participant readers to the n8n labels', () => {
		expect(inputErrorOf(() => readLocation('both'))).toBe(
			'Location must be In the Waiting Room or In the Room.',
		);
	});

	it('bind the language check to the n8n labels', () => {
		const languages = { transcription: ['de-DE'], translation: [] };
		expect(inputErrorOf(() => checkLanguageCodes(languages, { spoken: 'sw-KE' }))).toBe(
			'alfaview does not offer sw-KE as a spoken language. Choose Default Spoken Language from the list.',
		);
	});

	it('bind the user reader to the n8n label', () => {
		expect(inputErrorOf(() => readLocale('fr-FR'))).toBe(
			'Language must be German (de-DE) or English (en-US).',
		);
	});

	it('bind the statistics checks to the n8n labels', () => {
		const now = Date.parse('2026-09-26T12:00:00Z');
		const check = () =>
			checkStatisticsWindow('2026-09-01T00:00:00Z', '2026-09-08T00:00:00Z', '', now, 'UTC');
		expect(inputErrorOf(check)).toBe('Period Length (Hours) is required.');
	});

	it('give the page loop the n8n TooManyResults error', async () => {
		const ctx = executeContext({
			requests: [
				{
					method: 'GET',
					path: '/v2/group-links',
					qs: { limit: '1' },
					respond: { status: 200, body: { data: [{ id: 'l1' }], nextPageToken: 't1' } },
				},
				{
					method: 'GET',
					path: '/v2/group-links',
					qs: { limit: '1', pageToken: 't1' },
					respond: { status: 200, body: { data: [{ id: 'l2' }], nextPageToken: 't2' } },
				},
			],
		});
		const promise = fetchAllPages(ctx, '/v2/group-links', { pageSize: 1, maxPages: 1 });
		await expect(promise).rejects.toBeInstanceOf(NodeOperationError);
		await expect(promise).rejects.toMatchObject({
			message: 'alfaview returned more than 1 pages of group links.',
		});
	});

	it('give the error texts the status text table of the node', () => {
		expect(describeApiError(405, '', '/v2/rooms')).toEqual({
			code: 'HttpError',
			message: 'alfaview answered with HTTP 405: HTTP 405.',
		});
	});
});
