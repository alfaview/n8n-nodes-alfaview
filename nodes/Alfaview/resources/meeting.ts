// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Meeting > Cancel, Create, Get, Get Many and Update. Get gives one meeting with its join URLs.
// Get Many gives each meeting as a summary without join URLs, so that all its items have the same
// fields.
import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { readRequiredString } from '../domain/guestLinks';
import {
	byRelevance,
	checkSchedule,
	firstEntryOfEachMeeting,
	getMeeting,
	getMeetingOutput,
	listMeetings,
	mapMeetingSummary,
	meetingPath,
	readMeetingId,
	readRecurrence,
	titleMatches,
	type ApiMeeting,
	type MeetingOutput,
	type MeetingSummaryOutput,
} from '../domain/meetings';
import {
	CREATE_MEETING_TIME_ZONE_DESCRIPTION,
	dateTimeField,
	meetingLocator,
	readCollection,
	readLimit,
	readLocator,
	returnAllFields,
	showFor,
	timeZoneField,
	UPDATE_MEETING_TIME_ZONE_DESCRIPTION,
	type ResourceDescription,
} from '../fields';
import type { Lookups } from '../lookups';
import { withPersonalDataOption } from '../personalData';
import { externallyManagedMessage, isExternallyManaged } from '../shared/meetings';
import { normalizeTimestamp, platformTimeZone, stepTimeZone } from '../shared/time';
import { InvalidInputError, readBackCreated, responseError } from '../transport/errors';
import { apiRequest } from '../transport/request';
import {
	compact,
	readBoolean,
	readDateTime,
	readInteger,
	readString,
	readTimeZone,
} from '../values/inputs';

const RESOURCE = 'meeting';

const EARLY_ACCESS_LABEL = 'Early Access (Minutes)';

/**
 * Label of the Update and Cancel opt-in for a recurring meeting that another system manages
 * ({@link isExternallyManaged}).
 */
const ALLOW_EXTERNALLY_MANAGED_LABEL = 'Allow Externally Managed Meeting';

const END_DESCRIPTION = 'At most 24 hours after the start.';

// The places of the Time Zone field, which the help of the date fields names.
const CREATE_TIME_ZONE_PLACE = 'Additional Fields > Time Zone';
const UPDATE_TIME_ZONE_PLACE = 'Update Fields > Time Zone';

const operationProperty: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: [RESOURCE] } },
	options: [
		{
			name: 'Cancel',
			value: 'cancel',
			description: 'Cancel a meeting',
			action: 'Cancel a meeting',
		},
		{
			name: 'Create',
			value: 'create',
			description: 'Schedule a meeting',
			action: 'Create a meeting',
		},
		{
			name: 'Get',
			value: 'get',
			description: 'Get a meeting with its join URLs',
			action: 'Get a meeting',
		},
		{
			name: 'Get Many',
			value: 'getAll',
			description: 'Retrieve a list of meetings',
			action: 'Get many meetings',
		},
		{
			name: 'Update',
			value: 'update',
			description: 'Change the title, time or agenda of a meeting',
			action: 'Update a meeting',
		},
	],
	default: 'create',
};

// Fields

function agendaField(): INodeProperties {
	return {
		displayName: 'Agenda',
		name: 'agenda',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
		description: 'Plain text. HTML is not allowed.',
	};
}

function earlyAccessField(): INodeProperties {
	return {
		displayName: EARLY_ACCESS_LABEL,
		name: 'earlyAccessMinutes',
		type: 'number',
		typeOptions: { minValue: 0, maxValue: 30 },
		default: 0,
		description:
			'People without moderator or administrator permissions can join this many minutes early, 0 to 30. Moderators and administrators can always join 30 minutes early.',
	};
}

const CREATE_REPEAT_DESCRIPTION =
	"Leave empty for a single meeting. Weekly repeats on the weekday of Start, and Monthly on its day of the month, in the meeting's time zone.";

/** The description of Repeat in Update: the rule of a recurring meeting cannot be removed. */
const UPDATE_REPEAT_DESCRIPTION = `${CREATE_REPEAT_DESCRIPTION} A recurring meeting cannot stop repeating.`;

/**
 * Returns the recurrence fields of Create and Update, each its own entry of the collection, so
 * that the entries stay sorted by label. Repeat, Every, Ends After and Until build the rule, and
 * Recurrence Rule overrides them ({@link readRecurrence}). The values of Repeat are the FREQ
 * values of an RFC 5545 rule. `zoneField` is the place of the Time Zone field, which reads Until.
 */
