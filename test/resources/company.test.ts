// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import statsFixture from '../fixtures/statistics/stats.json';
import { STATISTICS_DENIED_MESSAGE } from '../../nodes/Alfaview/domain/statistics';
import { fixture } from '../helpers/fixtures';
import { errorOf, runNode } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';

const NOW = Date.parse('2026-09-26T12:00:00.000Z');
const FROM = '2026-09-01T00:00:00.000Z';
const TO = '2026-09-08T12:00:00.000Z';

const statsRequest = (
	respond: ExpectedRequest['respond'],
	qs: Record<string, string> = { from: FROM, to: TO, stepDurationHours: '24' },
): ExpectedRequest => ({ method: 'GET', path: '/v2/stats', qs, respond });

const run = (
	parameters: Record<string, unknown> = {},
	requests: ExpectedRequest[] = [],
	timezone?: string,
) =>
	runNode({
		parameters: {
			resource: 'company',
			operation: 'getStatistics',
			from: FROM,
			to: TO,
			stepDurationHours: 24,
			...parameters,
		},
		requests,
		timezone,
	});

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('Company > Get Statistics', () => {
	it('gives one item with a period per 24 hours for 7.5 days, the last one ending at To', async () => {
		const output = await run({}, [statsRequest({ status: 200, body: fixture(statsFixture) })]);
		expect(output).toHaveLength(1);
		const [result] = output as [{ periods: unknown[] } & Record<string, unknown>];
		expect(Object.keys(result)).toEqual([
			'id',
			'from',
			'fromLocal',
			'to',
			'toLocal',
			'stepDurationHours',
			'periodCount',
			'periods',
		]);
		expect(result).toMatchObject({
			id: `${FROM}|${TO}|24`,
			from: FROM,
			fromLocal: '2026-09-01 02:00 Europe/Berlin',
			to: TO,
			toLocal: '2026-09-08 14:00 Europe/Berlin',
			stepDurationHours: 24,
			periodCount: 8,
		});
		expect(result.periods).toHaveLength(8);
		expect(result.periods[0]).toEqual({
			from: '2026-09-01T00:00:00.000Z',
			to: '2026-09-02T00:00:00.000Z',
			roomActiveCount: 4,
			roomSessionCount: 17,
			roomOnlineMinutes: 615,
			roomUserMinutes: 1020,
			meetingActiveCount: 1,
			meetingSessionCount: 3,
			meetingOnlineMinutes: 60,
			meetingUserMinutes: 150,
		});
		expect(result.periods[7]).toMatchObject({ from: '2026-09-08T00:00:00.000Z', to: TO });
	});

	it('sends From and To in UTC, a time without an offset in the workflow time zone, and the period length as a number', async () => {
		const [result] = await run(
			{ from: '2026-09-21T00:00:00+02:00', to: '2026-09-21 18:00', stepDurationHours: '1' },
			[
				statsRequest(
					{ status: 200, body: [] },
					{
						from: '2026-09-20T22:00:00.000Z',
						to: '2026-09-21T22:00:00.000Z',
						stepDurationHours: '1',
					},
				),
			],
			'America/New_York',
		);
		expect(result).toMatchObject({
			from: '2026-09-20T22:00:00.000Z',
			fromLocal: '2026-09-20 18:00 America/New_York',
			to: '2026-09-21T22:00:00.000Z',
			toLocal: '2026-09-21 18:00 America/New_York',
			stepDurationHours: 1,
			periodCount: 0,
		});
	});

	it('reads a dotted From and To in Europe/Berlin when the workflow gives DEFAULT', async () => {
		const [result] = await run(
			{ from: '01.09.2026 02:00', to: '08.09.2026 14:00' },
			[statsRequest({ status: 200, body: [] })],
			'DEFAULT',
		);
		expect(result).toMatchObject({
			from: FROM,
			fromLocal: '2026-09-01 02:00 Europe/Berlin',
			to: TO,
			toLocal: '2026-09-08 14:00 Europe/Berlin',
		});
	});

	it('gives one item without periods when alfaview sends null', async () => {
		expect(await run({}, [statsRequest({ status: 200, body: 'null' })])).toEqual([
			{
				id: `${FROM}|${TO}|24`,
				from: FROM,
				fromLocal: '2026-09-01 02:00 Europe/Berlin',
				to: TO,
				toLocal: '2026-09-08 14:00 Europe/Berlin',
				stepDurationHours: 24,
				periodCount: 0,
				periods: [],
			},
		]);
	});

	it.each([
		[{ to: FROM }, 'To must be after From.'],
		[{ from: '', to: '' }, 'From is required.'],
		[{ to: '' }, 'To is required.'],
		[{ to: '2026-10-03T00:00:00.001Z' }, 'To must be at most 32 days after From.'],
		[
			{ from: '2026-07-27T11:59:59.999Z', to: '2026-07-28T00:00:00Z' },
			'From is more than 61 days ago. alfaview reports company statistics for the last 62 days.',
		],
		[{ stepDurationHours: '0' }, 'Period Length (Hours) must be between 1 and 768.'],
		[{ stepDurationHours: '' }, 'Period Length (Hours) is required.'],
	])('checks %p before any request', async (parameters, message) => {
		const error = await errorOf(run(parameters));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it('explains a 403 with the user permission Manage Company', async () => {
		const error = await errorOf(
			run({}, [
				statsRequest({
					status: 403,
					body: { title: 'Forbidden', status: 403, detail: 'missing permission' },
				}),
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ message: STATISTICS_DENIED_MESSAGE, httpCode: '403' });
	});

	it('shows the alfaview validation error, for example a clock difference at the 62-day limit', async () => {
		const error = await errorOf(
			run({}, [
				statsRequest({
					status: 422,
					body: {
						title: 'Unprocessable Entity',
						status: 422,
						detail: 'from must not be more than 62 days in the past',
					},
				}),
			]),
		);
		expect(error).toMatchObject({
			message:
				'alfaview could not process the input: from must not be more than 62 days in the past.',
			httpCode: '422',
		});
	});
});
