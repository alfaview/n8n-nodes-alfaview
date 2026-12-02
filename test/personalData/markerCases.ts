// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The cases and the checks of the marker test of the option Personal data. Each operation case
// runs through execute() of the node and each event case through poll() of the trigger, so the
// test also proves that the items reach n8n without the personal values of their shape.
import type { IDataObject, INodeListSearchResult, INodePropertyOptions } from 'n8n-workflow';
import { loadOptions } from '../../nodes/Alfaview/methods/loadOptions';
import { listSearch } from '../../nodes/Alfaview/methods/listSearch';
import { PERSONAL_KEYS, type PersonalDataShape } from '../../nodes/Alfaview/shared/personalData';
import {
	executeContext,
	loadOptionsContext,
	pollContext,
	staticDataRoot,
	TRIGGER_NODE_NAME,
} from '../helpers/context';
import { execute, locator } from '../helpers/node';
import { poll } from '../helpers/trigger';
import {
	fakeAlfaview,
	GROUP_LINK_ID,
	GUEST_GROUP_ID,
	GUEST_LINK_ID,
	guestLink,
	KEPT_MARKER,
	markedEmail,
	MEETING_ID,
	noShowGuestLink,
	PARTICIPANT_GROUP_ID,
	participants,
	PERSONAL_MARKER,
	ROOM_ID,
	SUBROOM_ID,
	USER_ID,
	visitAttendances,
	type WorldOptions,
} from './fakeAlfaview';

export type Mode = 'include' | 'omit' | undefined;
export const MODES: readonly Mode[] = [undefined, 'include', 'omit'];

/** Returns the credential of a run: the property Personal data missing, or set to `mode`. */
export function credentialsFor(mode: Mode): Record<string, unknown> {
	return mode === undefined ? {} : { personalData: mode };
}

/** Returns whether the text of `value` holds `marker`, in any case. */
export function holds(value: unknown, marker: string): boolean {
	return JSON.stringify(value).toLowerCase().includes(marker);
}

type Leaf = { path: string; keys: string; value: unknown };

/**
 * Returns every value of `value` that is no list and no object: `path` with the list indexes,
 * `keys` as PERSONAL_KEYS writes a path (`guests[].origin`). The index of an item list is left
 * out of `keys`.
 */
export function leavesOf(value: unknown, path = '', keys = ''): Leaf[] {
	if (Array.isArray(value)) {
		const listKeys = keys === '' ? '' : `${keys}[]`;
		return value.flatMap((entry, index) => leavesOf(entry, `${path}[${index}]`, listKeys));
	}
	if (typeof value === 'object' && value !== null) {
		return Object.entries(value).flatMap(([key, entry]) =>
			leavesOf(entry, path === '' ? key : `${path}.${key}`, keys === '' ? key : `${keys}.${key}`),
		);
	}
	return [{ path, keys, value }];
}

/**
 * Returns whether `keys` lies at or under a personal path of `shape`, or is a key of
 * `meetingRoomName`, the name of a meeting room in the items.
 */
export function isPersonal(
	shape: PersonalDataShape,
	keys: string,
	meetingRoomName: readonly string[] = [],
): boolean {
	const paths: readonly string[] = [...PERSONAL_KEYS[shape], ...meetingRoomName];
	return paths.some(
		(path) => keys === path || keys.startsWith(`${path}[]`) || keys.startsWith(`${path}.`),
	);
}

export type Expected = {
	shape?: PersonalDataShape;
	meetingRoomName?: readonly string[];
	personal: boolean;
	kept: boolean;
};

/**
 * Checks one item or label list, run without the property, with Include and with Leave out.
 *
 * Without the property and with Include, the output is the same, byte for byte. With Include, it
 * holds the personal marker exactly when `expected.personal` says so, so a check of Leave out is
 * never empty. With Leave out, nothing holds the personal marker and every key stays. For items
 * with a shape, each value at a personal path (of the shape or of `meetingRoomName`) is null, and
 * every other value is that of Include. Both runs hold the kept marker exactly when
 * `expected.kept` says so, so the check also fails when Leave out removes too much.
 */
