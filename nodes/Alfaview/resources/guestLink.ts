// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Guest Link > Create, Delete, Delete Expired, Find or Create, Get, Get Many and Update. A guest
// link is the personal join URL of one person. Delete Expired has no time budget, because n8n
// sets no time limit per node.
import { NodeOperationError, type IExecuteFunctions, type INodeProperties } from 'n8n-workflow';
import {
	allRoomsDeniedError,
	checkValidity,
	createdGuestLink,
	createdLinkId,
	DEFAULT_ORIGIN,
	getGuestLink,
	getGuestLinkIfExists,
	guestLinkOutputs,
	guestLinkPath,
	guestLinksHint,
	guestLinksPath,
	LINK_LIST_ROOM_HELP,
	LINK_PAGE_SIZE,
	readOrigin,
	readRequiredString,
	roomGuestLinkPath,
	roomOfLinkToDelete,
	UNCERTAIN_CREATE_STATUSES,
	type ApiGuestLink,
	type ExpiredLinksDeleteOutput,
	type GuestLinkOutput,
	type LinkDeleteOutput,
} from '../domain/guestLinks';
import { resolvePermissionGroupId } from '../domain/permissionGroups';
import { getRoom, readRoomId } from '../domain/rooms';
import { readLocale, type Locale } from '../domain/users';
import {
	dateTimeField,
	GUEST_LINK_TIME_ZONE_DESCRIPTION,
	guestLinkLocator,
	permissionGroupOptions,
	readCollection,
	readLimit,
	readLocator,
	returnAllFields,
	roomLocator,
	showFor,
	timeZoneField,
	type ResourceDescription,
} from '../fields';
import type { Lookups } from '../lookups';
import { withPersonalDataOption } from '../personalData';
import {
	CLEANUP_PAGE_LIMIT,
	DEFAULT_EXPIRED_AT_LEAST_HOURS,
	DELETE_CONCURRENCY,
	deletedBeforeError,
	expiredLinkIds,
	filterGuestLinks,
} from '../shared/guestLinks';
import { textOrNull } from '../shared/outputValues';
import { platformTimeZone, stepTimeZone } from '../shared/time';
import {
	InvalidInputError,
	nodeError,
	readBackCreated,
	responseError,
	statusOf,
} from '../transport/errors';
import { fetchAllPages } from '../transport/pagination';
import { apiRequest } from '../transport/request';
import {
	compact,
	readBoolean,
	readDateTime,
	readInteger,
	readString,
	readTimeZone,
} from '../values/inputs';

export { CLEANUP_PAGE_LIMIT, DELETE_CONCURRENCY } from '../shared/guestLinks';

const RESOURCE = 'guestLink';

export const PAST_VALID_UNTIL_MESSAGE =
	'Valid Until is in the past, so the guest could not join. Check the event time.';

export const MISSING_ORIGIN_MESSAGE =
	'Set Origin, so a retried execution finds this link instead of creating a second one.';

export const UNCERTAIN_CREATE_MESSAGE =
	"alfaview reported an error while saving the guest link. The link may still have been created, and the invitation email may not have been sent. Check the room's guest links, or use Guest Link > Find or Create, before you retry this execution.";

export const NOT_FOUND_MESSAGE =
	"alfaview could not find the guest link, so this operation deleted nothing. The link is already deleted, or this credential cannot see it: in a meeting room, only the meeting's creator can see its guest links.";

export const MEETING_ROOM_MESSAGE =
	'Guest links in meeting rooms cannot be deleted in bulk, because alfaview emails every guest. Use Guest Link > Delete.';

/**
 * Returns the error for a new link that cannot be read back. The link exists, so a retry
 * duplicates it.
 */
export function createdButNotReadMessage(guestLinkId: string): string {
	return `alfaview created the guest link ${guestLinkId}, but reading it back failed. Do not retry this execution: a retry creates a second guest link and can send a second invitation email. Use Guest Link > Get with this ID to get the join URL.`;
}

