// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeApiError, NodeOperationError, type INodeProperties } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem500 from '../fixtures/core/problem-500.json';
import meetingListedFixture from '../fixtures/meetings/meeting-listed.json';
import meetingFixture from '../fixtures/meetings/meeting.json';
import type { ApiMeeting } from '../../nodes/Alfaview/domain/meetings';
import { dateTimeField } from '../../nodes/Alfaview/fields';
import {
	createdButNotReadMessage,
	meeting as meetingResource,
} from '../../nodes/Alfaview/resources/meeting';
import { executeContext } from '../helpers/context';
import { unrecognizedDateTime } from '../helpers/errors';
import { fixture } from '../helpers/fixtures';
import { permissionGroupsRequest } from '../helpers/links';
import { errorOf, execute, locator, runNode } from '../helpers/node';
import {
	CREATE_REPEAT_DESCRIPTION,
	ENDS_AFTER_PARAMETER,
	EVERY_PARAMETER,
	RECURRENCE_REFUSALS,
	RECURRENCE_RULE_PARAMETER,
	UNTIL_BEFORE_START_REFUSALS,
	repeatParameter,
	UNTIL_DESCRIPTION,
	UPDATE_REPEAT_DESCRIPTION,
} from '../helpers/recurrence';
import type { ExpectedRequest } from '../helpers/requests';

const MEETING_ID = '7e9a1c3d-5b2f-5a4e-8c6d-22f0a1b2c3d4';
const MEETING_PATH = `/v2/meetings/${MEETING_ID}`;
const NOW = Date.parse('2026-09-25T12:00:00.000Z');
const JOIN_URL = `https://app.alfaview.com/#/join/0123456789ABCDEFGHIJKLMNOP/${MEETING_ID}/`;
const RECURRENCE_RULE = 'FREQ=WEEKLY;BYDAY=MO';

/** The Meeting summary of the meeting fixtures, with the local times in Europe/Berlin. */
const SUMMARY_OUTPUT = {
	id: MEETING_ID,
	title: 'Quarterly Review',
	start: '2026-10-12T08:00:00.000Z',
	startLocal: '2026-10-12 10:00 Europe/Berlin',
	end: '2026-10-12T09:00:00.000Z',
	endLocal: '2026-10-12 11:00 Europe/Berlin',
	timezone: 'Europe/Berlin',
	state: 'scheduled',
	agenda: 'Portfolio review and next steps.',
	earlyAccessMinutes: 10,
	canJoin: false,
	canJoinAfter: '2026-10-12T07:50:00.000Z',
	canceledAt: null,
	roomAvailable: false,
	createdAt: '2026-09-25T10:00:00.000Z',
	createdBy: '6c1d9e4f-2a7b-5c3d-9e8f-0a1b2c3d4e5f',
	guestLinkIds: [],
	recurrenceRule: null,
	externallyManaged: null,
};

/** The Meeting output of the meeting fixture, with the permission group names. */
const MEETING_OUTPUT = {
	...SUMMARY_OUTPUT,
	nextInstance: null,
	moderatorJoinUrl: `${JOIN_URL}Mx8kP2qR7tV9wY3zA5bC1dE4fG6hJ0kL`,
	participantJoinUrl: `${JOIN_URL}Qw3eR5tY7uI9oP1aS2dF4gH6jK8lZ0xC`,
	guestJoinUrl: `${JOIN_URL}Vb6nM8qW1eR3tY5uI7oP9aS0dF2gH4jK`,
	spectatorJoinUrl: `${JOIN_URL}Zx1cV3bN5mQ7wE9rT0yU2iO4pA6sD8fG`,
	groupLinks: [
		{
			permissionGroupId: 'd2b3c4d5-e6f7-5081-9a2b-c3d4e5f6a7b8',
			permissionGroupName: 'Guest',
			joinUrl: `${JOIN_URL}Vb6nM8qW1eR3tY5uI7oP9aS0dF2gH4jK`,
		},
		{
			permissionGroupId: 'c1a2b3c4-d5e6-5f70-8192-a3b4c5d6e7f8',
			permissionGroupName: 'Moderator',
			joinUrl: `${JOIN_URL}Mx8kP2qR7tV9wY3zA5bC1dE4fG6hJ0kL`,
		},
		{
			permissionGroupId: 'e3f4a5b6-c7d8-5e9f-8a0b-1c2d3e4f5a6b',
			permissionGroupName: 'Participant',
			joinUrl: `${JOIN_URL}Qw3eR5tY7uI9oP1aS2dF4gH6jK8lZ0xC`,
		},
		{
			permissionGroupId: 'f4a5b6c7-d8e9-5f0a-9b1c-2d3e4f5a6b7c',
			permissionGroupName: 'Spectator',
			joinUrl: `${JOIN_URL}Zx1cV3bN5mQ7wE9rT0yU2iO4pA6sD8fG`,
		},
	],
};

/** The local times of the meeting fixtures in New York, the other zone of these tests. */
const NEW_YORK_TIMES = {
	startLocal: '2026-10-12 04:00 America/New_York',
	endLocal: '2026-10-12 05:00 America/New_York',
};

const EXTERNALLY_MANAGED_MESSAGE =
	'This recurring meeting is externally managed: another system manages it and can overwrite a change. Change it in that system, or turn on Allow Externally Managed Meeting.';

const meeting = (overrides: Partial<ApiMeeting> = {}): ApiMeeting => ({
	...(fixture(meetingFixture) as ApiMeeting),
	...overrides,
});

/** Returns a recurring meeting that another system manages. */
const managedMeeting = (): ApiMeeting =>
	meeting({ recurrenceRule: RECURRENCE_RULE, externallyManaged: true });

/** The Early Access field of Meeting > Create and Update. */
const EARLY_ACCESS_PARAMETER = {
	displayName: 'Early Access (Minutes)',
	name: 'earlyAccessMinutes',
	type: 'number',
	typeOptions: { minValue: 0, maxValue: 30 },
	default: 0,
	description:
		'People without moderator or administrator permissions can join this many minutes early, 0 to 30. Moderators and administrators can always join 30 minutes early.',
};

/** Returns the opt-in parameter of Meeting > Update or Cancel, with the verb of its description. */
function allowExternallyManagedParameter(verb: 'changes' | 'cancels') {
	return {
		displayName: 'Allow Externally Managed Meeting',
		name: 'allowExternallyManaged',
		type: 'boolean',
		default: false,
		description: `Whether the step also ${verb} a recurring meeting that another system manages, such as an alfaview add-in of a calendar program. That system can overwrite the change.`,
	};
}

/** Returns the top-level fields of `operation`, without the operation property, in their order. */
function topLevelFields(operation: string) {
	return meetingResource.fields.filter((field) =>
		field.displayOptions?.show?.operation?.includes(operation),
	);
}

/** Returns the entries of the collection `name` of `operation`, in their order. */
function collectionEntries(operation: string, name: string): INodeProperties[] {
	const collection = topLevelFields(operation).find((field) => field.name === name);
	return (collection?.options ?? []) as INodeProperties[];
}