export function expectPersonalData(
	outputs: Record<'missing' | 'include' | 'omit', unknown>,
	expected: Expected,
): void {
	const { missing, include, omit } = outputs;
	expect(JSON.stringify(include)).toBe(JSON.stringify(missing));
	expect(holds(include, PERSONAL_MARKER)).toBe(expected.personal);
	expect(holds(include, KEPT_MARKER)).toBe(expected.kept);
	expect(holds(omit, PERSONAL_MARKER)).toBe(false);
	expect(holds(omit, KEPT_MARKER)).toBe(expected.kept);

	const omitLeaves = new Map(leavesOf(omit).map((leaf) => [leaf.path, leaf.value]));
	expect(leavesOf(omit).map((leaf) => leaf.path)).toEqual(
		leavesOf(include).map((leaf) => leaf.path),
	);
	if (expected.shape === undefined) return;
	for (const leaf of leavesOf(include)) {
		const value = isPersonal(expected.shape, leaf.keys, expected.meetingRoomName)
			? null
			: leaf.value;
		expect([leaf.path, omitLeaves.get(leaf.path)]).toEqual([leaf.path, value]);
	}
}

type Run = { output: unknown; requests: string[] };

/** Checks that the option changes no request: the three runs send the same requests in order. */
function expectSameRequests(runs: Record<'missing' | 'include' | 'omit', Run>): void {
	expect(runs.missing.requests.length).toBeGreaterThan(0);
	expect(runs.include.requests).toEqual(runs.missing.requests);
	expect(runs.omit.requests).toEqual(runs.missing.requests);
}

/** Runs `run` without the property, with Include and with Leave out, and checks the three runs. */
async function checkRuns(
	run: (mode: Mode) => Promise<Run>,
	expected: Expected,
): Promise<{ include: unknown; omit: unknown }> {
	const missing = await run(undefined);
	const include = await run('include');
	const omit = await run('omit');
	expectSameRequests({ missing, include, omit });
	expectPersonalData(
		{ missing: missing.output, include: include.output, omit: omit.output },
		expected,
	);
	return { include: include.output, omit: omit.output };
}

// Operations

export type OperationCase = Expected & {
	resource: string;
	operation: string;
	/** A variant of the operation, such as the create half of Find or Create. */
	variant?: string;
	shape: PersonalDataShape;
	/** The clock of the run. */
	now: string;
	parameters?: Record<string, unknown>;
	world?: WorldOptions;
	/** With "Continue On Fail". */
	continueOnFail?: boolean;
};

export const AFTER_EVENT = '2026-10-07T12:00:00Z';
export const DURING_VISIT = '2026-10-07T09:00:00Z';
export const BEFORE_MEETING = '2026-09-25T12:00:00Z';
const VISITS: WorldOptions = { attendances: visitAttendances() };
/**
 * The guest of GUEST_LINK_ID is in the room, so New Participant in Room gives a guest with its
 * link.
 */
const ADMITTED_VISITS: WorldOptions = {
	...VISITS,
	participants: participants({ guestAdmitted: true }),
};
/** A second guest link with the same times whose guest never joins, so the report has a no-show. */
const WITH_NO_SHOW: WorldOptions = { guestLinks: [guestLink(), noShowGuestLink()] };

const ROOM = locator(ROOM_ID);
const GUEST_LINK_INPUT = {
	roomId: ROOM,
	emailAddress: markedEmail('jane'),
	displayName: `Jane ${PERSONAL_MARKER}`,
	locale: 'de-DE',
	sendEmail: false,
};
const INVITATION = {
	emailAddress: markedEmail('anna'),
	firstName: `Anna ${PERSONAL_MARKER}`,
	lastName: `Example ${PERSONAL_MARKER}`,
	additionalFields: { title: `Dr. ${PERSONAL_MARKER}`, locale: 'de-DE' },
};