const operationProperty: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: [RESOURCE] } },
	options: [
		{
			name: 'Create',
			value: 'create',
			description: 'Create a personal guest link for one person in a room',
			action: 'Create a guest link',
		},
		{
			name: 'Delete',
			value: 'delete',
			description: 'Delete a guest link. The guest can no longer join with it.',
			action: 'Delete a guest link',
		},
		{
			name: 'Delete Expired',
			value: 'deleteExpired',
			description: 'Delete the guest links of a room whose validity ended some time ago',
			action: 'Delete expired guest links',
		},
		{
			name: 'Find or Create',
			value: 'findOrCreate',
			description: 'Find a guest link by email address and origin in a room, or create one',
			action: 'Find or create a guest link',
		},
		{
			name: 'Get',
			value: 'get',
			description: 'Get a guest link with its join URL',
			action: 'Get a guest link',
		},
		{
			name: 'Get Many',
			value: 'getAll',
			description: 'Retrieve a list of guest links',
			action: 'Get many guest links',
		},
		{
			name: 'Update',
			value: 'update',
			description: 'Change a guest link, for example its validity after a reschedule',
			action: 'Update a guest link',
		},
	],
	default: 'create',
};

// Fields

const MEETING_ID_HINT = 'You can also map a meeting ID.';

const CREATE_NOTICE =
	"In a meeting room, only the meeting's creator can create guest links. That is the alfaview user who owns the API key of this credential.";

function emailAddressField(): INodeProperties {
	return {
		displayName: 'Email Address',
		name: 'emailAddress',
		type: 'string',
		placeholder: 'name@email.com',
		default: '',
		required: true,
	};
}

function languageField(options: { required: boolean }): INodeProperties {
	return {
		displayName: 'Language',
		name: 'locale',
		type: 'options',
		options: [
			{ name: 'English', value: 'en-US' },
			{ name: 'German', value: 'de-DE' },
		],
		default: 'de-DE',
		...(options.required ? { required: true } : {}),
		description: 'The join page and the emails use this language',
	};
}

function dialInField(): INodeProperties {
	return {
		displayName: 'Allow Dial-In',
		name: 'dialInAllowed',
		type: 'boolean',
		default: false,
		description: 'Whether the guest can also join by phone. Needs dial-in in your alfaview plan.',
	};
}

// The places of the Time Zone field, which the help of the date fields names.
const CREATE_TIME_ZONE_PLACE = 'Additional Fields > Time Zone';
const UPDATE_TIME_ZONE_PLACE = 'Options > Time Zone';

/**
 * Returns the Valid From field, read in the Time Zone field at `zoneField`. `description` comes
 * before the common date and time help.
 */
function validFromField(zoneField: string, description?: string): INodeProperties {
	return dateTimeField({ displayName: 'Valid From', name: 'validFrom', description, zoneField });
}

/**
 * Returns the Valid Until field, read in the Time Zone field at `zoneField`. `description` comes
 * before the common date and time help.
 */
function validUntilField(zoneField: string, description?: string): INodeProperties {
	return dateTimeField({ displayName: 'Valid Until', name: 'validUntil', description, zoneField });
}

/**
 * Returns the fields of Guest Link > Create after the person, without Origin for Find or Create.
 */
function createOptionalFields(options: { withOrigin: boolean }): INodeProperties[] {
	return [
		{
			displayName: 'Send Invitation Email',
			name: 'sendEmail',
			type: 'boolean',
			default: false,
			description:
				'Whether alfaview emails the link to the guest. Choose false when your own email tool sends the link. When you test this operation, set this to false or map your own email address, and delete the test link afterwards with Guest Link > Delete.',
		},
		{
			displayName: 'Additional Fields',
			name: 'additionalFields',
			type: 'collection',
			placeholder: 'Add Field',
			default: {},
			options: [
				dialInField(),
				...(options.withOrigin
					? [
							{
								displayName: 'Origin',
								name: 'origin',
								type: 'string' as const,
								default: '',
								description:
									'Where the link comes from, for example Webinar 2026-10-07. Guest Link > Get Many, Guest Link > Find or Create and New Attendance Report can filter by it. At most 256 characters.',
							},
						]
					: []),
				permissionGroupOptions({
					required: false,
					hint: 'Leave empty to use the group named Guest. For large webinars, choose a spectator group.',
				}),
				timeZoneField(GUEST_LINK_TIME_ZONE_DESCRIPTION),
				validFromField(
					CREATE_TIME_ZONE_PLACE,
					'Set both Valid From and Valid Until to include this guest in New Attendance Report. Guests with the same Valid From and Valid Until form one report. Empty means no start limit.',
				),
				validUntilField(
					CREATE_TIME_ZONE_PLACE,
					'Set both Valid From and Valid Until to include this guest in New Attendance Report. Empty means no end limit. A time in the past is rejected.',
				),
			],
		},
	];
}