/** Returns the recurrence parameters in a collection, with the place of its Time Zone field. */
function recurrenceParameters(repeatDescription: string, zoneField: string) {
	return {
		endsAfter: ENDS_AFTER_PARAMETER,
		every: EVERY_PARAMETER,
		recurrenceRule: RECURRENCE_RULE_PARAMETER,
		repeat: repeatParameter(repeatDescription),
		until: dateTimeField({
			displayName: 'Until',
			name: 'until',
			description: UNTIL_DESCRIPTION,
			zoneField,
		}),
	};
}

const listed = (id: string, overrides: Partial<ApiMeeting> = {}): ApiMeeting => ({
	...(fixture(meetingListedFixture) as ApiMeeting),
	id,
	...overrides,
});

const meetingRead = (
	respond: ExpectedRequest['respond'] = { status: 200, body: meeting() },
	path = MEETING_PATH,
): ExpectedRequest => ({ method: 'GET', path, respond });

/** Returns the reads of the full Meeting output: the meeting, then the permission group names. */
const outputReads = (body: ApiMeeting = meeting()): ExpectedRequest[] => [
	meetingRead({ status: 200, body }),
	permissionGroupsRequest(),
];

const run = (
	operation: string,
	parameters: Record<string, unknown>,
	requests: ExpectedRequest[] = [],
	timezone?: string,
) => runNode({ parameters: { resource: 'meeting', operation, ...parameters }, requests, timezone });

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('Meeting > Create', () => {
	const REQUIRED = {
		title: 'Quarterly Review',
		start: '2026-10-12T10:00:00+02:00',
		end: '2026-10-12T11:00:00+02:00',
		waitingRoomEnabled: false,
	};

	const createRequests = (body: object): ExpectedRequest[] => [
		{
			method: 'POST',
			path: '/v2/meetings',
			body,
			respond: { status: 201, body: { id: MEETING_ID } },
		},
		...outputReads(),
	];

	const requiredBody = (timezone: string) => ({
		title: 'Quarterly Review',
		start: '2026-10-12T08:00:00.000Z',
		end: '2026-10-12T09:00:00.000Z',
		timezone,
		roomFeatures: {},
		waitingRoomEnabled: false,
	});

	it('sends the required fields in UTC with the workflow time zone, then reads the meeting back', async () => {
		const output = await run(
			'create',
			REQUIRED,
			createRequests(requiredBody('America/New_York')),
			'America/New_York',
		);
		expect(output).toEqual([{ ...MEETING_OUTPUT, ...NEW_YORK_TIMES }]);
		expect(Object.keys(output[0])).toEqual(Object.keys(MEETING_OUTPUT));
	});

	it('shows Start and End in the Time Zone field, the zone that read them', async () => {
		const [output] = await run(
			'create',
			{ ...REQUIRED, additionalFields: { timezone: 'America/New_York' } },
			createRequests(requiredBody('America/New_York')),
			'Asia/Tokyo',
		);
		expect(output).toMatchObject(NEW_YORK_TIMES);
	});

	it('shows Start and End in the time zone of the workflow when Time Zone is Local', async () => {
		const [output] = await run(
			'create',
			{ ...REQUIRED, additionalFields: { timezone: 'Local' } },
			createRequests(requiredBody('Local')),
			'America/New_York',
		);
		expect(output).toMatchObject(NEW_YORK_TIMES);
	});

	it.each([
		['Europe/Berlin', 'Europe/Berlin'],
		['Mars/Base', 'Europe/Berlin'],
		['america/new_york', 'America/New_York'],
	])('uses the workflow time zone %s as %s', async (workflowZone, sent) => {
		await run('create', REQUIRED, createRequests(requiredBody(sent)), workflowZone);
	});

	it('reads a start and an end without an offset in the workflow time zone', async () => {
		await run(
			'create',
			{ ...REQUIRED, start: '2026-10-12 04:00', end: '2026-10-12T05:00:00' },
			createRequests(requiredBody('America/New_York')),
			'America/New_York',
		);
	});

	it('sends every optional field, with text values converted and the time zone name fixed', async () => {
		await run(
			'create',
			{
				title: ' Quarterly Review ',
				start: '2026-10-12T08:00:00Z',
				end: '2026-10-12T09:00:00Z',
				waitingRoomEnabled: 'yes',
				additionalFields: {
					timezone: 'europe/vienna',
					waitingRoomWelcomeNote: 'Welcome. We start shortly.',
					agenda: 'Portfolio review and next steps.',
					earlyAccessMinutes: '10',
					passcodeRequired: 'no',
				},
			},
			createRequests({
				...requiredBody('Europe/Vienna'),
				waitingRoomEnabled: true,
				waitingRoomWelcomeNote: 'Welcome. We start shortly.',
				agenda: 'Portfolio review and next steps.',
				earlyAccessMinutes: 10,
				passcodeRequired: false,
			}),
			'America/New_York',
		);
	});

	it('leaves out empty optional fields and sends waitingRoomEnabled false when it is empty', async () => {
		await run(
			'create',
			{
				...REQUIRED,
				waitingRoomEnabled: '',
				additionalFields: {
					timezone: '',
					waitingRoomWelcomeNote: '  ',
					agenda: null,
					earlyAccessMinutes: '',
				},
			},
			createRequests(requiredBody('Europe/Berlin')),
		);
	});

	it.each([
		['Title', { title: ' ' }],
		['Start', { start: '' }],
		['End', { end: undefined }],
	])('requires %s before any request', async (label, override) => {
		const error = await errorOf(run('create', { ...REQUIRED, ...override }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(`${label} is required.`);
		expect(error).toMatchObject({ context: { itemIndex: 0 } });
	});

	it('refuses a start that is not a date and time', async () => {
		const error = await errorOf(run('create', { ...REQUIRED, start: 'tomorrow 3pm' }));
		expect(error.message).toBe(unrecognizedDateTime('Start'));
	});

	it.each([
		[
			'the Time Zone field, whatever the workflow has',
			{ timezone: 'America/New_York' },
			'Asia/Tokyo',
			'America/New_York',
			['2026-10-12T14:00:00.000Z', '2026-10-12T15:00:00.000Z'],
		],
		[
			'the time zone of the workflow when Time Zone is empty',
			{ timezone: ' ' },
			'America/New_York',
			'America/New_York',
			['2026-10-12T14:00:00.000Z', '2026-10-12T15:00:00.000Z'],
		],
		[
			'Europe/Berlin when the workflow gives DEFAULT',
			{},
			'DEFAULT',
			'Europe/Berlin',
			['2026-10-12T08:00:00.000Z', '2026-10-12T09:00:00.000Z'],
		],
	])(
		'reads a local Start and End in %s, and sends that time zone',
		async (_case, additionalFields, workflowZone, zone, [start, end]) => {
			await run(
				'create',
				{ ...REQUIRED, start: '2026-10-12 10:00', end: '12.10.2026 11:00', additionalFields },
				createRequests({ ...requiredBody(zone), start, end }),
				workflowZone,
			);
		},
	);

	it('sends Local to alfaview as it is, and reads Start and End in the time zone of the workflow', async () => {
		await run(
			'create',
			{
				...REQUIRED,
				start: '2026-10-12 10:00',
				end: '2026-10-12 11:00',
				additionalFields: { timezone: 'local' },
			},
			createRequests({
				...requiredBody('Local'),
				start: '2026-10-12T14:00:00.000Z',
				end: '2026-10-12T15:00:00.000Z',
			}),
			'America/New_York',
		);
	});

	it.each([
		[
			'an ambiguous slash date',
			{ start: '05/10/2026 10:00' },
			'Start: 05/10/2026 is ambiguous. Use 05.10.2026 or 2026-10-05.',
		],
		[
			'a local time that the clocks skip',
			{ end: '2027-03-28 02:30' },
			'End: 2027-03-28 02:30 does not exist in Europe/Berlin, because the clocks go forward at that time. Use a later time, or give the time with an offset.',
		],
	])('refuses %s before any request', async (_case, override, message) => {
		const error = await errorOf(run('create', { ...REQUIRED, ...override }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it('refuses an unknown time zone before it reads Start and End', async () => {
		const error = await errorOf(
			run('create', {
				...REQUIRED,
				start: 'tomorrow',
				additionalFields: { timezone: 'Mars/Base' },
			}),
		);
		expect(error.message).toBe(
			'Time Zone is not a valid time zone. Use a name such as Europe/Berlin.',
		);
	});

	it.each([
		['End before Start', { end: '2026-10-12T09:00:00+02:00' }, 'End must be after Start.'],
		[
			'a meeting longer than 24 hours',
			{ end: '2026-10-13T10:01:00+02:00' },
			'End must be at most 24 hours after Start.',
		],
		[
			'a meeting that ended',
			{ start: '2026-09-25T08:00:00Z', end: '2026-09-25T09:00:00Z' },
			'End is in the past. Choose a time in the future.',
		],
		[
			'a start more than 365 days ahead',
			{ start: '2027-09-26T08:00:00Z', end: '2027-09-26T09:00:00Z' },
			'Start must be at most 365 days from now.',
		],
	])('refuses %s before any request', async (_case, override, message) => {
		const error = await errorOf(run('create', { ...REQUIRED, ...override }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it.each([
		[{ earlyAccessMinutes: 31 }, 'Early Access (Minutes) must be between 0 and 30.'],
		[
			{ timezone: 'Mars/Base' },
			'Time Zone is not a valid time zone. Use a name such as Europe/Berlin.',
		],
		[{ passcodeRequired: 'maybe' }, 'Passcode Required must be true or false.'],
		[{ agenda: ['a'] }, 'Agenda must be text.'],
	])('refuses the Additional Fields %p before any request', async (additionalFields, message) => {
		const error = await errorOf(run('create', { ...REQUIRED, additionalFields }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it('shows the alfaview message when the company has no meeting quota', async () => {
		const error = await errorOf(
			run('create', REQUIRED, [
				{
					method: 'POST',
					path: '/v2/meetings',
					body: requiredBody('Europe/Berlin'),
					respond: {
						status: 422,
						body: { title: 'Unprocessable Entity', status: 422, detail: 'no quotas available' },
					},
				},
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message: 'alfaview could not process the input: no quotas available.',
			httpCode: '422',
		});
	});

	it.each([
		['the meeting', [meetingRead({ status: 503, body: problem500 })]],
		[
			'the permission group names',
			[meetingRead(), { ...permissionGroupsRequest(), respond: { status: 429, body: '' } }],
		],
	] as [string, ExpectedRequest[]][])(
		'names the saved meeting and warns against a retry when reading %s back fails',
		async (_what, reads) => {
			const error = await errorOf(
				run('create', REQUIRED, [
					{
						method: 'POST',
						path: '/v2/meetings',
						body: requiredBody('Europe/Berlin'),
						respond: { status: 201, body: { id: MEETING_ID } },
					},
					...reads,
				]),
			);
			expect(error).toBeInstanceOf(NodeApiError);
			expect(error.message).toBe(createdButNotReadMessage(MEETING_ID));
			expect(error.message).toBe(
				`alfaview created the meeting ${MEETING_ID}, but reading it back failed. Do not retry this execution: a retry creates a second meeting. Use Meeting > Get with this ID to get the join URLs.`,
			);
		},
	);

	it.each([
		['an answer without an ID', {}],
		['an empty answer', ''],
	])('fails for %s', async (_case, body) => {
		const error = await errorOf(
			run('create', REQUIRED, [
				{
					method: 'POST',
					path: '/v2/meetings',
					body: requiredBody('Europe/Berlin'),
					respond: { status: 201, body },
				},
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe('alfaview did not return the ID of the new meeting.');
	});

	it('reads the permission groups once for two input items', async () => {
		const ctx = executeContext({
			items: [{}, {}],
			parameters: { resource: 'meeting', operation: 'create', ...REQUIRED },
			requests: [
				...createRequests(requiredBody('Europe/Berlin')),
				{
					method: 'POST',
					path: '/v2/meetings',
					body: requiredBody('Europe/Berlin'),
					respond: { status: 201, body: { id: MEETING_ID } },
				},
				meetingRead(),
			],
		});
		const items = await execute(ctx);
		expect(items.map((item) => item.pairedItem)).toEqual([{ item: 0 }, { item: 1 }]);
		expect(items[1].json).toEqual(MEETING_OUTPUT);
	});

	describe('a recurring meeting', () => {
		/** Returns a create with the required fields and `recurrenceRule`, and the reads after it. */
		const recurringRequests = (
			recurrenceRule: string,
			timezone = 'Europe/Berlin',
			stored: ApiMeeting = meeting(),
		): ExpectedRequest[] => [
			{
				method: 'POST',
				path: '/v2/meetings',
				body: { ...requiredBody(timezone), recurrenceRule },
				respond: { status: 201, body: { id: MEETING_ID } },
			},
			...outputReads(stored),
		];

		it('sends the rule that Repeat, Every and Ends After build, and gives the rule of the new meeting', async () => {
			const rule = 'FREQ=WEEKLY;INTERVAL=2;COUNT=10';
			const [output] = await run(
				'create',
				{ ...REQUIRED, additionalFields: { repeat: 'WEEKLY', every: 2, endsAfter: 10 } },
				recurringRequests(
					rule,
					'Europe/Berlin',
					meeting({ recurrenceRule: rule, externallyManaged: false }),
				),
			);
			expect(output).toMatchObject({ recurrenceRule: rule, externallyManaged: false });
		});

		it.each([
			[
				'Daily with Every 1, which the rule leaves out',
				{ repeat: 'DAILY', every: 1 },
				'FREQ=DAILY',
			],
			[
				'Monthly with Ends After as text',
				{ repeat: 'MONTHLY', endsAfter: '6' },
				'FREQ=MONTHLY;COUNT=6',
			],
			['Yearly by its label, in any case', { repeat: 'yearly' }, 'FREQ=YEARLY'],
		])('builds the rule of %s', async (_case, additionalFields, rule) => {
			await run('create', { ...REQUIRED, additionalFields }, recurringRequests(rule));
		});

		it('reads an Until with a date only as the end of that day in the Time Zone field, and sends UNTIL in UTC', async () => {
			await run(
				'create',
				{
					...REQUIRED,
					additionalFields: { repeat: 'DAILY', until: '2026-12-31', timezone: 'America/New_York' },
				},
				recurringRequests('FREQ=DAILY;UNTIL=20270101T045959Z', 'America/New_York'),
				'Asia/Tokyo',
			);
		});

		it('reads an Until with a date only in the time zone of the workflow when Time Zone is empty', async () => {
			await run(
				'create',
				{ ...REQUIRED, additionalFields: { repeat: 'WEEKLY', until: '31.12.2026' } },
				recurringRequests('FREQ=WEEKLY;UNTIL=20270101T045959Z', 'America/New_York'),
				'America/New_York',
			);
		});

		it.each([
			['a time', '2026-12-31 18:00'],
			['a Date of an expression', new Date('2026-12-31T17:00:00Z')],
		])('reads an Until with %s as that time', async (_case, until) => {
			await run(
				'create',
				{ ...REQUIRED, additionalFields: { repeat: 'WEEKLY', until } },
				recurringRequests('FREQ=WEEKLY;UNTIL=20261231T170000Z'),
			);
		});

		it('sends a Recurrence Rule as written, and does not read Repeat, Every, Ends After and Until', async () => {
			const rule = 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE';
			await run(
				'create',
				{
					...REQUIRED,
					additionalFields: {
						recurrenceRule: ` ${rule} `,
						repeat: 'DAILY',
						every: 0,
						endsAfter: 5,
						until: 'next Friday',
					},
				},
				recurringRequests(rule),
			);
		});

		it.each(RECURRENCE_REFUSALS)(
			'refuses %s before any request',
			async (_case, additionalFields, message) => {
				const error = await errorOf(run('create', { ...REQUIRED, additionalFields }));
				expect(error).toBeInstanceOf(NodeOperationError);
				expect(error.message).toBe(message);
			},
		);

		it.each(UNTIL_BEFORE_START_REFUSALS)(
			'refuses %s, a series without an occurrence, before any request',
			async (_case, additionalFields, message) => {
				const error = await errorOf(run('create', { ...REQUIRED, additionalFields }));
				expect(error).toBeInstanceOf(NodeOperationError);
				expect(error.message).toBe(message);
			},
		);

		it('accepts an Until on the day of Start', async () => {
			await run(
				'create',
				{ ...REQUIRED, additionalFields: { repeat: 'DAILY', until: '2026-10-12' } },
				recurringRequests('FREQ=DAILY;UNTIL=20261012T215959Z'),
			);
		});

		it('refuses an Until that is no date with the message of the parser, before any request', async () => {
			const error = await errorOf(
				run('create', {
					...REQUIRED,
					additionalFields: { repeat: 'WEEKLY', until: 'next Friday' },
				}),
			);
			expect(error.message).toBe(unrecognizedDateTime('Until'));
		});

		it('offers Repeat, Every, Ends After, Until and Recurrence Rule in Additional Fields, sorted by label', () => {
			const entries = collectionEntries('create', 'additionalFields');
			expect(entries.map((entry) => entry.name)).toEqual([
				'agenda',
				'earlyAccessMinutes',
				'endsAfter',
				'every',
				'passcodeRequired',
				'recurrenceRule',
				'repeat',
				'timezone',
				'until',
				'waitingRoomWelcomeNote',
			]);
			const expected = recurrenceParameters(
				CREATE_REPEAT_DESCRIPTION,
				'Additional Fields > Time Zone',
			);
			for (const [name, parameter] of Object.entries(expected)) {
				expect(entries.find((entry) => entry.name === name)).toEqual(parameter);
			}
			expect(entries.find((entry) => entry.name === 'earlyAccessMinutes')).toEqual(
				EARLY_ACCESS_PARAMETER,
			);
		});
	});
});

describe('Meeting > Cancel', () => {
	/** Returns a canceled meeting. alfaview leaves out canJoinAfter for it. */
	const canceled = (): ApiMeeting =>
		meeting({ canJoinAfter: undefined, state: 'canceled', canceledAt: '2026-09-26T07:15:30.250Z' });

	/**
	 * Returns the read before the cancellation (`current`, or no read for `null`), the cancellation,
	 * then the read back.
	 */
	const cancelRequests = (
		body: object,
		current: ApiMeeting | null = meeting(),
	): ExpectedRequest[] => [
		...(current === null ? [] : [meetingRead({ status: 200, body: current })]),
		{ method: 'POST', path: `${MEETING_PATH}/cancellation`, body, respond: { status: 204 } },
		...outputReads(canceled()),
	];

	const cancel = (
		parameters: Record<string, unknown>,
		requests: ExpectedRequest[] = [],
		timezone?: string,
	) => run('cancel', { meetingId: locator(MEETING_ID), ...parameters }, requests, timezone);

	it('cancels without notification and returns the canceled meeting, local times in the workflow zone', async () => {
		const [output] = await cancel(
			{ sendNotification: false },
			cancelRequests({ sendNotification: false }),
			'America/New_York',
		);
		expect(output).toMatchObject({
			id: MEETING_ID,
			state: 'canceled',
			canceledAt: '2026-09-26T07:15:30.250Z',
			canJoinAfter: null,
			...NEW_YORK_TIMES,
		});
		expect(Object.keys(output)).toEqual(Object.keys(MEETING_OUTPUT));
	});

	it('sends the notification choice from text and the trimmed reason', async () => {
		await cancel(
			{ sendNotification: 'yes', additionalFields: { reason: ' The advisor is ill. ' } },
			cancelRequests({ sendNotification: true, reason: 'The advisor is ill.' }),
		);
	});

	it('sends no notification when Notify Invitees is missing or an expression gives an empty text', async () => {
		await cancel({}, cancelRequests({ sendNotification: false }));
		await cancel({ sendNotification: '' }, cancelRequests({ sendNotification: false }));
	});

	it('refuses a Notify Invitees value that is not true or false', async () => {
		const error = await errorOf(cancel({ sendNotification: 'maybe' }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('Notify Invitees must be true or false.');
	});

	it('refuses an externally managed meeting by default, after one read and without the cancellation', async () => {
		const error = await errorOf(
			cancel({ sendNotification: false }, [meetingRead({ status: 200, body: managedMeeting() })]),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(EXTERNALLY_MANAGED_MESSAGE);
	});

	it.each([
		['externallyManaged false', { recurrenceRule: RECURRENCE_RULE, externallyManaged: false }],
		['no externallyManaged, a meeting that does not recur', {}],
	])('cancels a meeting with %s by default, after one read', async (_case, fields) => {
		await cancel(
			{ sendNotification: false },
			cancelRequests({ sendNotification: false }, meeting(fields)),
		);
	});

	it('reads the meeting first when an expression gives Allow Externally Managed Meeting an empty text', async () => {
		await cancel(
			{ sendNotification: false, allowExternallyManaged: '' },
			cancelRequests({ sendNotification: false }),
		);
	});

	it('cancels an externally managed meeting with Allow Externally Managed Meeting, without a read before', async () => {
		const [output] = await cancel(
			{ sendNotification: false, allowExternallyManaged: true },
			cancelRequests({ sendNotification: false }, null),
		);
		expect(output).toMatchObject({ state: 'canceled' });
	});

	it('refuses an Allow Externally Managed Meeting value that is not true or false before any request', async () => {
		const error = await errorOf(
			cancel({ sendNotification: false, allowExternallyManaged: 'maybe' }),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('Allow Externally Managed Meeting must be true or false.');
	});

	it('offers Allow Externally Managed Meeting before Additional Fields, off by default', () => {
		const fields = topLevelFields('cancel');
		expect(fields.map((field) => field.name)).toEqual([
			'meetingId',
			'sendNotification',
			'allowExternallyManaged',
			'additionalFields',
		]);
		expect(fields[2]).toMatchObject(allowExternallyManagedParameter('cancels'));
	});

	it('requires a meeting before any request', async () => {
		const error = await errorOf(run('cancel', { meetingId: locator('') }));
		expect(error.message).toBe('Meeting is required.');
	});

	it('shows the alfaview error when the meeting cannot be canceled', async () => {
		const error = await errorOf(
			cancel({ sendNotification: false }, [
				meetingRead(),
				{
					method: 'POST',
					path: `${MEETING_PATH}/cancellation`,
					body: { sendNotification: false },
					respond: {
						status: 422,
						body: {
							title: 'Unprocessable Entity',
							status: 422,
							detail: 'meeting already canceled',
						},
					},
				},
			]),
		);
		expect(error).toMatchObject({
			message: 'alfaview could not process the input: meeting already canceled.',
			httpCode: '422',
		});
	});
});

describe('Meeting > Get', () => {
	it('reads the meeting with its join URLs and the permission group names', async () => {
		const output = await run('get', { meetingId: locator(MEETING_ID) }, outputReads());
		expect(output).toEqual([MEETING_OUTPUT]);
	});

	it.each([
		['America/New_York', NEW_YORK_TIMES],
		[
			'DEFAULT',
			{ startLocal: '2026-10-12 10:00 Europe/Berlin', endLocal: '2026-10-12 11:00 Europe/Berlin' },
		],
	])('shows Start and End in the time zone of the workflow %s', async (timezone, times) => {
		const [output] = await run('get', { meetingId: locator(MEETING_ID) }, outputReads(), timezone);
		expect(output).toMatchObject(times);
	});

	it('gives the recurrence fields of a recurring meeting', async () => {
		const [output] = await run(
			'get',
			{ meetingId: locator(MEETING_ID) },
			outputReads(
				meeting({
					recurrenceRule: RECURRENCE_RULE,
					externallyManaged: false,
					nextInstance: '2026-11-16T08:00:00Z',
				}),
			),
		);
		expect(output).toMatchObject({
			start: '2026-10-12T08:00:00.000Z',
			recurrenceRule: RECURRENCE_RULE,
			externallyManaged: false,
			nextInstance: '2026-11-16T08:00:00.000Z',
		});
	});

	it('reads no permission groups for a meeting without group links', async () => {
		const [output] = await run('get', { meetingId: locator(` ${MEETING_ID} `, 'id') }, [
			meetingRead({ status: 200, body: meeting({ groupLinks: {} }) }),
		]);
		expect(output).toMatchObject({
			moderatorJoinUrl: null,
			participantJoinUrl: null,
			guestJoinUrl: null,
			spectatorJoinUrl: null,
			groupLinks: [],
		});
	});

	it('fails with the not-found error for a meeting that the credential cannot see', async () => {
		const error = await errorOf(
			run('get', { meetingId: locator(MEETING_ID) }, [
				meetingRead({ status: 404, body: problem404 }),
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the meeting. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});

	it('fails when the permission groups cannot be read, because the join URL outputs need them', async () => {
		const error = await errorOf(
			run('get', { meetingId: locator(MEETING_ID) }, [
				meetingRead(),
				{ ...permissionGroupsRequest(), respond: { status: 403, body: problem403 } },
			]),
		);
		expect(error).toMatchObject({ httpCode: '403' });
	});

	it('requires a meeting before any request', async () => {
		expect((await errorOf(run('get', {}))).message).toBe('Meeting is required.');
	});
});

describe('Meeting > Get Many', () => {
	const list = (meetings: ApiMeeting[], qs?: Record<string, string>): ExpectedRequest => ({
		method: 'GET',
		path: '/v2/meetings',
		...(qs !== undefined ? { qs } : {}),
		respond: { status: 200, body: meetings },
	});

	const getMany = (
		parameters: Record<string, unknown>,
		requests: ExpectedRequest[],
		timezone?: string,
	) => run('getAll', parameters, requests, timezone);

	const ids = (outputs: { id?: unknown }[]) => outputs.map((output) => output.id);

	/**
	 * Returns one instance of a recurring meeting in the list: no guest links, group links or Can
	 * Join After.
	 */
	const listedInstance = (id: string, overrides: Partial<ApiMeeting> = {}): ApiMeeting =>
		listed(id, {
			recurrenceRule: RECURRENCE_RULE,
			externallyManaged: false,
			guestLinks: undefined,
			groupLinks: undefined,
			canJoinAfter: undefined,
			...overrides,
		});

	it('lists every meeting without filters, skips canceled ones, puts ended ones last and reads no details', async () => {
		const outputs = await getMany({ returnAll: true }, [
			list([
				listed('m-ended', { state: 'ended', start: '2026-09-01T08:00:00Z' }),
				listed('m-late', { start: '2026-11-01T08:00:00Z' }),
				listed('m-canceled', { state: 'canceled', start: '2026-09-30T08:00:00Z' }),
				listed('m-early', { state: 'ongoing', start: '2026-09-25T08:00:00Z' }),
			]),
		]);
		expect(ids(outputs)).toEqual(['m-early', 'm-late', 'm-ended']);
		expect(outputs[1]).toEqual({
			...SUMMARY_OUTPUT,
			id: 'm-late',
			start: '2026-11-01T08:00:00.000Z',
			startLocal: '2026-11-01 09:00 Europe/Berlin',
		});
		expect(Object.keys(outputs[0])).toEqual(Object.keys(SUMMARY_OUTPUT));
	});

	it('gives a recurring meeting one item by default, with its ongoing or next instance', async () => {
		const outputs = await getMany({}, [
			list([
				listedInstance('m-series', { start: '2026-11-16T08:00:00Z', state: 'ongoing' }),
				listedInstance('m-series', { start: '2026-11-23T08:00:00Z' }),
				listed('m-single', { start: '2026-12-01T08:00:00Z' }),
			]),
		]);
		expect(ids(outputs)).toEqual(['m-series', 'm-single']);
		expect(outputs[0]).toMatchObject({
			start: '2026-11-16T08:00:00.000Z',
			state: 'ongoing',
			recurrenceRule: RECURRENCE_RULE,
			externallyManaged: false,
			guestLinkIds: [],
		});
		expect(outputs[0]).not.toHaveProperty('nextInstance');
	});

	it('takes the entry that alfaview lists first for a meeting, also when a later entry starts earlier', async () => {
		const outputs = await getMany({}, [
			list([
				listedInstance('m-series', { start: '2026-11-23T08:00:00Z' }),
				listedInstance('m-series', { start: '2026-11-16T08:00:00Z' }),
			]),
		]);
		expect(ids(outputs)).toEqual(['m-series']);
		expect(outputs[0]).toMatchObject({ start: '2026-11-23T08:00:00.000Z' });
	});

	it('shows a series whose current instance ended early with that instance, not with a later one', async () => {
		const outputs = await getMany({}, [
			list([
				listedInstance('m-series', { state: 'ended', start: '2026-11-16T08:00:00Z' }),
				listedInstance('m-series', { start: '2026-11-23T08:00:00Z' }),
			]),
		]);
		expect(ids(outputs)).toEqual(['m-series']);
		expect(outputs[0]).toMatchObject({ state: 'ended', start: '2026-11-16T08:00:00.000Z' });
	});

	it('gives every listed occurrence an item with Include Every Occurrence', async () => {
		const outputs = await getMany({ filters: { includeEveryOccurrence: true } }, [
			list([
				listedInstance('m-series', { start: '2026-11-16T08:00:00Z' }),
				listedInstance('m-series', { start: '2026-11-23T08:00:00Z' }),
				listed('m-single', { start: '2026-11-20T08:00:00Z' }),
			]),
		]);
		expect(ids(outputs)).toEqual(['m-series', 'm-single', 'm-series']);
		expect(outputs.map((output) => output.start)).toEqual([
			'2026-11-16T08:00:00.000Z',
			'2026-11-20T08:00:00.000Z',
			'2026-11-23T08:00:00.000Z',
		]);
		expect(outputs[2]).not.toHaveProperty('nextInstance');
	});

	it('offers Include Every Occurrence after Include Canceled Meetings, off by default', () => {
		const filters = meetingResource.fields.find(
			(field) =>
				field.name === 'filters' && field.displayOptions?.show?.operation?.includes('getAll'),
		);
		const options = (filters?.options ?? []) as { name: string }[];
		expect(options.map((option) => option.name)).toEqual([
			'from',
			'includeCanceled',
			'includeEveryOccurrence',
			'title',
			'to',
		]);
		expect(options[2]).toEqual({
			displayName: 'Include Every Occurrence',
			name: 'includeEveryOccurrence',
			type: 'boolean',
			default: false,
			description:
				'Whether each occurrence of a recurring meeting is found. Off: a recurring meeting is found once, with its ongoing or next occurrence.',
		});
	});

	it('shows Start and End of the meetings found in the time zone of the workflow', async () => {
		const outputs = await getMany({}, [list([listed('m-1')])], 'America/New_York');
		expect(outputs[0]).toMatchObject(NEW_YORK_TIMES);
	});

	it('matches titles that contain the text, case-insensitive, exact titles first', async () => {
		const outputs = await getMany({ filters: { title: ' Quarterly REVIEW ' } }, [
			list([
				listed('m-partial', { title: 'Quarterly Review Prep', start: '2026-10-01T08:00:00Z' }),
				listed('m-other', { title: 'Budget Planning' }),
				listed('m-exact', { title: 'quarterly review', start: '2026-10-30T08:00:00Z' }),
			]),
		]);
		expect(ids(outputs)).toEqual(['m-exact', 'm-partial']);
	});

	it('puts an exact title before a partial one even when it ended, and meetings without a start last', async () => {
		const outputs = await getMany({ filters: { title: 'review' } }, [
			list([
				listed('m-no-start', { title: 'Review', start: undefined }),
				listed('m-partial', { title: 'Review Prep', start: '2026-09-01T08:00:00Z' }),
				listed('m-exact-ended', { title: 'Review', state: 'ended', start: '2026-10-30T08:00:00Z' }),
				listed('m-exact', { title: 'Review', start: '2026-10-30T08:00:00Z' }),
			]),
		]);
		expect(ids(outputs)).toEqual(['m-exact', 'm-no-start', 'm-exact-ended', 'm-partial']);
	});

	it('sends From and To in UTC when both are set, a time without an offset in the workflow time zone', async () => {
		const outputs = await getMany(
			{ filters: { from: '2026-10-12T08:00:00+02:00', to: '2026-10-12 20:00' } },
			[list([listed('m-1')], { from: '2026-10-12T06:00:00.000Z', to: '2026-10-12T18:00:00.000Z' })],
		);
		expect(ids(outputs)).toEqual(['m-1']);
	});

	it.each([
		['only From', { from: '2026-10-12T08:00:00Z' }, { from: '2026-10-12T08:00:00.000Z' }],
		['only To', { to: '2026-10-12T08:00:00Z', from: '' }, { to: '2026-10-12T08:00:00.000Z' }],
	])('sends %s and no bound for the other side', async (_case, filters, query) => {
		const outputs = await getMany({ filters }, [list([listed('m-1')], query)]);
		expect(ids(outputs)).toEqual(['m-1']);
	});

	it.each([
		[
			{ filters: { from: '2026-10-12T08:00:00Z', to: '2026-10-11T08:00:00Z' } },
			'To must be after From.',
		],
		[{ filters: { from: 'yesterday', to: '2026-10-11T08:00:00Z' } }, unrecognizedDateTime('From')],
		[{ filters: { includeCanceled: 'maybe' } }, 'Include Canceled Meetings must be true or false.'],
		[
			{ filters: { includeEveryOccurrence: 'maybe' } },
			'Include Every Occurrence must be true or false.',
		],
		[{ filters: { title: {} } }, 'Title must be text.'],
		[{ limit: 0 }, 'Limit must be 1 or more.'],
	])('refuses %p before any request', async (parameters, message) => {
		const error = await errorOf(getMany(parameters, []));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it('includes canceled meetings when asked', async () => {
		const outputs = await getMany({ filters: { includeCanceled: 'true' } }, [
			list([listed('m-canceled', { state: 'canceled' })]),
		]);
		expect(ids(outputs)).toEqual(['m-canceled']);
	});

	it('applies the limit after the sort, 50 by default', async () => {
		const meetings = Array.from({ length: 60 }, (_value, index) =>
			listed(`m-${String(index).padStart(2, '0')}`, {
				start: new Date(Date.parse('2026-10-01T08:00:00Z') + (59 - index) * 3600000).toISOString(),
			}),
		);
		const byDefault = await getMany({}, [list(meetings)]);
		expect(byDefault).toHaveLength(50);
		expect(byDefault[0].id).toBe('m-59');

		const limited = await getMany({ limit: 2 }, [list(meetings)]);
		expect(ids(limited)).toEqual(['m-59', 'm-58']);
	});

	it('gives no item when nothing matches', async () => {
		expect(
			await getMany({ filters: { title: 'Review' } }, [
				list([listed('m-1', { title: 'Budget Planning' })]),
			]),
		).toEqual([]);
	});

	it('shows alfaview errors', async () => {
		const error = await errorOf(
			getMany({}, [
				{ method: 'GET', path: '/v2/meetings', respond: { status: 403, body: problem403 } },
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ httpCode: '403' });
	});
});

describe('Meeting > Update', () => {
	const update = (
		updateFields: Record<string, unknown>,
		requests: ExpectedRequest[] = [],
		timezone?: string,
	) => run('update', { meetingId: locator(MEETING_ID), updateFields }, requests, timezone);

	/** Runs Meeting > Update with Allow Externally Managed Meeting on. */
	const updateWithOptIn = (updateFields: Record<string, unknown>, requests: ExpectedRequest[]) =>
		run(
			'update',
			{ meetingId: locator(MEETING_ID), allowExternallyManaged: true, updateFields },
			requests,
		);

	const patchRequests = (body: object, stored: ApiMeeting = meeting()): ExpectedRequest[] => [
		{ method: 'PATCH', path: MEETING_PATH, body, respond: { status: 204 } },
		...outputReads(stored),
	];

	it('reads the meeting once, then sends only the title when only the title changes', async () => {
		const output = await update({ title: ' Quarterly Review (moved) ', start: '', agenda: null }, [
			meetingRead(),
			...patchRequests({ title: 'Quarterly Review (moved)' }),
		]);
		expect(output).toEqual([MEETING_OUTPUT]);
	});

	it.each([
		['a new title', { title: 'Renamed' }],
		['a new start, with the same read for the current end', { start: '2026-10-12T07:30:00Z' }],
		['a new recurrence', { repeat: 'WEEKLY' }],
	])(
		'refuses an externally managed meeting by default for %s, after one read and without the update',
		async (_case, updateFields) => {
			const error = await errorOf(
				update(updateFields, [meetingRead({ status: 200, body: managedMeeting() })]),
			);
			expect(error).toBeInstanceOf(NodeOperationError);
			expect(error.message).toBe(EXTERNALLY_MANAGED_MESSAGE);
		},
	);

	it.each([
		['externallyManaged false', { recurrenceRule: RECURRENCE_RULE, externallyManaged: false }],
		['no externallyManaged, a meeting that does not recur', {}],
	])('changes a meeting with %s by default', async (_case, fields) => {
		await update({ title: 'Renamed' }, [
			meetingRead({ status: 200, body: meeting(fields) }),
			...patchRequests({ title: 'Renamed' }),
		]);
	});

	it('changes an externally managed meeting with Allow Externally Managed Meeting, without reading it for a title', async () => {
		const [output] = await updateWithOptIn(
			{ title: 'Renamed' },
			patchRequests({ title: 'Renamed' }, managedMeeting()),
		);
		expect(output).toMatchObject({ title: 'Quarterly Review', externallyManaged: true });
	});

	it('reads an externally managed meeting once with Allow Externally Managed Meeting, for the current end of a new start', async () => {
		await updateWithOptIn({ start: '2026-10-12T07:30:00Z' }, [
			meetingRead({ status: 200, body: managedMeeting() }),
			...patchRequests({ start: '2026-10-12T07:30:00.000Z' }, managedMeeting()),
		]);
	});

	it('checks start and end together without reading the meeting when both are set and Allow Externally Managed Meeting is on', async () => {
		await updateWithOptIn(
			{ start: '2026-10-19T08:00:00Z', end: '2026-10-19T09:00:00Z' },
			patchRequests({ start: '2026-10-19T08:00:00.000Z', end: '2026-10-19T09:00:00.000Z' }),
		);
	});

	it('refuses an Allow Externally Managed Meeting value that is not true or false before any request', async () => {
		const error = await errorOf(
			run('update', {
				meetingId: locator(MEETING_ID),
				allowExternallyManaged: 'maybe',
				updateFields: { title: 'Renamed' },
			}),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('Allow Externally Managed Meeting must be true or false.');
	});

	it('offers Allow Externally Managed Meeting before Update Fields, off by default', () => {
		const fields = topLevelFields('update');
		expect(fields.map((field) => field.name)).toEqual([
			'meetingId',
			'allowExternallyManaged',
			'updateFields',
		]);
		expect(fields[1]).toMatchObject(allowExternallyManagedParameter('changes'));
	});

	it('checks a new start against the current end, then sends only the start', async () => {
		await update({ start: '2026-10-12T09:30:00+02:00' }, [
			meetingRead(),
			...patchRequests({ start: '2026-10-12T07:30:00.000Z' }),
		]);
	});

	it('checks a new end against the current start, then sends only the end', async () => {
		await update({ end: '2026-10-12T10:00:00Z' }, [
			meetingRead(),
			...patchRequests({ end: '2026-10-12T10:00:00.000Z' }),
		]);
	});

	it('refuses a new start after the current end, without sending the update', async () => {
		const error = await errorOf(update({ start: '2026-10-12T09:30:00Z' }, [meetingRead()]));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('End must be after Start.');
	});

	it('refuses a new end more than 24 hours after the current start', async () => {
		const error = await errorOf(update({ end: '2026-10-13T08:01:00Z' }, [meetingRead()]));
		expect(error.message).toBe('End must be at most 24 hours after Start.');
	});

	it('checks start and end together and reads the meeting once by default when both are set', async () => {
		await update(
			{ start: '2026-10-19T08:00:00Z', end: '2026-10-19T09:00:00Z', timezone: 'europe/berlin' },
			[
				meetingRead(),
				...patchRequests({
					start: '2026-10-19T08:00:00.000Z',
					end: '2026-10-19T09:00:00.000Z',
					timezone: 'Europe/Berlin',
				}),
			],
		);
	});

	it('reads a local Start and End in the Time Zone field, sends it, and shows the output in it', async () => {
		const [output] = await update(
			{ start: '2026-10-19 10:00', end: '19.10.2026 11:00', timezone: 'America/New_York' },
			[
				meetingRead(),
				...patchRequests({
					start: '2026-10-19T14:00:00.000Z',
					end: '2026-10-19T15:00:00.000Z',
					timezone: 'America/New_York',
				}),
			],
			'Asia/Tokyo',
		);
		expect(output).toMatchObject(NEW_YORK_TIMES);
	});

	it.each([
		[
			'the time zone of the workflow',
			'America/New_York',
			['2026-10-19T14:00:00.000Z', '2026-10-19T15:00:00.000Z'],
		],
		[
			'Europe/Berlin when the workflow gives DEFAULT',
			'DEFAULT',
			['2026-10-19T08:00:00.000Z', '2026-10-19T09:00:00.000Z'],
		],
	])(
		'reads a local Start and End in %s when Time Zone is empty, and sends no time zone',
		async (_case, workflowZone, [start, end]) => {
			await update(
				{ start: '2026-10-19 10:00', end: '2026-10-19 11:00', timezone: '' },
				[meetingRead(), ...patchRequests({ start, end })],
				workflowZone,
			);
		},
	);

	it('sends Local as the time zone, and reads and shows Start and End in the workflow zone', async () => {
		const [output] = await update(
			{ start: '2026-10-19 10:00', end: '2026-10-19 11:00', timezone: 'Local' },
			[
				meetingRead(),
				...patchRequests({
					start: '2026-10-19T14:00:00.000Z',
					end: '2026-10-19T15:00:00.000Z',
					timezone: 'Local',
				}),
			],
			'America/New_York',
		);
		expect(output).toMatchObject(NEW_YORK_TIMES);
	});

	it('refuses a local time that the clocks skip before any request', async () => {
		const error = await errorOf(update({ start: '2027-03-28 02:30', end: '2027-03-28 04:00' }));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(
			'Start: 2027-03-28 02:30 does not exist in Europe/Berlin, because the clocks go forward at that time. Use a later time, or give the time with an offset.',
		);
	});

	it('refuses an unknown time zone before it reads Start', async () => {
		const error = await errorOf(update({ start: 'tomorrow', timezone: 'Mars/Base' }));
		expect(error.message).toBe(
			'Time Zone is not a valid time zone. Use a name such as Europe/Berlin.',
		);
	});

	it('refuses a new time in the past before any request', async () => {
		const error = await errorOf(
			update({ start: '2026-09-20T08:00:00Z', end: '2026-09-20T09:00:00Z' }),
		);
		expect(error.message).toBe('End is in the past. Choose a time in the future.');
	});

	it('asks for both bounds when the current meeting has no readable end', async () => {
		const error = await errorOf(
			update({ start: '2026-10-12T07:00:00Z' }, [
				meetingRead({ status: 200, body: meeting({ end: '0001-01-01T00:00:00Z' }) }),
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error.message).toBe(
			'alfaview did not return the current start and end of the meeting. Set both Start and End.',
		);
	});

	it('sends agenda and early access minutes, also 0', async () => {
		await update({ agenda: 'New agenda.', earlyAccessMinutes: '0' }, [
			meetingRead(),
			...patchRequests({ agenda: 'New agenda.', earlyAccessMinutes: 0 }),
		]);
	});

	describe('a recurrence', () => {
		it('counts a recurrence alone as a change: reads the meeting once, then sends only the rule', async () => {
			const stored = meeting({ recurrenceRule: 'FREQ=MONTHLY;COUNT=6', externallyManaged: false });
			const [output] = await update({ repeat: 'MONTHLY', endsAfter: 6 }, [
				meetingRead(),
				...patchRequests({ recurrenceRule: 'FREQ=MONTHLY;COUNT=6' }, stored),
			]);
			expect(output).toMatchObject({
				recurrenceRule: 'FREQ=MONTHLY;COUNT=6',
				externallyManaged: false,
			});
		});

		it('sends a Recurrence Rule as written, and does not read Repeat, Every, Ends After and Until', async () => {
			await update(
				{
					recurrenceRule: 'FREQ=WEEKLY;BYDAY=MO,WE',
					repeat: 'DAILY',
					every: 0,
					endsAfter: 5,
					until: 'next Friday',
				},
				[meetingRead(), ...patchRequests({ recurrenceRule: 'FREQ=WEEKLY;BYDAY=MO,WE' })],
			);
		});

		it('reads an Until with a date only as the end of that day in the Time Zone field, and sends it with the new times', async () => {
			await update(
				{
					start: '2026-10-19T08:00:00Z',
					end: '2026-10-19T09:00:00Z',
					timezone: 'America/New_York',
					repeat: 'WEEKLY',
					until: '2026-12-31',
				},
				[
					meetingRead(),
					...patchRequests({
						start: '2026-10-19T08:00:00.000Z',
						end: '2026-10-19T09:00:00.000Z',
						timezone: 'America/New_York',
						recurrenceRule: 'FREQ=WEEKLY;UNTIL=20270101T045959Z',
					}),
				],
				'Asia/Tokyo',
			);
		});

		it('reads an Until with a date only in the time zone of the workflow when Time Zone is empty', async () => {
			await update({ repeat: 'DAILY', every: 2, until: '2026-12-31' }, [
				meetingRead(),
				...patchRequests({ recurrenceRule: 'FREQ=DAILY;INTERVAL=2;UNTIL=20261231T225959Z' }),
			]);
		});

		it('changes the rule of an externally managed meeting with Allow Externally Managed Meeting, without a read before', async () => {
			await updateWithOptIn(
				{ recurrenceRule: 'FREQ=WEEKLY;BYDAY=TU' },
				patchRequests({ recurrenceRule: 'FREQ=WEEKLY;BYDAY=TU' }, managedMeeting()),
			);
		});

		it.each(RECURRENCE_REFUSALS)(
			'refuses %s before any request',
			async (_case, updateFields, message) => {
				const error = await errorOf(update(updateFields));
				expect(error).toBeInstanceOf(NodeOperationError);
				expect(error.message).toBe(message);
			},
		);

		it.each(UNTIL_BEFORE_START_REFUSALS)(
			'refuses %s with a new Start, before any request',
			async (_case, recurrence, message) => {
				const error = await errorOf(
					update({
						start: '2026-10-12T10:00:00+02:00',
						end: '2026-10-12T11:00:00+02:00',
						...recurrence,
					}),
				);
				expect(error).toBeInstanceOf(NodeOperationError);
				expect(error.message).toBe(message);
			},
		);

		it('leaves an Until before the current start to alfaview when the step has no Start', async () => {
			await update({ repeat: 'WEEKLY', until: '2026-10-11' }, [
				meetingRead(),
				...patchRequests({ recurrenceRule: 'FREQ=WEEKLY;UNTIL=20261011T215959Z' }),
			]);
		});

		it('offers Repeat, Every, Ends After, Until and Recurrence Rule in Update Fields, sorted by label', () => {
			const entries = collectionEntries('update', 'updateFields');
			expect(entries.map((entry) => entry.name)).toEqual([
				'agenda',
				'earlyAccessMinutes',
				'end',
				'endsAfter',
				'every',
				'recurrenceRule',
				'repeat',
				'start',
				'timezone',
				'title',
				'until',
			]);
			const expected = recurrenceParameters(UPDATE_REPEAT_DESCRIPTION, 'Update Fields > Time Zone');
			for (const [name, parameter] of Object.entries(expected)) {
				expect(entries.find((entry) => entry.name === name)).toEqual(parameter);
			}
			expect(entries.find((entry) => entry.name === 'earlyAccessMinutes')).toEqual(
				EARLY_ACCESS_PARAMETER,
			);
		});
	});

	it.each([[{}], [{ title: '  ', earlyAccessMinutes: '' }]])(
		'refuses the Update Fields %p before any request: no field to change',
		async (updateFields) => {
			const error = await errorOf(update(updateFields));
			expect(error).toBeInstanceOf(NodeOperationError);
			expect(error.message).toBe('Choose at least one field to change.');
		},
	);

	it('requires a meeting before the fields', async () => {
		const error = await errorOf(run('update', { updateFields: { title: 'x' } }));
		expect(error.message).toBe('Meeting is required.');
	});

	it.each([
		[
			'the read',
			() => update({ title: 'Renamed' }, [meetingRead({ status: 404, body: problem404 })]),
		],
		[
			'the update with Allow Externally Managed Meeting',
			() =>
				updateWithOptIn({ title: 'Renamed' }, [
					{
						method: 'PATCH',
						path: MEETING_PATH,
						body: { title: 'Renamed' },
						respond: { status: 404, body: problem404 },
					},
				]),
		],
	])(
		'names the meeting when alfaview cannot find it at %s or the credential did not create it',
		async (_case, runUpdate) => {
			const error = await errorOf(runUpdate());
			expect(error).toMatchObject({
				message:
					"alfaview could not find the meeting. It was deleted, or the API key's user cannot see it.",
				httpCode: '404',
			});
		},
	);

	// alfaview answers 422 for a meeting that cannot change, such as a meeting that ended. The detail
	// is a sample.
	it('shows the alfaview error when the meeting cannot change', async () => {
		const error = await errorOf(
			update({ title: 'Renamed' }, [
				meetingRead(),
				{
					method: 'PATCH',
					path: MEETING_PATH,
					body: { title: 'Renamed' },
					respond: {
						status: 422,
						body: { title: 'Unprocessable Entity', status: 422, detail: 'meeting has ended' },
					},
				},
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message: 'alfaview could not process the input: meeting has ended.',
			httpCode: '422',
		});
	});
});
