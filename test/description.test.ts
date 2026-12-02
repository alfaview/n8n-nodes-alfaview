// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The descriptions of the action node and the trigger: the operation and event index, the fields
// of each operation and event, the dropdown methods that they name, and the texts. Lint checks the
// literal objects, and these tests check what the builders assemble.
import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';
import { AlfaviewApi } from '../credentials/AlfaviewApi.credentials';
import { Alfaview } from '../nodes/Alfaview/Alfaview.node';
import {
	ALFAVIEW_ID_PATTERN,
	CREATE_MEETING_TIME_ZONE_DESCRIPTION,
	DATE_TIME_PLACEHOLDER,
	dateTimeDescription,
	GUEST_LINK_TIME_ZONE_DESCRIPTION,
	UPDATE_MEETING_TIME_ZONE_DESCRIPTION,
} from '../nodes/Alfaview/fields';
import { RESOURCES, RUNNERS } from '../nodes/Alfaview/resources';
import { AlfaviewTrigger } from '../nodes/AlfaviewTrigger/AlfaviewTrigger.node';
import { EVENTS } from '../nodes/AlfaviewTrigger/events';
import {
	ALL_ROOMS_HELP,
	MEETING_ROOM_TRIGGER_HELP,
} from '../nodes/AlfaviewTrigger/events/triggerEvent';

/**
 * Each operation of the node, with its key in the reference list of actions and searches below, or
 * `null` for the five read operations without a key.
 */
const OPERATION_INDEX: { zapierKey: string | null; resource: string; operation: string }[] = [
	{ zapierKey: 'create_room', resource: 'room', operation: 'create' },
	{ zapierKey: 'update_room', resource: 'room', operation: 'update' },
	{ zapierKey: 'delete_room', resource: 'room', operation: 'delete' },
	{ zapierKey: 'find_room', resource: 'room', operation: 'getAll' },
	{ zapierKey: null, resource: 'room', operation: 'get' },
	{ zapierKey: 'create_breakout_room', resource: 'breakoutRoom', operation: 'create' },
	{ zapierKey: 'update_breakout_room', resource: 'breakoutRoom', operation: 'update' },
	{ zapierKey: 'delete_breakout_room', resource: 'breakoutRoom', operation: 'delete' },
	{ zapierKey: 'update_room_features', resource: 'roomFeature', operation: 'update' },
	{ zapierKey: 'reset_room_features', resource: 'roomFeature', operation: 'reset' },
	{ zapierKey: 'add_room_permission', resource: 'roomPermission', operation: 'add' },
	{ zapierKey: 'update_room_permission', resource: 'roomPermission', operation: 'update' },
	{ zapierKey: 'remove_room_permission', resource: 'roomPermission', operation: 'remove' },
	{ zapierKey: 'find_room_passcode', resource: 'passcode', operation: 'get' },
	{ zapierKey: 'regenerate_room_passcode', resource: 'passcode', operation: 'regenerate' },
	{ zapierKey: 'update_room_language_settings', resource: 'languageSetting', operation: 'update' },
	{ zapierKey: 'find_room_file_sharing', resource: 'fileSharing', operation: 'get' },
	{ zapierKey: 'update_room_file_sharing', resource: 'fileSharing', operation: 'update' },
	{ zapierKey: 'find_room_participant', resource: 'participant', operation: 'getAll' },
	{ zapierKey: 'create_meeting', resource: 'meeting', operation: 'create' },
	{ zapierKey: 'update_meeting', resource: 'meeting', operation: 'update' },
	{ zapierKey: 'cancel_meeting', resource: 'meeting', operation: 'cancel' },
	{ zapierKey: 'find_meeting', resource: 'meeting', operation: 'getAll' },
	{ zapierKey: null, resource: 'meeting', operation: 'get' },
	{ zapierKey: 'create_guest_link', resource: 'guestLink', operation: 'create' },
	{ zapierKey: 'update_guest_link', resource: 'guestLink', operation: 'update' },
	{ zapierKey: 'delete_guest_link', resource: 'guestLink', operation: 'delete' },
	{ zapierKey: 'delete_expired_guest_links', resource: 'guestLink', operation: 'deleteExpired' },
	{ zapierKey: 'find_guest_link', resource: 'guestLink', operation: 'getAll' },
	{ zapierKey: 'find_guest_link', resource: 'guestLink', operation: 'findOrCreate' },
	{ zapierKey: null, resource: 'guestLink', operation: 'get' },
	{ zapierKey: 'create_group_link', resource: 'groupLink', operation: 'create' },
	{ zapierKey: 'update_group_link', resource: 'groupLink', operation: 'update' },
	{ zapierKey: 'delete_group_link', resource: 'groupLink', operation: 'delete' },
	{ zapierKey: null, resource: 'groupLink', operation: 'get' },
	{ zapierKey: null, resource: 'groupLink', operation: 'getAll' },
	{ zapierKey: 'invite_user', resource: 'user', operation: 'invite' },
	{ zapierKey: 'delete_user', resource: 'user', operation: 'delete' },
	{ zapierKey: 'find_user', resource: 'user', operation: 'getAll' },
	{ zapierKey: 'find_guest_link_attendance', resource: 'attendance', operation: 'getForGuestLink' },
	{ zapierKey: 'find_company_statistics', resource: 'company', operation: 'getStatistics' },
];