/** A case of every operation of the node, and of the variants that differ, in an ordinary room. */
export const OPERATION_CASES: OperationCase[] = [
	// Rooms
	{
		resource: 'room',
		operation: 'create',
		shape: 'room',
		now: AFTER_EVENT,
		parameters: { displayName: 'Advisory Room', type: 'room', waitingRoomEnabled: false },
		personal: true,
		kept: true,
	},
	{
		resource: 'room',
		operation: 'update',
		shape: 'room',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, updateFields: { displayName: 'Advisory Room' } },
		personal: true,
		kept: true,
	},
	{
		resource: 'room',
		operation: 'delete',
		shape: 'room',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM },
		personal: false,
		kept: false,
	},
	{
		resource: 'room',
		operation: 'get',
		shape: 'room',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM },
		personal: true,
		kept: true,
	},
	{
		resource: 'room',
		operation: 'getAll',
		shape: 'room',
		now: AFTER_EVENT,
		parameters: { filters: { displayName: 'Advisory' } },
		personal: true,
		kept: true,
	},
	{
		resource: 'breakoutRoom',
		operation: 'create',
		shape: 'breakoutRoom',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, displayName: 'Breakout 1' },
		personal: false,
		kept: true,
	},
	{
		resource: 'breakoutRoom',
		operation: 'update',
		shape: 'breakoutRoom',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, subroomId: SUBROOM_ID, displayName: 'Breakout 1' },
		personal: false,
		kept: true,
	},
	{
		resource: 'breakoutRoom',
		operation: 'delete',
		shape: 'breakoutRoom',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, subroomId: SUBROOM_ID },
		personal: false,
		kept: false,
	},
	{
		resource: 'roomFeature',
		operation: 'update',
		shape: 'roomFeatures',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, updateFields: { raiseHands: 'enabled' } },
		personal: false,
		kept: false,
	},
	{
		resource: 'roomFeature',
		operation: 'reset',
		shape: 'roomFeatures',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM },
		personal: false,
		kept: false,
	},
	{
		resource: 'passcode',
		operation: 'regenerate',
		shape: 'passcode',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM },
		personal: false,
		kept: true,
	},
	{
		resource: 'passcode',
		operation: 'get',
		shape: 'passcode',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM },
		personal: false,
		kept: true,
	},
	{
		resource: 'languageSetting',
		operation: 'update',
		shape: 'languageSettings',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, updateFields: { transcriptionEnabled: false } },
		personal: false,
		kept: false,
	},
	{
		resource: 'fileSharing',
		operation: 'update',
		shape: 'fileSharing',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, updateFields: { enabled: true } },
		personal: false,
		kept: false,
	},
	{
		resource: 'fileSharing',
		operation: 'get',
		shape: 'fileSharing',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM },
		personal: false,
		kept: false,
	},
	{
		resource: 'roomPermission',
		operation: 'add',
		shape: 'roomPermission',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, userId: locator(USER_ID), permissionGroupId: PARTICIPANT_GROUP_ID },
		personal: false,
		kept: false,
	},
	{
		resource: 'roomPermission',
		operation: 'update',
		shape: 'roomPermission',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, userId: locator(USER_ID), updateFields: { chat: false } },
		personal: false,
		kept: false,
	},
	{
		resource: 'roomPermission',
		operation: 'remove',
		shape: 'roomPermission',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, userId: locator(USER_ID) },
		personal: false,
		kept: false,
	},
	// Meetings
	{
		resource: 'meeting',
		operation: 'create',
		shape: 'meeting',
		now: BEFORE_MEETING,
		parameters: {
			title: `Review with ${PERSONAL_MARKER}`,
			start: '2026-10-12 10:00',
			end: '2026-10-12 11:00',
			waitingRoomEnabled: false,
		},
		personal: true,
		kept: true,
	},
	{
		resource: 'meeting',
		operation: 'update',
		shape: 'meeting',
		now: BEFORE_MEETING,
		parameters: {
			meetingId: locator(MEETING_ID),
			updateFields: { title: `Review with ${PERSONAL_MARKER}` },
		},
		personal: true,
		kept: true,
	},
	{
		resource: 'meeting',
		operation: 'cancel',
		shape: 'meeting',
		now: BEFORE_MEETING,
		parameters: { meetingId: locator(MEETING_ID), sendNotification: false },
		personal: true,
		kept: true,
	},
	{
		resource: 'meeting',
		operation: 'get',
		shape: 'meeting',
		now: BEFORE_MEETING,
		parameters: { meetingId: locator(MEETING_ID) },
		personal: true,
		kept: true,
	},
	{
		resource: 'meeting',
		operation: 'getAll',
		shape: 'meeting',
		now: BEFORE_MEETING,
		parameters: {},
		personal: true,
		kept: false,
	},
	// Users
	{
		resource: 'user',
		operation: 'invite',
		shape: 'user',
		now: AFTER_EVENT,
		parameters: INVITATION,
		personal: true,
		kept: false,
	},
	{
		resource: 'user',
		operation: 'invite',
		variant: 'before alfaview lists the user',
		shape: 'user',
		now: AFTER_EVENT,
		parameters: INVITATION,
		world: { users: [] },
		personal: true,
		kept: false,
	},
	{
		resource: 'user',
		operation: 'delete',
		shape: 'user',
		now: AFTER_EVENT,
		parameters: { userId: locator(USER_ID) },
		personal: false,
		kept: false,
	},
	{
		resource: 'user',
		operation: 'getAll',
		shape: 'user',
		now: AFTER_EVENT,
		parameters: { filters: { emailAddress: markedEmail('anna') } },
		personal: true,
		kept: false,
	},
	{
		resource: 'user',
		operation: 'getAll',
		variant: 'every user of the company',
		shape: 'user',
		now: AFTER_EVENT,
		parameters: {},
		personal: true,
		kept: false,
	},
	// Guest links
	{
		resource: 'guestLink',
		operation: 'create',
		shape: 'guestLink',
		now: AFTER_EVENT,
		parameters: { ...GUEST_LINK_INPUT, additionalFields: { permissionGroupId: GUEST_GROUP_ID } },
		personal: true,
		kept: true,
	},
	{
		resource: 'guestLink',
		operation: 'findOrCreate',
		shape: 'guestLink',
		now: DURING_VISIT,
		parameters: { ...GUEST_LINK_INPUT, origin: `Webinar ${PERSONAL_MARKER}` },
		personal: true,
		kept: true,
	},
	{
		resource: 'guestLink',
		operation: 'findOrCreate',
		variant: 'the create half',
		shape: 'guestLink',
		now: DURING_VISIT,
		parameters: {
			...GUEST_LINK_INPUT,
			origin: 'Webinar 2026-10-08',
			additionalFields: { permissionGroupId: GUEST_GROUP_ID },
		},
		personal: true,
		kept: true,
	},
	{
		resource: 'guestLink',
		operation: 'update',
		shape: 'guestLink',
		now: AFTER_EVENT,
		parameters: {
			roomId: ROOM,
			guestLinkId: locator(GUEST_LINK_ID),
			sendEmail: false,
			updateFields: { displayName: `Jane ${PERSONAL_MARKER}` },
		},
		personal: true,
		kept: true,
	},
	{
		resource: 'guestLink',
		operation: 'get',
		shape: 'guestLink',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, guestLinkId: locator(GUEST_LINK_ID) },
		personal: true,
		kept: true,
	},
	{
		resource: 'guestLink',
		operation: 'getAll',
		shape: 'guestLink',
		now: DURING_VISIT,
		parameters: { roomId: ROOM, filters: { emailAddress: markedEmail('jane') } },
		personal: true,
		kept: true,
	},
	{
		resource: 'guestLink',
		operation: 'delete',
		shape: 'guestLink',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, guestLinkId: locator(GUEST_LINK_ID) },
		personal: false,
		kept: false,
	},
	{
		resource: 'guestLink',
		operation: 'deleteExpired',
		shape: 'expiredGuestLinkCleanup',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, expiredAtLeastHours: 1 },
		personal: false,
		kept: true,
	},
	// Group links
	{
		resource: 'groupLink',
		operation: 'create',
		shape: 'groupLink',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, description: 'Open house', permissionGroupId: GUEST_GROUP_ID },
		personal: true,
		kept: true,
	},
	{
		resource: 'groupLink',
		operation: 'update',
		shape: 'groupLink',
		now: AFTER_EVENT,
		parameters: {
			roomId: ROOM,
			groupLinkId: locator(GROUP_LINK_ID),
			updateFields: { description: 'Open house' },
		},
		personal: true,
		kept: true,
	},
	{
		resource: 'groupLink',
		operation: 'get',
		shape: 'groupLink',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, groupLinkId: locator(GROUP_LINK_ID) },
		personal: true,
		kept: true,
	},
	{
		resource: 'groupLink',
		operation: 'getAll',
		shape: 'groupLink',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM },
		personal: true,
		kept: true,
	},
	{
		resource: 'groupLink',
		operation: 'delete',
		shape: 'groupLink',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, groupLinkId: locator(GROUP_LINK_ID) },
		personal: false,
		kept: false,
	},
	// Attendance and participants
	{
		resource: 'attendance',
		operation: 'getForGuestLink',
		shape: 'guestLinkAttendance',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, guestLinkId: locator(GUEST_LINK_ID), minimumMinutes: 0 },
		personal: true,
		kept: false,
	},
	{
		resource: 'participant',
		operation: 'getAll',
		shape: 'participant',
		now: DURING_VISIT,
		parameters: { roomId: ROOM },
		world: VISITS,
		personal: true,
		kept: true,
	},
	// Statistics
	{
		resource: 'company',
		operation: 'getStatistics',
		shape: 'statistics',
		now: '2026-09-26T12:00:00Z',
		parameters: {
			from: '2026-09-01T00:00:00.000Z',
			to: '2026-09-08T12:00:00.000Z',
			stepDurationHours: 24,
		},
		personal: false,
		kept: false,
	},
];

