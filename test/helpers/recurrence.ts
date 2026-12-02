// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The recurrence fields of Meeting > Create and Update that the node refuses before any request,
// with the message of each, and the expected descriptions of the fields. The tests run at
// 2026-09-25 12:00 UTC.

/** A rule of more than 1018 characters. */
const LONG_RULE = `FREQ=DAILY;BYMONTHDAY=${Array.from({ length: 500 }, () => '1').join(',')}`;

const NOT_VALID =
	'Recurrence Rule is not valid. Write KEY=VALUE parts with FREQ, such as FREQ=WEEKLY;BYDAY=MO.';

export const RECURRENCE_REFUSALS: [
	name: string,
	fields: Record<string, unknown>,
	message: string,
][] = [
	['Every without Repeat', { every: 2 }, 'Set Repeat to use Every, Ends After or Until.'],
	[
		'Until without Repeat',
		{ until: '2026-12-31' },
		'Set Repeat to use Every, Ends After or Until.',
	],
	[
		'Ends After together with Until',
		{ repeat: 'WEEKLY', endsAfter: 5, until: '2026-12-31' },
		'Set Ends After or Until, not both.',
	],
	['Every below 1', { repeat: 'WEEKLY', every: 0 }, 'Every must be at least 1.'],
	['Ends After below 1', { repeat: 'WEEKLY', endsAfter: '0' }, 'Ends After must be at least 1.'],
	[
		'an Until of yesterday',
		{ repeat: 'DAILY', until: '2026-09-24' },
		'Until is in the past. Choose a later date.',
	],
	[
		'a Repeat that is no option',
		{ repeat: 'HOURLY' },
		'Repeat must be Daily, Weekly, Monthly or Yearly.',
	],
	['a Recurrence Rule without KEY=VALUE parts', { recurrenceRule: 'WEEKLY' }, NOT_VALID],
	[
		'a Recurrence Rule with a DTSTART line',
		{ recurrenceRule: 'DTSTART:20261012T080000Z\nRRULE:FREQ=WEEKLY' },
		NOT_VALID,
	],
	[
		'a Recurrence Rule more often than daily',
		{ recurrenceRule: 'FREQ=HOURLY' },
		'Recurrence Rule must repeat daily or less often.',
	],
	[
		'a Recurrence Rule that sets the time of day',
		{ recurrenceRule: 'FREQ=DAILY;BYMINUTE=30' },
		'Recurrence Rule cannot set BYHOUR, BYMINUTE or BYSECOND: Start sets the time.',
	],
	[
		'a Recurrence Rule with a local UNTIL',
		{ recurrenceRule: 'FREQ=WEEKLY;UNTIL=20261231T230000' },
		'UNTIL of Recurrence Rule must be in UTC, such as UNTIL=20261231T230000Z.',
	],
	[
		'a Recurrence Rule with UNTIL and COUNT',
		{ recurrenceRule: 'FREQ=WEEKLY;UNTIL=20261231T230000Z;COUNT=3' },
		'Recurrence Rule cannot have both UNTIL and COUNT.',
	],
	[
		'a Recurrence Rule with a COUNT below 1',
		{ recurrenceRule: 'FREQ=WEEKLY;COUNT=0' },
		'COUNT and INTERVAL of Recurrence Rule must be at least 1.',
	],
	[
		'a Recurrence Rule of more than 1018 characters',
		{ recurrenceRule: LONG_RULE },
		'Recurrence Rule can have at most 1018 characters.',
	],
	[
		'a Recurrence Rule whose UNTIL is in the past',
		{ recurrenceRule: 'RRULE:FREQ=DAILY;UNTIL=20260901T000000Z' },
		'UNTIL of Recurrence Rule is in the past.',
	],
];

/**
 * The recurrence fields that give a series without an occurrence when Start is 2026-10-12 10:00
 * in Europe/Berlin (08:00 UTC). The node refuses them before any request when it has Start.
 */
export const UNTIL_BEFORE_START_REFUSALS: [
	name: string,
	fields: Record<string, unknown>,
	message: string,
][] = [
	[
		'an Until on the day before Start',
		{ repeat: 'WEEKLY', until: '2026-10-11' },
		'Until is before Start. Choose a later date.',
	],
	[
		'an Until a minute before Start',
		{ repeat: 'DAILY', until: '2026-10-12 09:59' },
		'Until is before Start. Choose a later date.',
	],
	[
		'a Recurrence Rule whose UNTIL is before Start',
		{ recurrenceRule: 'FREQ=WEEKLY;UNTIL=20261012T075959Z' },
		'UNTIL of Recurrence Rule is before Start.',
	],
];

/** The description of Repeat in Meeting > Create. */
export const CREATE_REPEAT_DESCRIPTION =
	"Leave empty for a single meeting. Weekly repeats on the weekday of Start, and Monthly on its day of the month, in the meeting's time zone.";

/** The description of Repeat in Meeting > Update. */
export const UPDATE_REPEAT_DESCRIPTION = `${CREATE_REPEAT_DESCRIPTION} A recurring meeting cannot stop repeating.`;

export const UNTIL_DESCRIPTION =
	'The last day on which an occurrence starts. Not together with Ends After.';

/** Returns the Repeat field with the description `description`. */
export function repeatParameter(description: string) {
	return {
		displayName: 'Repeat',
		name: 'repeat',
		type: 'options',
		options: [
			{ name: 'Daily', value: 'DAILY' },
			{ name: 'Weekly', value: 'WEEKLY' },
			{ name: 'Monthly', value: 'MONTHLY' },
			{ name: 'Yearly', value: 'YEARLY' },
		],
		default: 'WEEKLY',
		description,
	};
}

export const EVERY_PARAMETER = {
	displayName: 'Every',
	name: 'every',
	type: 'number',
	typeOptions: { minValue: 1 },
	default: 1,
	description: 'Repeat every this many days, weeks, months or years. Default 1.',
};

export const ENDS_AFTER_PARAMETER = {
	displayName: 'Ends After (Occurrences)',
	name: 'endsAfter',
	type: 'number',
	typeOptions: { minValue: 1 },
	default: 1,
	description: 'The number of occurrences. Leave it and Until empty for a series without an end.',
};

export const RECURRENCE_RULE_PARAMETER = {
	displayName: 'Recurrence Rule',
	name: 'recurrenceRule',
	type: 'string',
	default: '',
	description:
		'An RFC 5545 rule, such as FREQ=WEEKLY;BYDAY=MO,WE. It overrides Repeat, Every, Ends After and Until.',
};