/** Each event of the trigger node, with its key in the reference list of triggers below. */
const EVENT_INDEX: { zapierKey: string; event: string; name: string }[] = [
	{ zapierKey: 'new_room', event: 'newRoom', name: 'New Room' },
	{ zapierKey: 'new_meeting', event: 'newMeeting', name: 'New Meeting' },
	{ zapierKey: 'new_user', event: 'newUser', name: 'New User' },
	{ zapierKey: 'new_guest_link', event: 'newGuestLink', name: 'New Guest Link' },
	{ zapierKey: 'new_group_link', event: 'newGroupLink', name: 'New Group Link' },
	{ zapierKey: 'new_attendee', event: 'newAttendee', name: 'New Attendee in Room' },
	{
		zapierKey: 'new_attendance_report',
		event: 'newAttendanceReport',
		name: 'New Attendance Report',
	},
	{
		zapierKey: 'new_waiting_room_participant',
		event: 'newWaitingRoomParticipant',
		name: 'New Participant in Waiting Room',
	},
	{
		zapierKey: 'new_room_participant',
		event: 'newRoomParticipant',
		name: 'New Participant in Room',
	},
];

/** The reference list of triggers: the trigger node has an event for each key. */
const ZAPIER_TRIGGERS = [
	'new_attendance_report',
	'new_attendee',
	'new_group_link',
	'new_guest_link',
	'new_meeting',
	'new_room',
	'new_room_participant',
	'new_user',
	'new_waiting_room_participant',
];

/** The reference list of actions and searches: the action node has an operation for each key. */
const ZAPIER_ACTIONS_AND_SEARCHES = [
	'add_room_permission',
	'cancel_meeting',
	'create_breakout_room',
	'create_group_link',
	'create_guest_link',
	'create_meeting',
	'create_room',
	'delete_breakout_room',
	'delete_expired_guest_links',
	'delete_group_link',
	'delete_guest_link',
	'delete_room',
	'delete_user',
	'find_company_statistics',
	'find_guest_link',
	'find_guest_link_attendance',
	'find_meeting',
	'find_room',
	'find_room_file_sharing',
	'find_room_participant',
	'find_room_passcode',
	'find_user',
	'invite_user',
	'regenerate_room_passcode',
	'remove_room_permission',
	'reset_room_features',
	'update_breakout_room',
	'update_group_link',
	'update_guest_link',
	'update_meeting',
	'update_room',
	'update_room_features',
	'update_room_file_sharing',
	'update_room_language_settings',
	'update_room_permission',
];

const description = new Alfaview().description;
const methods = new Alfaview().methods;
const properties = description.properties;

const resourceProperty = properties.find(
	(property) => property.name === 'resource',
) as INodeProperties;
const resourceValues = (resourceProperty.options as INodePropertyOptions[]).map(
	(option) => option.value,
);

function operationProperty(resource: string): INodeProperties {
	const found = properties.find(
		(property) =>
			property.name === 'operation' && property.displayOptions?.show?.resource?.[0] === resource,
	);
	if (found === undefined) throw new Error(`No Operation field for ${resource}`);
	return found;
}

