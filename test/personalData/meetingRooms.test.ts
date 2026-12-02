// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The marker test of the option Personal data in a meeting room, for every item that names its
// room and for the room lists. alfaview names a meeting room after the meeting title, so with
// Leave out, `roomName` and the `displayName` of a room item are null there.
import { MEETING_ROOM_MESSAGE } from '../../nodes/Alfaview/resources/guestLink';
import { executeContext } from '../helpers/context';
import { errorOf, execute } from '../helpers/node';
import { fakeAlfaview, PERSONAL_MARKER, ROOM_ID } from './fakeAlfaview';
import {
	AFTER_EVENT,
	checkEvent,
	checkList,
	checkOperation,
	checkSample,
	credentialsFor,
	EVENT_CASES,
	eventName,
	holds,
	leavesOf,
	listName,
	MODES,
	OPERATION_CASES,
	operationName,
	pollTwice,
	runOperation,
	runSample,
	type EventCase,
	type ListCase,
	type OperationCase,
} from './markerCases';

beforeEach(() => {
	jest.useFakeTimers({ now: Date.parse(AFTER_EVENT) });
});

afterEach(() => {
	jest.useRealTimers();
});

type NameKey = 'roomName' | 'displayName';

/**
 * Returns the operation case named `name`, run in a meeting room with `nameKey` as the key of the
 * room name, and with `overrides`.
 */
function operationInMeetingRoom(
	name: string,
	nameKey: NameKey,
	overrides: Partial<OperationCase> = {},
): OperationCase {
	const entry = OPERATION_CASES.find(
		(candidate) => operationName(candidate) === name,
	) as OperationCase;
	return {
		...entry,
		variant: `${entry.variant === undefined ? '' : `${entry.variant}, `}in a meeting room`,
		world: { ...entry.world, meetingRoom: true },
		meetingRoomName: [nameKey],
		personal: true,
		...overrides,
	};
}

/** Returns the case of `event`, run in a meeting room in the same way. */
function eventInMeetingRoom(
	event: string,
	nameKey: NameKey,
	overrides: Partial<EventCase> = {},
): EventCase {
	const entry = EVENT_CASES.find((candidate) => candidate.event === event) as EventCase;
	return {
		...entry,
		variant: 'in a meeting room',
		world: { ...entry.world, meetingRoom: true },
		meetingRoomName: [nameKey],
		personal: true,
		...overrides,
	};
}

/**
 * Every operation whose items name their room, by the name of its case in an ordinary room. Guest
 * Link > Delete Expired stops in a meeting room (its own test below). `kept` is false where the
 * room name holds the only kept marker of the ordinary room, because the name of a meeting room
 * holds the personal marker instead.
 */
const NAMING_OPERATIONS: [string, NameKey, Partial<OperationCase>?][] = [
	['room > create', 'displayName'],
	['room > update', 'displayName'],
	['room > get', 'displayName'],
	['room > getAll', 'displayName', { parameters: { filters: { displayName: 'Review' } } }],
	['passcode > regenerate', 'roomName', { kept: false }],
	['passcode > get', 'roomName', { kept: false }],
	['guestLink > create', 'roomName'],
	['guestLink > findOrCreate', 'roomName'],
	['guestLink > findOrCreate, the create half', 'roomName'],
	['guestLink > update', 'roomName'],
	['guestLink > get', 'roomName'],
	['guestLink > getAll', 'roomName'],
	['groupLink > create', 'roomName'],
	['groupLink > update', 'roomName'],
	['groupLink > get', 'roomName'],
	['groupLink > getAll', 'roomName'],
	['participant > getAll', 'roomName', { kept: false }],
];
const MEETING_ROOM_OPERATIONS = NAMING_OPERATIONS.map(([name, key, overrides]) =>
	operationInMeetingRoom(name, key, overrides),
);

/** Every event whose items name their room, in its polls and in its manual run. */
const NAMING_EVENTS: [string, NameKey, Partial<EventCase>?][] = [
	['newRoom', 'displayName'],
	['newGuestLink', 'roomName'],
	['newGroupLink', 'roomName'],
	['newAttendee', 'roomName', { kept: false }],
	['newAttendanceReport', 'roomName', { kept: false }],
	['newWaitingRoomParticipant', 'roomName', { kept: false }],
	['newRoomParticipant', 'roomName', { kept: false }],
];
const MEETING_ROOM_EVENTS = NAMING_EVENTS.map(([event, key, overrides]) =>
	eventInMeetingRoom(event, key, overrides),
);