export const operationName = (entry: OperationCase) =>
	`${entry.resource} > ${entry.operation}${entry.variant === undefined ? '' : `, ${entry.variant}`}`;

/** Runs the node for `entry` once with `mode` against a fresh fake. */
export async function runOperation(entry: OperationCase, mode: Mode): Promise<Run> {
	const fake = fakeAlfaview(entry.world);
	const ctx = executeContext({
		parameters: { resource: entry.resource, operation: entry.operation, ...entry.parameters },
		credentials: credentialsFor(mode),
		continueOnFail: entry.continueOnFail,
	});
	ctx.helpers.httpRequestWithAuthentication = fake.request;
	const items = await execute(ctx);
	expect(fake.unknown).toEqual([]);
	expect(items.map((item) => item.pairedItem)).toEqual(items.map(() => ({ item: 0 })));
	return { output: items.map((item) => item.json), requests: fake.requests };
}

/**
 * Runs `entry` without the property, with Include and with Leave out, checks the requests and the
 * items, and returns the json of the items with Include.
 */
export async function checkOperation(entry: OperationCase): Promise<IDataObject[]> {
	jest.setSystemTime(Date.parse(entry.now));
	const { include } = await checkRuns((mode) => runOperation(entry, mode), entry);
	return include as IDataObject[];
}