function operationValues(resource: string): string[] {
	return (operationProperty(resource).options as INodePropertyOptions[]).map(
		(option) => option.value as string,
	);
}

/** The fields of the operations, without the Resource and Operation fields. */
const fields = properties.filter(
	(property) => property.name !== 'resource' && property.name !== 'operation',
);

/** Returns the fields shown for `resource` and `operation`, in form order. */
function fieldsOf(resource: string, operation: string): INodeProperties[] {
	return fields.filter(
		(field) =>
			field.displayOptions?.show?.resource?.includes(resource) &&
			field.displayOptions?.show?.operation?.includes(operation),
	);
}

/** Returns every field of `list`, each collection followed by its entries, at any depth. */
function everyField(list: readonly INodeProperties[]): INodeProperties[] {
	return list.flatMap((field) => [
		field,
		...(field.type === 'collection' ? everyField(field.options as INodeProperties[]) : []),
	]);
}

/** Returns every text in a value, at any depth. */
function texts(value: unknown): string[] {
	if (typeof value === 'string') return [value];
	if (Array.isArray(value)) return value.flatMap(texts);
	if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(texts);
	return [];
}

describe('the operation index', () => {
	it.each(OPERATION_INDEX)(
		'$resource > $operation is in the form and in the registry',
		({ resource, operation }) => {
			expect(resourceValues).toContain(resource);
			expect(operationValues(resource)).toContain(operation);
			expect(typeof RUNNERS[resource]?.[operation]).toBe('function');
		},
	);

	it('gives each key of the reference list an operation, and leaves five read operations without a key', () => {
		const mirrored = [
			...new Set(
				OPERATION_INDEX.flatMap(({ zapierKey }) => (zapierKey === null ? [] : [zapierKey])),
			),
		];
		expect(mirrored.sort()).toEqual(ZAPIER_ACTIONS_AND_SEARCHES);
		expect(
			OPERATION_INDEX.filter(({ zapierKey }) => zapierKey === null)
				.map(({ resource, operation }) => `${resource} ${operation}`)
				.sort(),
		).toEqual(['groupLink get', 'groupLink getAll', 'guestLink get', 'meeting get', 'room get']);
	});

	it('registers no other operation, and the form offers exactly the registered ones', () => {
		const registered = Object.entries(RUNNERS).flatMap(([resource, runners]) =>
			Object.keys(runners).map((operation) => `${resource} ${operation}`),
		);
		const indexed = OPERATION_INDEX.map(({ resource, operation }) => `${resource} ${operation}`);
		expect(registered.sort()).toEqual([...indexed].sort());

		const offered = resourceValues.flatMap((resource) =>
			operationValues(resource as string).map((operation) => `${resource} ${operation}`),
		);
		expect(offered.sort()).toEqual([...indexed].sort());
	});

	it('has unique resource values and unique operation values per resource', () => {
		expect(new Set(resourceValues).size).toBe(resourceValues.length);
		expect(Object.keys(RESOURCES).sort()).toEqual([...(resourceValues as string[])].sort());
		for (const resource of resourceValues as string[]) {
			const values = operationValues(resource);
			expect(new Set(values).size).toBe(values.length);
		}
	});

	it('gives each operation an action, and Get Many the texts of n8n', () => {
		for (const resource of resourceValues as string[]) {
			for (const option of operationProperty(resource).options as INodePropertyOptions[]) {
				expect(option.action).toEqual(expect.any(String));
				if (option.value === 'getAll') {
					expect(option.name).toBe('Get Many');
					expect(option.action).toMatch(/^Get many /);
					expect(option.description).toMatch(/^Retrieve a list of /);
				}
			}
		}
	});
});