/** Returns the fields of the person of a new guest link: email address, name and language. */
function personFields(): INodeProperties[] {
	return [
		emailAddressField(),
		{
			displayName: 'Display Name',
			name: 'displayName',
			type: 'string',
			default: '',
			required: true,
			description: "The guest's name in the room",
		},
		languageField({ required: true }),
	];
}

const createFields: INodeProperties[] = [
	{ displayName: CREATE_NOTICE, name: 'guestLinkCreateNotice', type: 'notice', default: '' },
	roomLocator({ required: true, hint: MEETING_ID_HINT }),
	...personFields(),
	...createOptionalFields({ withOrigin: true }),
];

const findOrCreateFields: INodeProperties[] = [
	{
		displayName: `Finds a guest link of this email address with exactly this origin in the room, or creates one. A retry of the execution then finds the link of the first run instead of creating a second one. Expired links are not found. ${CREATE_NOTICE}`,
		name: 'guestLinkFindOrCreateNotice',
		type: 'notice',
		default: '',
	},
	roomLocator({ required: true, hint: MEETING_ID_HINT }),
	...personFields(),
	{
		displayName: 'Origin',
		name: 'origin',
		type: 'string',
		default: '',
		required: true,
		description:
			'Where the link comes from, for example Webinar 2026-10-07. Only a link with exactly this origin is found, and a new link gets it, so links of different events stay apart. At most 256 characters.',
	},
	...createOptionalFields({ withOrigin: false }),
];

const deleteFields: INodeProperties[] = [
	{
		displayName:
			"In a meeting room, only the meeting's creator can delete its guest links, and alfaview always emails the guest that the link was revoked. A link that alfaview cannot find fails the operation.",
		name: 'guestLinkDeleteNotice',
		type: 'notice',
		default: '',
	},
	roomLocator({ required: true, hint: LINK_LIST_ROOM_HELP }),
	guestLinkLocator({ required: true }),
];

const deleteExpiredFields: INodeProperties[] = [
	{
		displayName:
			'Run this on a schedule, for example daily with the Schedule Trigger. Operations and triggers that read guest links read every link of a room, so old links make them slow. Links without Valid Until are never deleted.',
		name: 'guestLinkDeleteExpiredNotice',
		type: 'notice',
		default: '',
	},
	roomLocator({
		required: true,
		hint: 'Meeting rooms are not supported, because alfaview emails every guest whose link is deleted there.',
	}),
	{
		displayName: 'Expired at Least (Hours)',
		name: 'expiredAtLeastHours',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 8760 },
		default: DEFAULT_EXPIRED_AT_LEAST_HOURS,
		description:
			'Only links whose Valid Until is at least this many hours ago. New Attendance Report and Attendance > Get for Guest Link need the links, so keep 48 or more unless the report has already run.',
	},
	{
		displayName: 'Origin Contains',
		name: 'originContains',
		type: 'string',
		default: '',
		description:
			'Only links whose origin contains this text, for example Webinar. Case does not matter.',
	},
];

const getFields: INodeProperties[] = [
	roomLocator({ required: true, hint: LINK_LIST_ROOM_HELP }),
	guestLinkLocator({ required: true }),
];

const getManyFields: INodeProperties[] = [
	{
		displayName:
			'This operation reads every guest link of the room. It stays fast while the room holds fewer than 500 links. Use Guest Link > Delete Expired to keep it that way.',
		name: 'guestLinkGetManyNotice',
		type: 'notice',
		default: '',
	},
	roomLocator({
		required: false,
		hint: 'Leave empty to search all rooms. That needs the user permissions List Rooms and Room Admin.',
	}),
];

const getManyFilterFields: INodeProperties[] = [
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		options: [
			{
				displayName: 'Email Address',
				name: 'emailAddress',
				type: 'string',
				placeholder: 'name@email.com',
				default: '',
				description: 'Only links of this email address. Case does not matter.',
			},
			{
				displayName: 'Include Expired Links',
				name: 'includeExpired',
				type: 'boolean',
				default: false,
				description: 'Whether links whose Valid Until has passed are found too',
			},
			{
				displayName: 'Origin',
				name: 'origin',
				type: 'string',
				default: '',
				description: 'Only links with exactly this origin, for example Webinar 2026-10-07',
			},
		],
	},
];

