// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeApiError } from 'n8n-workflow';
import problem400 from '../fixtures/core/problem-400.json';
import statsFixture from '../fixtures/statistics/stats.json';
import {
	listStatistics,
	STATISTICS_DENIED_MESSAGE,
	type ApiStatsPeriod,
	type StatisticsWindow,
} from '../../nodes/Alfaview/domain/statistics';
import { executeContext } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import type { ExpectedRequest } from '../helpers/requests';

const stats = () => fixture(statsFixture) as ApiStatsPeriod[];

const WINDOW: StatisticsWindow = {
	from: '2026-09-01T00:00:00.000Z',
	to: '2026-09-08T12:00:00.000Z',
	stepDurationHours: 24,
};

describe('listStatistics', () => {
	const statsRequest = (respond: ExpectedRequest['respond']): ExpectedRequest => ({
		method: 'GET',
		path: '/v2/stats',
		qs: { from: WINDOW.from, to: WINDOW.to, stepDurationHours: '24' },
		respond,
	});
	const list = (...respond: ExpectedRequest['respond'][]) => {
		const ctx = executeContext({ requests: respond.map(statsRequest) });
		return () => listStatistics(ctx, WINDOW);
	};

	it('asks for the window and the period length and returns the periods', async () => {
		expect(await list({ status: 200, body: stats() })()).toEqual(stats());
	});

	it('treats null and an empty body as no periods', async () => {
		const read = list({ status: 200, body: 'null' }, { status: 200, body: '' });
		expect(await read()).toEqual([]);
		expect(await read()).toEqual([]);
	});

	it('leaves out entries that are not objects', async () => {
		const [first] = stats();
		expect(await list({ status: 200, body: [null, 'text', 3, [first], first] })()).toEqual([first]);
	});

	it('refuses a body that is not a list', async () => {
		await expect(list({ status: 200, body: { from: WINDOW.from } })()).rejects.toMatchObject({
			message: 'alfaview sent an unexpected statistics response.',
		});
	});

	it('explains a 403 with the user permission Manage Company', async () => {
		const promise = list({
			status: 403,
			body: { title: 'Forbidden', status: 403, detail: 'missing permission' },
		})();
		await expect(promise).rejects.toBeInstanceOf(NodeApiError);
		await expect(promise).rejects.toMatchObject({
			message: STATISTICS_DENIED_MESSAGE,
			httpCode: '403',
		});
		expect(STATISTICS_DENIED_MESSAGE).toBe(
			"alfaview did not return company statistics. The API key's user needs the user permission Manage Company.",
		);
	});

	it('keeps the general messages of 400 and 422', async () => {
		const read = list(
			{ status: 400, body: problem400 },
			{
				status: 422,
				body: { title: 'Unprocessable Entity', status: 422, detail: 'from is too far in the past' },
			},
		);
		await expect(read()).rejects.toMatchObject({
			message: 'alfaview rejected the request: from must not be after to.',
			httpCode: '400',
		});
		await expect(read()).rejects.toMatchObject({
			message: 'alfaview could not process the input: from is too far in the past.',
			httpCode: '422',
		});
	});
});