describe('the fields', () => {
	it('each show for an existing resource and operation', () => {
		for (const field of fields) {
			const [resource] = field.displayOptions?.show?.resource as string[];
			const operations = field.displayOptions?.show?.operation as string[];
			expect(resourceValues).toContain(resource);
			expect(operations.length).toBeGreaterThan(0);
			for (const operation of operations) {
				expect(operationValues(resource)).toContain(operation);
			}
		}
	});

	it('have unique names within each operation', () => {
		for (const { resource, operation } of OPERATION_INDEX) {
			const names = fieldsOf(resource, operation).map((field) => field.name);
			expect(new Set(names).size).toBe(names.length);
		}
	});

	it('list the entries of every collection sorted by label, as the lint rule asks', () => {
		for (const field of everyField(fields).filter((entry) => entry.type === 'collection')) {
			const labels = (field.options as INodeProperties[]).map((entry) => entry.displayName);
			expect(labels).toEqual([...labels].sort((left, right) => left.localeCompare(right)));
		}
	});

	it('give every Get Many a Return All and a Limit of 50 shown without Return All', () => {
		for (const { resource, operation } of OPERATION_INDEX.filter(
			(row) => row.operation === 'getAll',
		)) {
			const [returnAll, limit] = fieldsOf(resource, operation).filter((field) =>
				['returnAll', 'limit'].includes(field.name),
			);
			expect(returnAll).toMatchObject({ type: 'boolean', default: false });
			expect(limit).toMatchObject({
				type: 'number',
				default: 50,
				typeOptions: { minValue: 1 },
				displayOptions: { show: { returnAll: [false] } },
			});
		}
	});

	it('name only dropdown methods that exist', () => {
		for (const field of everyField(fields)) {
			const loadOptionsMethod = field.typeOptions?.loadOptionsMethod;
			if (loadOptionsMethod !== undefined) {
				expect(Object.keys(methods.loadOptions)).toContain(loadOptionsMethod);
				expect(field.displayName).toMatch(
					field.type === 'multiOptions' ? / Names or IDs$/ : / Name or ID$/,
				);
			}
			for (const mode of field.modes ?? []) {
				const searchListMethod = mode.typeOptions?.searchListMethod;
				if (searchListMethod !== undefined) {
					expect(Object.keys(methods.listSearch)).toContain(searchListMethod);
				}
			}
		}
	});

	it('put the Room field in front of every Breakout Room field, which reloads with it', () => {
		for (const operation of ['delete', 'update']) {
			const names = fieldsOf('breakoutRoom', operation).map((field) => field.name);
			expect(names.indexOf('roomId')).toBeLessThan(names.indexOf('subroomId'));
			const breakoutRoom = fieldsOf('breakoutRoom', operation).find(
				(field) => field.name === 'subroomId',
			);
			expect(breakoutRoom?.typeOptions?.loadOptionsDependsOn).toEqual(['roomId.value']);
		}
	});

	it('name the breakout room resource, its operations and fields with the customer term', () => {
		expect(resourceProperty.options).toContainEqual({
			name: 'Breakout Room',
			value: 'breakoutRoom',
		});
		expect(
			(operationProperty('breakoutRoom').options as INodePropertyOptions[]).map(
				({ value, action }) => [value, action],
			),
		).toEqual([
			['create', 'Create a breakout room'],
			['delete', 'Delete a breakout room'],
			['update', 'Update a breakout room'],
		]);
		const labels = (operation: string) =>
			fieldsOf('breakoutRoom', operation).map((field) => [field.name, field.displayName]);
		expect(labels('create')).toEqual([
			['roomId', 'Room'],
			['displayName', 'Breakout Room Name'],
		]);
		expect(labels('delete')).toEqual([
			['breakoutRoomDeleteNotice', 'Deleting a breakout room cannot be undone.'],
			['roomId', 'Room'],
			['subroomId', 'Breakout Room Name or ID'],
		]);
		expect(labels('update')).toEqual([
			['roomId', 'Room'],
			['subroomId', 'Breakout Room Name or ID'],
			['displayName', 'Breakout Room Name'],
		]);
		expect(Object.keys(methods.loadOptions)).toContain('getBreakoutRooms');
	});

	it('put the Room field in front of every link field, whose list loads again with it', () => {
		const linkFields = fields.filter((field) =>
			['guestLinkId', 'groupLinkId'].includes(field.name),
		);
		expect(linkFields.length).toBeGreaterThan(0);
		for (const linkField of linkFields) {
			const [resource] = linkField.displayOptions?.show?.resource as string[];
			for (const operation of linkField.displayOptions?.show?.operation as string[]) {
				const names = fieldsOf(resource, operation).map((field) => field.name);
				expect(names.indexOf('roomId')).toBeGreaterThanOrEqual(0);
				expect(names.indexOf('roomId')).toBeLessThan(names.indexOf(linkField.name));
			}
			expect(linkField.typeOptions?.loadOptionsDependsOn).toEqual(['roomId.value']);
		}
	});

	it('give every email field the same placeholder', () => {
		const emailFields = everyField(fields).filter((field) => field.name === 'emailAddress');
		expect(emailFields.length).toBeGreaterThanOrEqual(6);
		for (const field of emailFields) {
			expect(field.placeholder).toBe('name@email.com');
		}
	});

	it('give every locator the modes From List and By ID, with an alfaview ID check', () => {
		const locators = fields.filter((field) => field.type === 'resourceLocator');
		expect(locators.length).toBeGreaterThan(0);
		for (const field of locators) {
			expect(field.default).toEqual({ mode: 'list', value: '' });
			expect(field.modes?.map((mode) => [mode.name, mode.displayName])).toEqual([
				['list', 'From List'],
				['id', 'By ID'],
			]);
		}
	});

	it('accept a hyphenated UUID in any case in the By ID mode, and nothing else', () => {
		const pattern = new RegExp(ALFAVIEW_ID_PATTERN);
		expect(pattern.test('0b7c5d2e-91a4-5f3b-8e27-0f4a6c9d1e22')).toBe(true);
		expect(pattern.test(' 0B7C5D2E-91A4-5F3B-8E27-0F4A6C9D1E22 ')).toBe(true);
		expect(pattern.test('0b7c5d2e91a45f3b8e270f4a6c9d1e22')).toBe(false);
		expect(pattern.test('Advisory Room')).toBe(false);
		expect(pattern.test('0b7c5d2e-91a4-5f3b-8e27-0f4a6c9d1e22x')).toBe(false);
	});
});