const updateFields: INodeProperties[] = [
	{
		displayName: 'Fields that you do not add stay unchanged. The join URL stays the same.',
		name: 'guestLinkUpdateNotice',
		type: 'notice',
		default: '',
	},
	roomLocator({ required: true, hint: LINK_LIST_ROOM_HELP }),
	guestLinkLocator({ required: true }),
	{
		displayName: 'Send Update Email',
		name: 'sendEmail',
		type: 'boolean',
		default: false,
		description:
			'Whether alfaview emails the link to the guest every time this operation runs with a field set, even when the values did not change',
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		options: [
			dialInField(),
			{
				displayName: 'Display Name',
				name: 'displayName',
				type: 'string',
				default: '',
			},
			{
				displayName: 'Email Address',
				name: 'emailAddress',
				type: 'string',
				placeholder: 'name@email.com',
				default: '',
			},
			languageField({ required: false }),
			permissionGroupOptions({ required: false }),
			validFromField(UPDATE_TIME_ZONE_PLACE),
			validUntilField(UPDATE_TIME_ZONE_PLACE),
		],
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		options: [timeZoneField(GUEST_LINK_TIME_ZONE_DESCRIPTION)],
	},
];

// Create, and the create half of Find or Create

/**
 * Returns the time zone of the workflow: the default of the Time Zone field, and the time zone of
 * the operations without one.
 */
function timeZoneOf(ctx: IExecuteFunctions): string {
	return platformTimeZone(ctx.getTimezone());
}

/** The checked inputs of a new guest link. */
type CreateInput = {
	roomId: string;
	emailAddress: string;
	displayName: string;
	locale: Locale;
	validFrom: string | undefined;
	validUntil: string | undefined;
	chosenGroupId: string | undefined;
	sendEmail: boolean;
	/** The time zone of alfaview's email: the Time Zone field as given, or the workflow's. */
	timezone: string;
	/** The time zone that read Valid From and Valid Until, and that the local outputs use. */
	stepZone: string;
	dialInAllowed: boolean;
	origin: string | undefined;
};

/**
 * Reads and checks the inputs of Guest Link > Create and Find or Create. Origin is in Additional
 * Fields of Create and a top-level field of Find or Create. The Time Zone field reads Valid From
 * and Valid Until without an offset ({@link stepTimeZone}) and is the time zone of alfaview's
 * email. It is read before them, so an invalid name gives its own message.
 */
function readCreateInput(
	ctx: IExecuteFunctions,
	itemIndex: number,
	originValue: (additionalFields: Record<string, unknown>) => unknown,
): CreateInput {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const emailAddress = readRequiredString(
		ctx.getNodeParameter('emailAddress', itemIndex, ''),
		'Email Address',
	);
	const displayName = readRequiredString(
		ctx.getNodeParameter('displayName', itemIndex, ''),
		'Display Name',
	);
	const locale = readLocale(ctx.getNodeParameter('locale', itemIndex, ''));
	if (locale === undefined) throw new InvalidInputError('Language is required.');
	const additionalFields = readCollection(ctx, 'additionalFields', itemIndex);
	const chosenTimeZone = readTimeZone(additionalFields.timezone);
	const stepZone = stepTimeZone(chosenTimeZone, ctx.getTimezone());
	const validFrom = readDateTime(additionalFields.validFrom, 'Valid From', stepZone);
	const validUntil = readDateTime(additionalFields.validUntil, 'Valid Until', stepZone);
	const chosenGroupId = readString(additionalFields.permissionGroupId, 'Permission Group');
	const sendEmail =
		readBoolean(ctx.getNodeParameter('sendEmail', itemIndex, false), 'Send Invitation Email') ??
		false;
	const timezone = chosenTimeZone ?? timeZoneOf(ctx);
	const dialInAllowed = readBoolean(additionalFields.dialInAllowed, 'Allow Dial-In') ?? false;

	checkValidity(validFrom, validUntil, Date.now(), PAST_VALID_UNTIL_MESSAGE);
	const origin = readOrigin(originValue(additionalFields));
	return {
		roomId,
		emailAddress,
		displayName,
		locale,
		validFrom,
		validUntil,
		chosenGroupId,
		sendEmail,
		timezone,
		stepZone,
		dialInAllowed,
		origin,
	};
}

/**
 * Returns the new link from the create answer `data`. An answer without a join URL gives only the
 * ID, and then the link is read back. The link exists, so a failed read back asks for no retry.
 */