// Trigger events

export type EventCase = Expected & {
	event: string;
	variant?: string;
	shape: PersonalDataShape;
	now: string;
	parameters?: Record<string, unknown>;
	world?: WorldOptions;
};

/** A case of every event of the trigger, in an ordinary room. */
export const EVENT_CASES: EventCase[] = [
	{
		event: 'newRoom',
		shape: 'room',
		now: AFTER_EVENT,
		parameters: { roomType: 'room' },
		personal: true,
		kept: true,
	},
	{ event: 'newMeeting', shape: 'meeting', now: BEFORE_MEETING, personal: true, kept: false },
	{ event: 'newUser', shape: 'user', now: AFTER_EVENT, personal: true, kept: false },
	{
		event: 'newGuestLink',
		shape: 'guestLink',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM },
		personal: true,
		kept: true,
	},
	{
		event: 'newGroupLink',
		shape: 'groupLink',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM },
		personal: true,
		kept: true,
	},
	{
		event: 'newAttendee',
		shape: 'attendee',
		now: '2026-10-07T10:00:00Z',
		parameters: { roomId: ROOM, attendeeScope: 'guest_links' },
		personal: true,
		kept: true,
	},
	{
		event: 'newAttendanceReport',
		shape: 'attendanceReport',
		now: AFTER_EVENT,
		parameters: { roomId: ROOM, minimumMinutes: 0 },
		world: WITH_NO_SHOW,
		personal: true,
		kept: true,
	},
	{
		event: 'newWaitingRoomParticipant',
		shape: 'participant',
		now: DURING_VISIT,
		parameters: { roomId: ROOM, participantScope: 'everyone' },
		world: VISITS,
		personal: true,
		kept: true,
	},
	{
		event: 'newRoomParticipant',
		shape: 'participant',
		now: DURING_VISIT,
		parameters: { roomId: ROOM, participantScope: 'everyone' },
		world: ADMITTED_VISITS,
		personal: true,
		kept: true,
	},
];