const trigger = new AlfaviewTrigger();
const triggerProperties = trigger.description.properties;
const eventProperty = triggerProperties[0];
const eventOptions = eventProperty.options as INodePropertyOptions[];
const eventFields = triggerProperties.slice(1);

/** Returns the trigger fields shown for `event`, in form order. */
function fieldsOfEvent(event: string): INodeProperties[] {
	return eventFields.filter((field) => field.displayOptions?.show?.event?.includes(event));
}

/**
 * The date and time fields of each operation, and the description of its Time Zone field when it
 * has one.
 */
const DATE_TIME_OPERATIONS: {
	resource: string;
	operation: string;
	names: string[];
	timeZoneDescription?: string;
}[] = [
	{
		resource: 'meeting',
		operation: 'create',
		names: ['start', 'end', 'until'],
		timeZoneDescription: CREATE_MEETING_TIME_ZONE_DESCRIPTION,
	},
	{
		resource: 'meeting',
		operation: 'update',
		names: ['start', 'end', 'until'],
		timeZoneDescription: UPDATE_MEETING_TIME_ZONE_DESCRIPTION,
	},
	{ resource: 'meeting', operation: 'getAll', names: ['from', 'to'] },
	{
		resource: 'guestLink',
		operation: 'create',
		names: ['validFrom', 'validUntil'],
		timeZoneDescription: GUEST_LINK_TIME_ZONE_DESCRIPTION,
	},
	{
		resource: 'guestLink',
		operation: 'findOrCreate',
		names: ['validFrom', 'validUntil'],
		timeZoneDescription: GUEST_LINK_TIME_ZONE_DESCRIPTION,
	},
	{
		resource: 'guestLink',
		operation: 'update',
		names: ['validFrom', 'validUntil'],
		timeZoneDescription: GUEST_LINK_TIME_ZONE_DESCRIPTION,
	},
	{ resource: 'groupLink', operation: 'create', names: ['validFrom', 'validUntil'] },
	{ resource: 'groupLink', operation: 'update', names: ['validFrom', 'validUntil'] },
	{ resource: 'attendance', operation: 'getForGuestLink', names: ['from', 'to'] },
	{ resource: 'company', operation: 'getStatistics', names: ['from', 'to'] },
];

/** A field of an operation, and the display name of the collection that holds it. */
type PlacedField = { field: INodeProperties; collection: string | undefined };

/**
 * Returns the fields of an operation. A collection gives its entries, each with the collection's
 * display name.
 */