function recurrenceFields(repeatDescription: string, zoneField: string) {
	return {
		endsAfter: {
			displayName: 'Ends After (Occurrences)',
			name: 'endsAfter',
			type: 'number',
			typeOptions: { minValue: 1 },
			default: 1,
			description:
				'The number of occurrences. Leave it and Until empty for a series without an end.',
		},
		every: {
			displayName: 'Every',
			name: 'every',
			type: 'number',
			typeOptions: { minValue: 1 },
			default: 1,
			description: 'Repeat every this many days, weeks, months or years. Default 1.',
		},
		recurrenceRule: {
			displayName: 'Recurrence Rule',
			name: 'recurrenceRule',
			type: 'string',
			default: '',
			description:
				'An RFC 5545 rule, such as FREQ=WEEKLY;BYDAY=MO,WE. It overrides Repeat, Every, Ends After and Until.',
		},
		repeat: {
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
			description: repeatDescription,
		},
		until: dateTimeField({
			displayName: 'Until',
			name: 'until',
			description: 'The last day on which an occurrence starts. Not together with Ends After.',
			zoneField,
		}),
	} satisfies Record<string, INodeProperties>;
}

const createRecurrence = recurrenceFields(CREATE_REPEAT_DESCRIPTION, CREATE_TIME_ZONE_PLACE);
const updateRecurrence = recurrenceFields(UPDATE_REPEAT_DESCRIPTION, UPDATE_TIME_ZONE_PLACE);

const cancelFields: INodeProperties[] = [
	meetingLocator({ required: true }),
	{
		displayName: 'Notify Invitees',
		name: 'sendNotification',
		type: 'boolean',
		default: false,
		description: 'Whether alfaview emails the creator and all invitees',
	},
	{
		displayName: ALLOW_EXTERNALLY_MANAGED_LABEL,
		name: 'allowExternallyManaged',
		type: 'boolean',
		default: false,
		description:
			'Whether the step also cancels a recurring meeting that another system manages, such as an alfaview add-in of a calendar program. That system can overwrite the change.',
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		options: [
			{
				displayName: 'Reason',
				name: 'reason',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				description: 'Plain text. HTML is not allowed.',
			},
		],
	},
];

const createFields: INodeProperties[] = [
	{
		displayName:
			"The meeting belongs to the user of this credential and does not show up for other users, for example your advisors. alfaview adds four group links (moderator, participant, guest, spectator). For appointments in an advisor's own room, use Guest Link > Create instead.",
		name: 'meetingCreateNotice',
		type: 'notice',
		default: '',
	},
	{
		displayName: 'Title',
		name: 'title',
		type: 'string',
		default: '',
		required: true,
	},
	dateTimeField({
		displayName: 'Start',
		name: 'start',
		required: true,
		zoneField: CREATE_TIME_ZONE_PLACE,
	}),
	dateTimeField({
		displayName: 'End',
		name: 'end',
		required: true,
		description: END_DESCRIPTION,
		zoneField: CREATE_TIME_ZONE_PLACE,
	}),
	{
		displayName: 'Enable Waiting Room',
		name: 'waitingRoomEnabled',
		type: 'boolean',
		default: false,
		description: 'Whether participants wait until a moderator lets them in',
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		options: [
			agendaField(),
			earlyAccessField(),
			createRecurrence.endsAfter,
			createRecurrence.every,
			{
				displayName: 'Passcode Required',
				name: 'passcodeRequired',
				type: 'boolean',
				default: false,
				description: 'Whether everyone who joins must enter the passcode of the meeting',
			},
			createRecurrence.recurrenceRule,
			createRecurrence.repeat,
			timeZoneField(CREATE_MEETING_TIME_ZONE_DESCRIPTION),
			createRecurrence.until,
			{
				displayName: 'Waiting Room Welcome Note',
				name: 'waitingRoomWelcomeNote',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				description: 'Shown to people in the waiting room',
			},
		],
	},
];

const getManyFields: INodeProperties[] = [
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		options: [
			dateTimeField({
				displayName: 'From',
				name: 'from',
				description: 'Matches meetings that end at or after this time.',
			}),
			{
				displayName: 'Include Canceled Meetings',
				name: 'includeCanceled',
				type: 'boolean',
				default: false,
				description: 'Whether canceled meetings are found too',
			},
			{
				displayName: 'Include Every Occurrence',
				name: 'includeEveryOccurrence',
				type: 'boolean',
				default: false,
				description:
					'Whether each occurrence of a recurring meeting is found. Off: a recurring meeting is found once, with its ongoing or next occurrence.',
			},
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				default: '',
				description: 'Matches titles that contain this text. Case does not matter.',
			},
			dateTimeField({
				displayName: 'To',
				name: 'to',
				description: 'Matches meetings that start at or before this time.',
			}),
		],
	},
];