async function createdLink(ctx: IExecuteFunctions, data: unknown): Promise<ApiGuestLink> {
	const link = createdGuestLink(data);
	if (link !== undefined) return link;
	const guestLinkId = createdLinkId(ctx.getNode(), data, 'guest link');
	return readBackCreated(ctx.getNode(), createdButNotReadMessage(guestLinkId), () =>
		getGuestLink(ctx, guestLinkId),
	);
}

/**
 * Creates one guest link, and takes the output from the create answer, which holds the new link
 * with its join URL. alfaview has no idempotency key and saves links before it sends the email,
 * so a 5xx does not mean that nothing happened. Once the link is saved, no error may ask for a
 * retry, and the reads of the room and permission group names never throw.
 */
async function createGuestLink(
	ctx: IExecuteFunctions,
	lookups: Lookups,
	input: CreateInput,
): Promise<GuestLinkOutput> {
	const permissionGroupId =
		input.chosenGroupId ?? resolvePermissionGroupId(undefined, await lookups.permissionGroups(ctx));

	const { status, data } = await apiRequest<unknown>(ctx, {
		method: 'POST',
		path: guestLinksPath(input.roomId),
		body: {
			create: [
				compact({
					emailAddress: input.emailAddress,
					displayName: input.displayName,
					locale: input.locale,
					permissionGroupId,
					dialInAllowed: input.dialInAllowed,
					sendEmail: input.sendEmail,
					validFrom: input.validFrom,
					validUntil: input.validUntil,
				}),
			],
			origin: input.origin ?? DEFAULT_ORIGIN,
			timezone: input.timezone,
		},
		allowStatuses: UNCERTAIN_CREATE_STATUSES,
		personalInput: true,
	});
	if (UNCERTAIN_CREATE_STATUSES.includes(status)) {
		throw responseError(ctx.getNode(), UNCERTAIN_CREATE_MESSAGE, status);
	}

	const link = await createdLink(ctx, data);
	const [output] = await guestLinkOutputs(ctx, lookups, [link], input.stepZone);
	return output;
}