function placedFields(resource: string, operation: string): PlacedField[] {
	return fieldsOf(resource, operation).flatMap<PlacedField>((field) =>
		field.type === 'collection'
			? (field.options as INodeProperties[]).map((entry) => ({
					field: entry,
					collection: field.displayName,
				}))
			: [{ field, collection: undefined }],
	);
}

describe('the date and time fields', () => {
	it('are never a date picker, in the node or in the trigger', () => {
		const all = [...everyField(fields), ...triggerProperties];
		expect(all.filter((field) => field.type === 'dateTime').map((field) => field.name)).toEqual([]);
	});

	it('are exactly the 22 listed fields, each a text field with the placeholder', () => {
		const withPlaceholder = OPERATION_INDEX.flatMap(({ resource, operation }) =>
			placedFields(resource, operation)
				.filter(({ field }) => field.placeholder === DATE_TIME_PLACEHOLDER)
				.map(({ field }) => `${resource} ${operation} ${field.name}`),
		);
		const expected = DATE_TIME_OPERATIONS.flatMap(({ resource, operation, names }) =>
			names.map((name) => `${resource} ${operation} ${name}`),
		);
		expect(expected).toHaveLength(22);
		expect(withPlaceholder.sort()).toEqual([...expected].sort());
		for (const { resource, operation, names } of DATE_TIME_OPERATIONS) {
			for (const name of names) {
				const placed = placedFields(resource, operation).find(({ field }) => field.name === name);
				expect(placed?.field).toMatchObject({ type: 'string', default: '' });
			}
		}
	});

	it.each(DATE_TIME_OPERATIONS)(
		'$resource > $operation names the place of its Time Zone field, else the workflow setting',
		({ resource, operation, names, timeZoneDescription }) => {
			const placed = placedFields(resource, operation);
			const zone = placed.find(({ field }) => field.name === 'timezone');
			if (timeZoneDescription === undefined) {
				expect(zone).toBeUndefined();
			} else {
				expect(zone?.field).toEqual({
					displayName: 'Time Zone',
					name: 'timezone',
					type: 'string',
					default: '',
					description: timeZoneDescription,
				});
			}
			const place = zone === undefined ? undefined : `${zone.collection} > Time Zone`;
			for (const name of names) {
				const { field } = placed.find((entry) => entry.field.name === name) as {
					field: INodeProperties;
				};
				expect(field.description?.endsWith(dateTimeDescription(place))).toBe(true);
			}
		},
	);

	it('have no Time Zone field in other operations', () => {
		const withZone = OPERATION_INDEX.filter(({ resource, operation }) =>
			placedFields(resource, operation).some(({ field }) => field.name === 'timezone'),
		).map(({ resource, operation }) => `${resource} ${operation}`);
		expect(withZone.sort()).toEqual(
			DATE_TIME_OPERATIONS.filter((row) => row.timeZoneDescription !== undefined)
				.map(({ resource, operation }) => `${resource} ${operation}`)
				.sort(),
		);
	});

	it('say where the workflow time zone is set, and to map a time without Local', () => {
		expect(dateTimeDescription()).toBe(
			'Local time in the time zone of the workflow (workflow Settings > Timezone), for example 2026-10-27 10:00 or 27.10.2026 10:00. A value with an offset, for example 2026-10-27T10:00:00+01:00, and Unix time are exact times. 27/10/2026 works; 05/10/2026 is refused because day and month could be swapped. From another alfaview node, use a time without Local, for example start.',
		);
		expect(dateTimeDescription('Options > Time Zone')).toMatch(
			/^Local time in Options > Time Zone, else in the time zone of the workflow \(workflow Settings > Timezone\), for example /,
		);
	});
});

describe('the event index', () => {
	it.each(EVENT_INDEX)(
		'the event $event, named $name, is in the form and in the registry',
		({ event, name }) => {
			expect(eventOptions).toContainEqual(expect.objectContaining({ name, value: event }));
			expect(typeof EVENTS[event]?.start).toBe('function');
		},
	);

	it('gives each key of the reference list an event, and offers and registers no other event', () => {
		expect(EVENT_INDEX.map((row) => row.zapierKey).sort()).toEqual(ZAPIER_TRIGGERS);
		const indexed = EVENT_INDEX.map((row) => row.event).sort();
		expect(Object.keys(EVENTS).sort()).toEqual(indexed);
		expect(eventOptions.map((option) => option.value).sort()).toEqual(indexed);
	});

	it('lists the events sorted by name, each with a description', () => {
		const names = eventOptions.map((option) => option.name);
		expect(names).toEqual([...names].sort((left, right) => left.localeCompare(right)));
		for (const option of eventOptions) {
			expect(option.description).toMatch(/^Triggers when /);
		}
	});
});