export const eventName = (entry: EventCase) =>
	`${entry.event}${entry.variant === undefined ? '' : `, ${entry.variant}`}`;

/** Runs one poll of `entry` and returns the json of its items and the requests of the fake. */
async function pollOnce(
	entry: EventCase,
	mode: Mode,
	options: { manual: boolean; staticData?: ReturnType<typeof staticDataRoot> },
): Promise<Run> {
	const fake = fakeAlfaview(entry.world);
	const ctx = pollContext({
		parameters: { event: entry.event, ...entry.parameters },
		credentials: credentialsFor(mode),
		mode: options.manual ? 'manual' : 'trigger',
		staticData: options.staticData,
	});
	ctx.helpers.httpRequestWithAuthentication = fake.request;
	const output = await poll(ctx);
	expect(fake.unknown).toEqual([]);
	return { output, requests: fake.requests };
}

/**
 * Runs the polls of an active trigger with `mode`: the first poll, which records every item as
 * seen and emits nothing, then a poll after the seen IDs were forgotten, which emits every item.
 */
export async function pollTwice(entry: EventCase, mode: Mode): Promise<Run> {
	const root = staticDataRoot();
	const first = await pollOnce(entry, mode, { manual: false, staticData: root });
	expect(first.output).toBeNull();
	const stored = root[`node:${TRIGGER_NODE_NAME}`] as IDataObject;
	expect(Object.keys(stored.seen as object).length).toBeGreaterThan(0);
	stored.seen = {};
	const second = await pollOnce(entry, mode, { manual: false, staticData: root });
	return { output: second.output, requests: [...first.requests, ...second.requests] };
}

/** Runs the polls of `entry` in the three modes, checks them, and returns the Include items. */
export async function checkEvent(entry: EventCase): Promise<IDataObject[]> {
	jest.setSystemTime(Date.parse(entry.now));
	const { include } = await checkRuns((mode) => pollTwice(entry, mode), entry);
	return include as IDataObject[];
}

/** Runs the manual run of `entry` with `mode`, and returns its sample items and the requests. */
export function runSample(entry: EventCase, mode: Mode): Promise<Run> {
	return pollOnce(entry, mode, { manual: true });
}

/** Runs the manual run of `entry` in the three modes and checks its sample items. */
export async function checkSample(entry: EventCase): Promise<IDataObject[]> {
	jest.setSystemTime(Date.parse(entry.now));
	const { include } = await checkRuns((mode) => runSample(entry, mode), entry);
	return include as IDataObject[];
}

// List searches and load options

type ListResult = { name: string; value: string | number | boolean };

export type ListCase = Expected & {
	method: string;
	kind: 'listSearch' | 'loadOptions';
	variant?: string;
	now: string;
	filter?: string;
	currentParameters?: Record<string, unknown>;
	world?: WorldOptions;
	/** The labels with Leave out, when they differ from those of Include. */
	labelsWithoutPersonalData?: string[];
};

export const listName = (entry: ListCase) =>
	`${entry.kind} ${entry.method}${entry.variant === undefined ? '' : `, ${entry.variant}`}`;

type ListMethod = (this: unknown, filter?: string) => Promise<unknown>;