const updateFields: INodeProperties[] = [
	meetingLocator({ required: true }),
	{
		displayName: ALLOW_EXTERNALLY_MANAGED_LABEL,
		name: 'allowExternallyManaged',
		type: 'boolean',
		default: false,
		description:
			'Whether the step also changes a recurring meeting that another system manages, such as an alfaview add-in of a calendar program. That system can overwrite the change.',
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		options: [
			agendaField(),
			earlyAccessField(),
			dateTimeField({
				displayName: 'End',
				name: 'end',
				description: END_DESCRIPTION,
				zoneField: UPDATE_TIME_ZONE_PLACE,
			}),
			updateRecurrence.endsAfter,
			updateRecurrence.every,
			updateRecurrence.recurrenceRule,
			updateRecurrence.repeat,
			dateTimeField({ displayName: 'Start', name: 'start', zoneField: UPDATE_TIME_ZONE_PLACE }),
			timeZoneField(UPDATE_MEETING_TIME_ZONE_DESCRIPTION),
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				default: '',
			},
			updateRecurrence.until,
		],
	},
];

// Runners

/**
 * Returns the time zone of the workflow: the default of the Time Zone field, and the time zone of
 * the operations without one.
 */
function timeZoneOf(ctx: IExecuteFunctions): string {
	return platformTimeZone(ctx.getTimezone());
}

function readEarlyAccess(value: unknown): number | undefined {
	return readInteger(value, EARLY_ACCESS_LABEL, { min: 0, max: 30 });
}

function requiredDateTime(value: unknown, label: string, timeZone: string): string {
	const dateTime = readDateTime(value, label, timeZone);
	if (dateTime === undefined) throw new InvalidInputError(`${label} is required.`);
	return dateTime;
}

/** Returns the opt-in of Update and Cancel: `false` when it is missing or empty. */
function readAllowExternallyManaged(ctx: IExecuteFunctions, itemIndex: number): boolean {
	return (
		readBoolean(
			ctx.getNodeParameter('allowExternallyManaged', itemIndex, false),
			ALLOW_EXTERNALLY_MANAGED_LABEL,
		) ?? false
	);
}

/**
 * Refuses a meeting that another system manages: that system can overwrite a change, so Update
 * and Cancel change or cancel it only with the opt-in.
 */
function checkNotExternallyManaged(meeting: ApiMeeting): void {
	if (isExternallyManaged(meeting)) {
		throw new InvalidInputError(externallyManagedMessage(ALLOW_EXTERNALLY_MANAGED_LABEL));
	}
}

/**
 * Cancels the meeting, then reads it back: the output shows the state `canceled`. Unless Allow
 * Externally Managed Meeting is on, the operation reads the meeting first and refuses a recurring
 * meeting that another system manages, without the cancellation: that system can overwrite it.
 * With the opt-in, nothing is read before the cancellation. The operation has no date input, so
 * its local times use the time zone of the workflow.
 */
