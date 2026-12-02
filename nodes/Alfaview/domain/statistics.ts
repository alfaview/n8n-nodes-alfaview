// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Company statistics for the n8n node: the window checks with the n8n labels and the request. The
// limits, the API shapes and the Company Statistics output are in ../shared/statistics.ts.
import { platform } from '../platform';
import {
	createStatisticsChecks,
	readStatisticsPeriods,
	STATISTICS_DENIED_MESSAGE,
	type ApiStatsPeriod,
	type StatisticsWindow,
} from '../shared/statistics';
import { responseError } from '../transport/errors';
import { apiRequest, type AlfaviewContext } from '../transport/request';

export {
	mapCompanyStatistics,
	MAX_PERIOD_HOURS,
	STATISTICS_DENIED_MESSAGE,
} from '../shared/statistics';
export type {
	ApiStatsPeriod,
	CompanyStatisticsOutput,
	StatisticsWindow,
} from '../shared/statistics';

export const PERIOD_LENGTH_LABEL = 'Period Length (Hours)';

/**
 * Reads From, To and Period Length (Hours), and refuses what alfaview would refuse, in this order:
 * a missing or invalid From or To, To not after From, a range longer than MAX_STATISTICS_RANGE_MS,
 * From more than STATISTICS_LOOKBACK_MS before `now`, and a period length that is missing, not a
 * whole number or outside 1 to MAX_PERIOD_HOURS. A date without an offset is read in `timeZone`.
 */
export const { checkStatisticsWindow } = createStatisticsChecks(platform, {
	from: 'From',
	to: 'To',
	periodLength: PERIOD_LENGTH_LABEL,
});

/**
 * Returns the statistics periods of `window` (`GET /v2/stats`). A 403 gives
 * STATISTICS_DENIED_MESSAGE, a `null` body gives no periods, and entries that are not objects are
 * left out.
 */
export async function listStatistics(
	ctx: AlfaviewContext,
	window: StatisticsWindow,
): Promise<ApiStatsPeriod[]> {
	const { status, data } = await apiRequest<unknown>(ctx, {
		method: 'GET',
		path: '/v2/stats',
		qs: { from: window.from, to: window.to, stepDurationHours: window.stepDurationHours },
		allowStatuses: [403],
	});
	if (status === 403) throw responseError(ctx.getNode(), STATISTICS_DENIED_MESSAGE, 403);
	const periods = readStatisticsPeriods(data);
	if (periods === undefined) {
		throw responseError(ctx.getNode(), 'alfaview sent an unexpected statistics response.');
	}
	return periods;
}