async function create(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<GuestLinkOutput> {
	const input = readCreateInput(ctx, itemIndex, (additionalFields) => additionalFields.origin);
	return createGuestLink(ctx, lookups, input);
}

/**
 * Reads every guest link of the room and returns the newest valid link of the email address with
 * exactly the Origin. Only when none exists does it create one with the same inputs. A retried
 * execution then finds the link of the first run. A found link and a created one show their
 * local times in the same zone, the one that read Valid From and Valid Until.
 */
async function findOrCreate(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<GuestLinkOutput> {
	const input = readCreateInput(ctx, itemIndex, () =>
		ctx.getNodeParameter('origin', itemIndex, ''),
	);
	if (input.origin === undefined) throw new InvalidInputError(MISSING_ORIGIN_MESSAGE);

	const { items } = await fetchAllPages<ApiGuestLink>(ctx, guestLinksPath(input.roomId), {
		pageSize: LINK_PAGE_SIZE,
		tooManyResultsHint: guestLinksHint(input.roomId),
	});
	const filter = { emailAddress: input.emailAddress, origin: input.origin, includeExpired: false };
	const [found] = filterGuestLinks(items, filter, Date.now()).links;
	if (found !== undefined) {
		const [output] = await guestLinkOutputs(ctx, lookups, [found], input.stepZone);
		return output;
	}
	return createGuestLink(ctx, lookups, input);
}

// Delete and Delete Expired

/**
 * Reads the link first: the delete needs its room. A link of another room than the chosen one is
 * refused. A 404 fails the operation: alfaview answers 404 for a deleted link and also for a link
 * it hides from this credential (a meeting-room link of another creator), and the operation must
 * not report a link as deleted that may still work.
 */
async function remove(ctx: IExecuteFunctions, itemIndex: number): Promise<LinkDeleteOutput> {
	const chosenRoomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const guestLinkId = readRequiredString(readLocator(ctx, 'guestLinkId', itemIndex), 'Guest Link');

	const link = await getGuestLinkIfExists(ctx, guestLinkId);
	if (link === undefined) throw responseError(ctx.getNode(), NOT_FOUND_MESSAGE, 404);
	const roomId = roomOfLinkToDelete(ctx.getNode(), link, chosenRoomId, 'guest link');
	await apiRequest(ctx, { method: 'DELETE', path: roomGuestLinkPath(roomId, guestLinkId) });
	return { id: guestLinkId, deleted: true };
}

/**
 * Deletes the guest links `linkIds` of a room, at most DELETE_CONCURRENCY at a time. A failing
 * delete stops new deletes. The error then says how many links were deleted before it, and keeps
 * the status of the failed answer. Returns the number of deleted links.
 */
export async function deleteLinks(
	ctx: IExecuteFunctions,
	roomId: string,
	linkIds: readonly string[],
): Promise<number> {
	let nextIndex = 0;
	let deletedCount = 0;
	let failure: { error: unknown } | undefined;

	const worker = async (): Promise<void> => {
		while (failure === undefined && nextIndex < linkIds.length) {
			const linkId = linkIds[nextIndex];
			nextIndex += 1;
			try {
				await apiRequest(ctx, { method: 'DELETE', path: roomGuestLinkPath(roomId, linkId) });
				deletedCount += 1;
			} catch (error) {
				failure ??= { error };
				return;
			}
		}
	};
	await Promise.all(
		Array.from({ length: Math.min(DELETE_CONCURRENCY, linkIds.length) }, () => worker()),
	);

	if (failure !== undefined) {
		const { message } = nodeError(ctx.getNode(), failure.error);
		throw responseError(
			ctx.getNode(),
			`${message} ${deletedBeforeError(deletedCount)}`,
			statusOf(failure.error),
		);
	}
	return deletedCount;
}

/**
 * Deletes the links of a room whose Valid Until is at least the chosen number of hours ago. Links
 * without Valid Until are never deleted. Meeting rooms are refused, because alfaview emails every
 * guest whose meeting link is deleted. One run reads at most CLEANUP_PAGE_LIMIT pages, and
 * `allLinksRead: false` says that a second run continues.
 */
async function deleteExpired(
	ctx: IExecuteFunctions,
	itemIndex: number,
): Promise<ExpiredLinksDeleteOutput> {
	const startedAt = Date.now();
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const originContains = readString(
		ctx.getNodeParameter('originContains', itemIndex, ''),
		'Origin Contains',
	);
	const expiredAtLeastHours =
		readInteger(
			ctx.getNodeParameter('expiredAtLeastHours', itemIndex, DEFAULT_EXPIRED_AT_LEAST_HOURS),
			'Expired at Least (Hours)',
			{ min: 1, max: 8760 },
		) ?? DEFAULT_EXPIRED_AT_LEAST_HOURS;

	const room = await getRoom(ctx, roomId);
	if (room.type === 'meeting') {
		throw new NodeOperationError(ctx.getNode(), MEETING_ROOM_MESSAGE);
	}

	const { items, complete } = await fetchAllPages<ApiGuestLink>(ctx, guestLinksPath(roomId), {
		pageSize: LINK_PAGE_SIZE,
		pageLimit: CLEANUP_PAGE_LIMIT,
	});
	const expiredIds = expiredLinkIds(items, { expiredAtLeastHours, originContains }, startedAt);

	const deletedCount = await deleteLinks(ctx, roomId, expiredIds);
	return {
		roomId: room.id,
		roomName: textOrNull(room.displayName),
		deletedCount,
		allLinksRead: complete,
	};
}

// Get, Get Many and Update

/**
 * Returns one guest link. The Room field only feeds the list of the Guest Link field. The local
 * times use the time zone of the workflow.
 */
async function get(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<GuestLinkOutput> {
	const guestLinkId = readRequiredString(readLocator(ctx, 'guestLinkId', itemIndex), 'Guest Link');
	const link = await getGuestLink(ctx, guestLinkId);
	const [output] = await guestLinkOutputs(ctx, lookups, [link], timeZoneOf(ctx));
	return output;
}

/**
 * Reads every guest link of the room (or of the company) and keeps the links that match the set
 * filters: the email address in any case, and exactly the origin. Unless expired links are
 * included, links whose Valid Until has passed are left out. The newest link comes first, and the
 * limit applies after the sort. A room that alfaview does not find gives no item. The local times
 * use the time zone of the workflow.
 */
async function getAll(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<GuestLinkOutput[]> {
	const roomId = readString(readLocator(ctx, 'roomId', itemIndex), 'Room');
	const filters = readCollection(ctx, 'filters', itemIndex);
	const emailAddress = readString(filters.emailAddress, 'Email Address');
	const origin = readString(filters.origin, 'Origin');
	const includeExpired = readBoolean(filters.includeExpired, 'Include Expired Links') ?? false;
	const limit = readLimit(ctx, itemIndex);

	const { status, items } = await fetchAllPages<ApiGuestLink>(ctx, guestLinksPath(roomId), {
		pageSize: LINK_PAGE_SIZE,
		allowStatuses: roomId === undefined ? [403, 404] : [404],
		tooManyResultsHint: guestLinksHint(roomId),
	});
	if (status >= 400) {
		if (roomId === undefined) throw allRoomsDeniedError(ctx.getNode(), 'Searching');
		return [];
	}

	const found = filterGuestLinks(items, { emailAddress, origin, includeExpired }, Date.now()).links;
	return guestLinkOutputs(
		ctx,
		lookups,
		limit === undefined ? found : found.slice(0, limit),
		timeZoneOf(ctx),
	);
}

/**
 * Sends only the fields that are set. alfaview requires `displayName` and `sendEmail` in every
 * update, so the current name is read first and sent again when Display Name is not set. alfaview
 * counts every field that is present as a change, even with the same value. With Send Update
 * Email, every such update emails the guest. The Room field only feeds the list. The Time Zone
 * option reads Valid From and Valid Until without an offset, as in Create, and is read first.
 */
async function update(
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
): Promise<GuestLinkOutput> {
	const guestLinkId = readRequiredString(readLocator(ctx, 'guestLinkId', itemIndex), 'Guest Link');
	const options = readCollection(ctx, 'options', itemIndex);
	const chosenTimeZone = readTimeZone(options.timezone);
	const stepZone = stepTimeZone(chosenTimeZone, ctx.getTimezone());
	const fields = readCollection(ctx, 'updateFields', itemIndex);
	const changes = compact({
		displayName: readString(fields.displayName, 'Display Name'),
		emailAddress: readString(fields.emailAddress, 'Email Address'),
		locale: readLocale(fields.locale),
		validFrom: readDateTime(fields.validFrom, 'Valid From', stepZone),
		validUntil: readDateTime(fields.validUntil, 'Valid Until', stepZone),
		permissionGroupId: readString(fields.permissionGroupId, 'Permission Group'),
		dialInAllowed: readBoolean(fields.dialInAllowed, 'Allow Dial-In'),
	});
	if (Object.keys(changes).length === 0) {
		throw new InvalidInputError('Choose at least one field to change.');
	}
	const sendEmail =
		readBoolean(ctx.getNodeParameter('sendEmail', itemIndex, false), 'Send Update Email') ?? false;
	const timezone = chosenTimeZone ?? timeZoneOf(ctx);

	const current = await getGuestLink(ctx, guestLinkId);
	await apiRequest(ctx, {
		method: 'PATCH',
		path: guestLinkPath(guestLinkId),
		body: {
			...changes,
			displayName: changes.displayName ?? textOrNull(current.displayName) ?? '',
			sendEmail,
			timezone,
		},
		personalInput: true,
	});
	const link = await getGuestLink(ctx, guestLinkId);
	const [output] = await guestLinkOutputs(ctx, lookups, [link], stepZone);
	return output;
}

export const guestLink: ResourceDescription = {
	operationProperty,
	fields: [
		...showFor(RESOURCE, ['create'], createFields),
		...showFor(RESOURCE, ['delete'], deleteFields),
		...showFor(RESOURCE, ['deleteExpired'], deleteExpiredFields),
		...showFor(RESOURCE, ['findOrCreate'], findOrCreateFields),
		...showFor(RESOURCE, ['get'], getFields),
		...showFor(RESOURCE, ['getAll'], getManyFields),
		...returnAllFields(RESOURCE, 'getAll'),
		...showFor(RESOURCE, ['getAll'], getManyFilterFields),
		...showFor(RESOURCE, ['update'], updateFields),
	],
	runners: {
		create: withPersonalDataOption('guestLink', create),
		delete: withPersonalDataOption('guestLink', remove),
		deleteExpired: withPersonalDataOption('expiredGuestLinkCleanup', deleteExpired),
		findOrCreate: withPersonalDataOption('guestLink', findOrCreate),
		get: withPersonalDataOption('guestLink', get),
		getAll: withPersonalDataOption('guestLink', getAll),
		update: withPersonalDataOption('guestLink', update),
	},
};