/** Returns the method of `entry`: a list search or a load options method of the node. */
export function methodOf(entry: Pick<ListCase, 'kind' | 'method'>): ListMethod {
	const methods = (entry.kind === 'listSearch' ? listSearch : loadOptions) as Record<
		string,
		ListMethod
	>;
	return methods[entry.method];
}

/** Returns the entries of a list search result or of load options. */
function resultsOf(output: unknown): ListResult[] {
	return Array.isArray(output)
		? (output as INodePropertyOptions[])
		: ((output as INodeListSearchResult).results as ListResult[]);
}

/** Runs the list of `entry` once with `mode` against a fresh fake. */
export async function runList(entry: ListCase, mode: Mode): Promise<Run> {
	const fake = fakeAlfaview(entry.world);
	const ctx = loadOptionsContext({
		currentParameters: entry.currentParameters,
		credentials: credentialsFor(mode),
	});
	ctx.helpers.httpRequestWithAuthentication = fake.request;
	const output = await methodOf(entry).call(ctx, entry.filter);
	expect(fake.unknown).toEqual([]);
	return { output, requests: fake.requests };
}

/**
 * Runs the list of `entry` without the property, with Include and with Leave out, and checks the
 * requests, the labels and their order.
 */
export async function checkList(entry: ListCase): Promise<void> {
	jest.setSystemTime(Date.parse(entry.now));
	const runs = await checkRuns((mode) => runList(entry, mode), entry);
	const include = resultsOf(runs.include);
	const omit = resultsOf(runs.omit);
	expect(include.length).toBeGreaterThan(0);
	expect(omit.map((result) => result.value)).toEqual(include.map((result) => result.value));
	const labels = entry.labelsWithoutPersonalData ?? include.map((result) => result.name);
	expect(omit.map((result) => result.name)).toEqual(labels);
}

const LINK_FIELD = { roomId: ROOM };

/** A case of every list search and load options method of the node. */
export const LIST_CASES: ListCase[] = [
	{
		kind: 'listSearch',
		method: 'searchUsers',
		now: AFTER_EVENT,
		personal: true,
		kept: false,
		labelsWithoutPersonalData: [USER_ID],
	},
	{
		kind: 'listSearch',
		method: 'searchGuestLinks',
		now: AFTER_EVENT,
		currentParameters: LINK_FIELD,
		personal: true,
		kept: false,
		labelsWithoutPersonalData: [`Valid from 2026-10-07 (${GUEST_LINK_ID})`],
	},
	{
		kind: 'listSearch',
		method: 'searchMeetings',
		now: BEFORE_MEETING,
		personal: true,
		kept: false,
		labelsWithoutPersonalData: [`2026-10-12 10:00 (${MEETING_ID})`],
	},
	{ kind: 'listSearch', method: 'searchRooms', now: AFTER_EVENT, personal: false, kept: true },
	{
		kind: 'listSearch',
		method: 'searchRooms',
		variant: 'with a search text',
		now: AFTER_EVENT,
		filter: 'advisory',
		personal: false,
		kept: true,
	},
	{
		kind: 'listSearch',
		method: 'searchDepartments',
		now: AFTER_EVENT,
		personal: false,
		kept: true,
	},
	{
		kind: 'listSearch',
		method: 'searchGroupLinks',
		now: AFTER_EVENT,
		currentParameters: LINK_FIELD,
		personal: false,
		kept: true,
	},
	{
		kind: 'loadOptions',
		method: 'getPermissionGroups',
		now: AFTER_EVENT,
		personal: false,
		kept: true,
	},
	{
		kind: 'loadOptions',
		method: 'getBreakoutRooms',
		now: AFTER_EVENT,
		currentParameters: LINK_FIELD,
		personal: false,
		kept: true,
	},
	{
		kind: 'loadOptions',
		method: 'getSpokenLanguages',
		now: AFTER_EVENT,
		personal: false,
		kept: false,
	},
	{
		kind: 'loadOptions',
		method: 'getTranslationLanguages',
		now: AFTER_EVENT,
		personal: false,
		kept: false,
	},
	{
		kind: 'loadOptions',
		method: 'getPlanRoomTypes',
		now: AFTER_EVENT,
		personal: false,
		kept: false,
	},
];
