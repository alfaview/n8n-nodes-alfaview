// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Company > Get Statistics. The result is always exactly one item: `periods` has one entry per
// period, and is empty when alfaview sends no period.
import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import {
	checkStatisticsWindow,
	listStatistics,
	mapCompanyStatistics,
	MAX_PERIOD_HOURS,
	PERIOD_LENGTH_LABEL,
	type CompanyStatisticsOutput,
} from '../domain/statistics';
import { dateTimeField, showFor, type ResourceDescription } from '../fields';
import { withPersonalDataOption } from '../personalData';
import { platformTimeZone } from '../shared/time';

const RESOURCE = 'company';

const operationProperty: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: [RESOURCE] } },
	options: [
		{
			name: 'Get Statistics',
			value: 'getStatistics',
			description: "Get the usage of the company's rooms and meetings per period",
			action: 'Get company statistics',
		},
	],
	default: 'getStatistics',
};

const getStatisticsFields: INodeProperties[] = [
	{
		displayName:
			'Needs an alfaview credential whose API key belongs to a user with the user permission Manage Company. Such a key can also manage users and rooms: keep the credential in an n8n project that only admins use, and choose it in this node only. Each period is one entry of the list periods.',
		name: 'companyStatisticsNotice',
		type: 'notice',
		default: '',
	},
	dateTimeField({
		displayName: 'From',
		name: 'from',
		required: true,
		description: 'At most 61 days ago.',
	}),
	dateTimeField({
		displayName: 'To',
		name: 'to',
		required: true,
		description: 'At most 32 days after From.',
	}),
	{
		displayName: PERIOD_LENGTH_LABEL,
		name: 'stepDurationHours',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: MAX_PERIOD_HOURS },
		default: 24,
		required: true,
		description:
			'24 gives one period per day. The number of hours between From and To gives one total. The last period ends at To and can be shorter.',
	},
];

/**
 * Checks the window, then reads the company statistics. From, To and their local times use the
 * time zone of the workflow.
 */
async function getStatistics(
	ctx: IExecuteFunctions,
	itemIndex: number,
): Promise<CompanyStatisticsOutput> {
	const timeZone = platformTimeZone(ctx.getTimezone());
	const window = checkStatisticsWindow(
		ctx.getNodeParameter('from', itemIndex, ''),
		ctx.getNodeParameter('to', itemIndex, ''),
		ctx.getNodeParameter('stepDurationHours', itemIndex, ''),
		Date.now(),
		timeZone,
	);
	const periods = await listStatistics(ctx, window);
	return mapCompanyStatistics(window, periods, timeZone);
}

export const company: ResourceDescription = {
	operationProperty,
	fields: showFor(RESOURCE, ['getStatistics'], getStatisticsFields),
	runners: { getStatistics: withPersonalDataOption('statistics', getStatistics) },
};