/** Returns the name of the manual run of the event named `name`. */
const manualRun = (name: string) => `${name}, the manual run`;

/** Returns whether an item names its room: `roomName`, or `displayName` of a room item. */
function namesItsRoom(items: unknown, shape: string): boolean {
	return leavesOf(items).some(
		(leaf) => leaf.keys === 'roomName' || (shape === 'room' && leaf.keys === 'displayName'),
	);
}

/** Checks that the items name their room, and that each room name holds the meeting title. */
function expectMeetingTitles(items: unknown, nameKeys: readonly string[] | undefined): void {
	const names = leavesOf(items).filter((leaf) => nameKeys?.includes(leaf.keys));
	expect(names.length).toBeGreaterThan(0);
	for (const name of names) expect(holds(name.value, PERSONAL_MARKER)).toBe(true);
}

describe('Personal data in the items that name a meeting room', () => {
	it('has a case for every operation, poll and manual run whose items name their room', async () => {
		const naming: string[] = [];
		for (const entry of OPERATION_CASES) {
			jest.setSystemTime(Date.parse(entry.now));
			const { output } = await runOperation(entry, 'include');
			if (namesItsRoom(output, entry.shape)) naming.push(operationName(entry));
		}
		for (const entry of EVENT_CASES) {
			jest.setSystemTime(Date.parse(entry.now));
			const polls = await pollTwice(entry, 'include');
			if (namesItsRoom(polls.output, entry.shape)) naming.push(eventName(entry));
			const sample = await runSample(entry, 'include');
			if (namesItsRoom(sample.output, entry.shape)) naming.push(manualRun(eventName(entry)));
		}
		const covered = [
			...NAMING_OPERATIONS.map(([name]) => name),
			...NAMING_EVENTS.flatMap(([event]) => [event, manualRun(event)]),
			'guestLink > deleteExpired',
		];
		expect(covered.sort()).toEqual(naming.sort());
	});

	it.each(MEETING_ROOM_OPERATIONS.map((entry) => [operationName(entry), entry] as const))(
		'%s',
		async (_name, entry) => {
			expectMeetingTitles(await checkOperation(entry), entry.meetingRoomName);
		},
	);

	it.each(MEETING_ROOM_EVENTS.map((entry) => [eventName(entry), entry] as const))(
		'%s',
		async (_name, entry) => {
			expectMeetingTitles(await checkEvent(entry), entry.meetingRoomName);
		},
	);

	it.each(MEETING_ROOM_EVENTS.map((entry) => [manualRun(eventName(entry)), entry] as const))(
		'%s',
		async (_name, entry) => {
			expectMeetingTitles(await checkSample(entry), entry.meetingRoomName);
		},
	);

	it('stops Guest Link > Delete Expired in a meeting room before its output, with a text that names no room', async () => {
		for (const mode of MODES) {
			const fake = fakeAlfaview({ meetingRoom: true });
			const ctx = executeContext({
				parameters: {
					resource: 'guestLink',
					operation: 'deleteExpired',
					roomId: { __rl: true, mode: 'id', value: ROOM_ID },
				},
				credentials: credentialsFor(mode),
			});
			ctx.helpers.httpRequestWithAuthentication = fake.request;
			const error = await errorOf(execute(ctx));
			expect(fake.unknown).toEqual([]);
			expect(error.message).toBe(MEETING_ROOM_MESSAGE);
		}
	});
});

/**
 * alfaview lists only rooms of the type that the room lists ask for, so no meeting room shows
 * there. These cases check that a meeting room in such a list shows its room ID with Leave out.
 */
const LIST_CASES: ListCase[] = (['searchRooms', 'searchDepartments'] as const).map((method) => ({
	kind: 'listSearch',
	method,
	variant: 'a meeting room in its list',
	now: AFTER_EVENT,
	world: { meetingRoom: true },
	personal: true,
	kept: false,
	labelsWithoutPersonalData: [ROOM_ID],
}));

describe('Personal data in the labels of a meeting room', () => {
	it.each(LIST_CASES.map((entry) => [listName(entry), entry] as const))(
		'%s',
		async (_name, entry) => {
			await checkList(entry);
		},
	);
});