describe('the trigger fields', () => {
	it('each show for one existing event', () => {
		for (const field of eventFields) {
			const events = field.displayOptions?.show?.event as string[];
			expect(events).toHaveLength(1);
			expect(Object.keys(EVENTS)).toContain(events[0]);
		}
	});

	it('have unique names within each event', () => {
		for (const { event } of EVENT_INDEX) {
			const names = fieldsOfEvent(event).map((field) => field.name);
			expect(new Set(names).size).toBe(names.length);
		}
	});

	it('name only list methods that the trigger has', () => {
		const locators = eventFields.filter((field) => field.type === 'resourceLocator');
		expect(locators.length).toBe(6);
		for (const field of locators) {
			for (const mode of field.modes ?? []) {
				const searchListMethod = mode.typeOptions?.searchListMethod;
				if (searchListMethod !== undefined) {
					expect(Object.keys(trigger.methods.listSearch)).toContain(searchListMethod);
				}
			}
		}
	});

	it('give an optional Room field the hint about all rooms, and a required one the meeting hint', () => {
		for (const field of eventFields.filter((entry) => entry.name === 'roomId')) {
			expect(field.hint).toBe(field.required === true ? MEETING_ROOM_TRIGGER_HELP : ALL_ROOMS_HELP);
		}
		const required = (event: string) =>
			fieldsOfEvent(event).find((field) => field.name === 'roomId')?.required === true;
		expect(EVENT_INDEX.filter((row) => required(row.event)).map((row) => row.event)).toEqual([
			'newAttendee',
			'newWaitingRoomParticipant',
			'newRoomParticipant',
		]);
	});

	it('default the Participants field to Everyone in the waiting room and to Guests in the room', () => {
		const scope = (event: string) =>
			fieldsOfEvent(event).find((field) => field.name === 'participantScope')?.default;
		expect(scope('newWaitingRoomParticipant')).toBe('everyone');
		expect(scope('newRoomParticipant')).toBe('guests');
	});

	it('are a new list in each trigger, because n8n adds Poll Times to the list each time it loads the node', () => {
		const loaded = new AlfaviewTrigger();
		loaded.description.properties.unshift({
			displayName: 'Poll Times',
			name: 'pollTimes',
			type: 'fixedCollection',
			default: {},
		});
		const reloaded = new AlfaviewTrigger().description.properties;
		expect(reloaded.filter((field) => field.name === 'pollTimes')).toEqual([]);
	});
});

describe('the texts', () => {
	it('have no en dash or em dash in the node, the trigger or the credential', () => {
		const dashes = [String.fromCharCode(0x2013), String.fromCharCode(0x2014)];
		const all = [...texts(description), ...texts(trigger.description), ...texts(new AlfaviewApi())];
		expect(all.length).toBeGreaterThan(100);
		expect(all.filter((text) => dashes.some((dash) => text.includes(dash)))).toEqual([]);
	});

	it('call a breakout room by that name, never subroom or breakout group', () => {
		const all = [...texts(description), ...texts(trigger.description), ...texts(new AlfaviewApi())];
		const apiTerm = /\bsub[- ]?rooms?\b|\bbreakout groups?\b/i;
		expect(all.filter((text) => apiTerm.test(text))).toEqual([]);
		expect(all).toContain('Breakout Room Name or ID');
	});

	it('make the action node usable as a tool, and not the trigger', () => {
		expect(description.usableAsTool).toBe(true);
		expect(trigger.description.usableAsTool).toBeUndefined();
	});

	it('never mark a collection entry as required, also the generated ones', () => {
		for (const field of everyField(fields).filter((entry) => entry.type === 'collection')) {
			for (const entry of field.options as INodeProperties[]) {
				expect(entry.required).toBeUndefined();
			}
		}
	});
});