async function cancel(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<MeetingOutput> {
	const meetingId = readMeetingId(readLocator(ctx, 'meetingId', itemIndex));
	const sendNotification =
		readBoolean(ctx.getNodeParameter('sendNotification', itemIndex, false), 'Notify Invitees') ??
		false;
	const additionalFields = readCollection(ctx, 'additionalFields', itemIndex);
	const reason = readString(additionalFields.reason, 'Reason');
	const allowExternallyManaged = readAllowExternallyManaged(ctx, itemIndex);

	if (!allowExternallyManaged) {
		checkNotExternallyManaged(await getMeeting(ctx, meetingId));
	}
	await apiRequest(ctx, {
		method: 'POST',
		path: `${meetingPath(meetingId)}/cancellation`,
		body: compact({ sendNotification, reason }),
	});
	return getMeetingOutput(ctx, lookups, meetingId, timeZoneOf(ctx));
}

/**
 * Returns the error for a new meeting that cannot be read back. The meeting exists, so a retry
 * duplicates it.
 */
export function createdButNotReadMessage(meetingId: string): string {
	return `alfaview created the meeting ${meetingId}, but reading it back failed. Do not retry this execution: a retry creates a second meeting. Use Meeting > Get with this ID to get the join URLs.`;
}

/**
 * Checks the schedule, creates the meeting, then reads it back for its join URLs. alfaview always
 * adds four default group links, and `roomFeatures: {}` keeps the default features. Once the
 * meeting is saved, no error of the read back may ask for a retry. The permission group names are
 * part of that read: the flat join URL outputs need them.
 *
 * The Time Zone field reads Start, End and Until without an offset (stepTimeZone), and alfaview
 * shows the meeting times to invitees in it. It is read first, so an invalid name gives its own
 * message. `Local` is sent to alfaview as it is, but reads the times in the time zone of the
 * workflow. The local times of the output use the same zone as the inputs. Repeat, Every, Ends
 * After and Until build a recurrence rule, and a Recurrence Rule overrides them (readRecurrence):
 * with a rule, Start is the start of the first occurrence, and End minus Start the length of each.
 */
async function create(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<MeetingOutput> {
	const title = readRequiredString(ctx.getNodeParameter('title', itemIndex, ''), 'Title');
	const additionalFields = readCollection(ctx, 'additionalFields', itemIndex);
	const chosenTimeZone = readTimeZone(additionalFields.timezone);
	const stepZone = stepTimeZone(chosenTimeZone, ctx.getTimezone());
	const start = requiredDateTime(ctx.getNodeParameter('start', itemIndex, ''), 'Start', stepZone);
	const end = requiredDateTime(ctx.getNodeParameter('end', itemIndex, ''), 'End', stepZone);
	const timezone = chosenTimeZone ?? timeZoneOf(ctx);
	const waitingRoomEnabled =
		readBoolean(
			ctx.getNodeParameter('waitingRoomEnabled', itemIndex, false),
			'Enable Waiting Room',
		) ?? false;
	const waitingRoomWelcomeNote = readString(
		additionalFields.waitingRoomWelcomeNote,
		'Waiting Room Welcome Note',
	);
	const agenda = readString(additionalFields.agenda, 'Agenda');
	const earlyAccessMinutes = readEarlyAccess(additionalFields.earlyAccessMinutes);
	const passcodeRequired = readBoolean(additionalFields.passcodeRequired, 'Passcode Required');
	const now = Date.now();
	const recurrenceRule = readRecurrence(additionalFields, stepZone, now, start);
	checkSchedule(start, end, now);

	const { data } = await apiRequest<{ id?: unknown }>(ctx, {
		method: 'POST',
		path: '/v2/meetings',
		body: compact({
			title,
			start,
			end,
			timezone,
			roomFeatures: {},
			waitingRoomEnabled,
			waitingRoomWelcomeNote,
			agenda,
			earlyAccessMinutes,
			passcodeRequired,
			recurrenceRule,
		}),
	});
	if (typeof data?.id !== 'string' || data.id === '') {
		throw responseError(ctx.getNode(), 'alfaview did not return the ID of the new meeting.');
	}
	const meetingId = data.id;
	return readBackCreated(ctx.getNode(), createdButNotReadMessage(meetingId), () =>
		getMeetingOutput(ctx, lookups, meetingId, stepZone),
	);
}

/** Reads the meeting. Its local times use the time zone of the workflow. */
async function get(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<MeetingOutput> {
	const meetingId = readMeetingId(readLocator(ctx, 'meetingId', itemIndex));
	return getMeetingOutput(ctx, lookups, meetingId, timeZoneOf(ctx));
}

/**
 * Lists the meetings of the API key's user, filters by title and state, and sorts the best match
 * first. From and To each limit the list on their side, and either can stay empty: alfaview keeps
 * the meetings that end at or after From and start at or before To, with the limits of
 * listMeetings. A recurring meeting gives one item, with its ongoing or next instance. With
 * Include Every Occurrence, each listed instance gives an item. The limit applies after the sort.
 * No match: no item. From, To and the local times use the time zone of the workflow.
 */
async function getAll(ctx: IExecuteFunctions, itemIndex: number): Promise<MeetingSummaryOutput[]> {
	const timeZone = timeZoneOf(ctx);
	const filters = readCollection(ctx, 'filters', itemIndex);
	const title = readString(filters.title, 'Title');
	const from = readDateTime(filters.from, 'From', timeZone);
	const to = readDateTime(filters.to, 'To', timeZone);
	const includeCanceled =
		readBoolean(filters.includeCanceled, 'Include Canceled Meetings') ?? false;
	const includeEveryOccurrence =
		readBoolean(filters.includeEveryOccurrence, 'Include Every Occurrence') ?? false;
	const limit = readLimit(ctx, itemIndex);

	if (from !== undefined && to !== undefined && Date.parse(from) > Date.parse(to)) {
		throw new InvalidInputError('To must be after From.');
	}

	const wantedTitle = title?.toLowerCase();
	const listed = await listMeetings(ctx, { from, to });
	const found = (includeEveryOccurrence ? listed : firstEntryOfEachMeeting(listed))
		.map((meeting) => mapMeetingSummary(meeting, timeZone))
		.filter((meeting) => includeCanceled || meeting.state !== 'canceled')
		.filter((meeting) => titleMatches(meeting, wantedTitle))
		.sort(byRelevance(wantedTitle));
	return limit === undefined ? found : found.slice(0, limit);
}

/**
 * Sends only the fields that are set. When Start and End are both set, the schedule rules are
 * checked before any request. Unless Allow Externally Managed Meeting is on, the operation then
 * reads the meeting and refuses a recurring meeting that another system manages, without the
 * update: that system can overwrite it. When only one of Start and End is set, the other comes
 * from the current meeting, and the schedule rules are checked with it. The meeting is read once
 * at most before the update: with the opt-in, only for that missing Start or End. Start, End and
 * Until without an offset are read in the Time Zone field, else in the time zone of the workflow
 * (stepTimeZone), not in the time zone that the meeting has: that needs no request before the
 * dates are read, and it is the rule of every other operation. An empty Time Zone field is not
 * sent, so the meeting keeps its time zone. The local times of the output use the same zone as
 * the inputs.
 *
 * Repeat, Every, Ends After and Until build a recurrence rule, and a Recurrence Rule overrides
 * them (readRecurrence). The rule makes the meeting recurring or replaces its rule, and it is a
 * change on its own. Without Start, alfaview keeps the current start as the start of the first
 * occurrence. alfaview cannot remove the rule, so an empty recurrence leaves it as it is.
 */
async function update(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<MeetingOutput> {
	const meetingId = readMeetingId(readLocator(ctx, 'meetingId', itemIndex));
	const allowExternallyManaged = readAllowExternallyManaged(ctx, itemIndex);
	const fields = readCollection(ctx, 'updateFields', itemIndex);
	const chosenTimeZone = readTimeZone(fields.timezone);
	const stepZone = stepTimeZone(chosenTimeZone, ctx.getTimezone());
	const title = readString(fields.title, 'Title');
	const start = readDateTime(fields.start, 'Start', stepZone);
	const changes = compact({
		title,
		start,
		end: readDateTime(fields.end, 'End', stepZone),
		timezone: chosenTimeZone,
		agenda: readString(fields.agenda, 'Agenda'),
		earlyAccessMinutes: readEarlyAccess(fields.earlyAccessMinutes),
		recurrenceRule: readRecurrence(fields, stepZone, Date.now(), start),
	});
	if (Object.keys(changes).length === 0) {
		throw new InvalidInputError('Choose at least one field to change.');
	}
	const { end } = changes;
	if (start !== undefined && end !== undefined) checkSchedule(start, end, Date.now());

	let current: ApiMeeting | undefined;
	if (!allowExternallyManaged) {
		current = await getMeeting(ctx, meetingId);
		checkNotExternallyManaged(current);
	}
	if ((start === undefined) !== (end === undefined)) {
		current ??= await getMeeting(ctx, meetingId);
		const newStart = start ?? normalizeTimestamp(current.start);
		const newEnd = end ?? normalizeTimestamp(current.end);
		if (newStart === null || newEnd === null) {
			throw responseError(
				ctx.getNode(),
				'alfaview did not return the current start and end of the meeting. Set both Start and End.',
			);
		}
		checkSchedule(newStart, newEnd, Date.now());
	}

	await apiRequest(ctx, { method: 'PATCH', path: meetingPath(meetingId), body: changes });
	return getMeetingOutput(ctx, lookups, meetingId, stepZone);
}

export const meeting: ResourceDescription = {
	operationProperty,
	fields: [
		...showFor(RESOURCE, ['cancel'], cancelFields),
		...showFor(RESOURCE, ['create'], createFields),
		...showFor(RESOURCE, ['get'], [meetingLocator({ required: true })]),
		...returnAllFields(RESOURCE, 'getAll'),
		...showFor(RESOURCE, ['getAll'], getManyFields),
		...showFor(RESOURCE, ['update'], updateFields),
	],
	runners: {
		cancel: withPersonalDataOption('meeting', cancel),
		create: withPersonalDataOption('meeting', create),
		get: withPersonalDataOption('meeting', get),
		getAll: withPersonalDataOption('meeting', getAll),
		update: withPersonalDataOption('meeting', update),
	},
};
