// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The fields that several operations share, their readers, and the shape of a resource module.
// A builder returns a field without displayOptions: a resource module shows it for its operations
// with `showFor`. returnAllFields applies `showFor` itself.
import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import type { OperationRunner } from './items';
import { readBoolean, readInteger } from './values/inputs';

/** A resource of the action node: its Operation field, its operations' fields and the runners. */
export type ResourceDescription = {
	operationProperty: INodeProperties;
	fields: INodeProperties[];
	/** The runner of each operation value of `operationProperty`. */
	runners: Record<string, OperationRunner>;
};

/** Shows `properties` only for `operations` of `resource`, keeping their other show rules. */
export function showFor(
	resource: string,
	operations: string[],
	properties: INodeProperties[],
): INodeProperties[] {
	return properties.map((property) => ({
		...property,
		displayOptions: {
			...property.displayOptions,
			show: { ...property.displayOptions?.show, resource: [resource], operation: operations },
		},
	}));
}

// Resource locators

/**
 * The form of an alfaview ID: a hyphenated UUID in any case, with optional spaces around it. The
 * API docs do not state the form, so it is observed, not guaranteed. The By ID mode refuses
 * another value.
 */
export const ALFAVIEW_ID_PATTERN =
	'^\\s*[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\s*$';

/**
 * Returns a locator with two modes: From List, filled by the `listSearch` method
 * `searchListMethod`, and By ID. The list starts empty in the From List mode. With
 * `listDependsOn`, the list loads again when one of these fields changes.
 */
function locator(options: {
	displayName: string;
	name: string;
	searchListMethod: string;
	required: boolean;
	hint?: string;
	listDependsOn?: string[];
}): INodeProperties {
	return {
		displayName: options.displayName,
		name: options.name,
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		...(options.required ? { required: true } : {}),
		...(options.hint !== undefined ? { hint: options.hint } : {}),
		...(options.listDependsOn !== undefined
			? { typeOptions: { loadOptionsDependsOn: options.listDependsOn } }
			: {}),
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: { searchListMethod: options.searchListMethod, searchable: true },
			},
			{
				displayName: 'By ID',
				name: 'id',
				type: 'string',
				placeholder: 'e.g. 0b7c5d2e-91a4-5f3b-8e27-0f4a6c9d1e22',
				validation: [
					{
						type: 'regex',
						properties: { regex: ALFAVIEW_ID_PATTERN, errorMessage: 'Not a valid alfaview ID' },
					},
				],
			},
		],
	};
}

/** The help of the Room field in front of a Breakout Room field. */
export const SUBROOM_LIST_ROOM_HELP =
	'The room of the breakout room. The list of the Breakout Room field shows the breakout rooms of this room.';

/** Returns the Room field: rooms from a searchable list, or an ID (also a meeting ID). */
export function roomLocator(options: { required: boolean; hint?: string }): INodeProperties {
	return locator({
		displayName: 'Room',
		name: 'roomId',
		searchListMethod: 'searchRooms',
		required: options.required,
		hint: options.hint,
	});
}

/** Returns the Parent Department field of Room > Create: departments from a list, or an ID. */
export function departmentLocator(): INodeProperties {
	return locator({
		displayName: 'Parent Department',
		name: 'parentId',
		searchListMethod: 'searchDepartments',
		required: false,
	});
}

/** Returns the User field: the users of the company from a searchable list, or an ID. */
export function userLocator(options: { required: boolean; hint?: string }): INodeProperties {
	return locator({
		displayName: 'User',
		name: 'userId',
		searchListMethod: 'searchUsers',
		required: options.required,
		hint: options.hint,
	});
}

/** Returns the Meeting field: the open meetings of the API key's user from a list, or an ID. */
export function meetingLocator(options: { required: boolean }): INodeProperties {
	return locator({
		displayName: 'Meeting',
		name: 'meetingId',
		searchListMethod: 'searchMeetings',
		required: options.required,
	});
}

/**
 * Returns the Guest Link field: the guest links of the room in the Room field, or an ID. Put a
 * Room field in front. The list loads again when the room changes.
 */
export function guestLinkLocator(options: { required: boolean; hint?: string }): INodeProperties {
	return locator({
		displayName: 'Guest Link',
		name: 'guestLinkId',
		searchListMethod: 'searchGuestLinks',
		required: options.required,
		hint: options.hint,
		listDependsOn: ['roomId.value'],
	});
}

/**
 * Returns the Group Link field: the group links of the room in the Room field, or an ID. Put a
 * Room field in front. The list loads again when the room changes.
 */
export function groupLinkLocator(options: { required: boolean }): INodeProperties {
	return locator({
		displayName: 'Group Link',
		name: 'groupLinkId',
		searchListMethod: 'searchGroupLinks',
		required: options.required,
		listDependsOn: ['roomId.value'],
	});
}

// Dropdowns

/** Returns the Permission Group field: the company's permission groups, in the company's order. */
export function permissionGroupOptions(options: {
	required: boolean;
	hint?: string;
}): INodeProperties {
	return {
		displayName: 'Permission Group Name or ID',
		name: 'permissionGroupId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getPermissionGroups' },
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		...(options.required ? { required: true } : {}),
		...(options.hint !== undefined ? { hint: options.hint } : {}),
	};
}

/**
 * Returns the Breakout Room field: the breakout rooms of the room in the Room field. Put a Room
 * field in front. Its name `subroomId` keeps the API term (the API calls it a subroom).
 */
export function subroomOptions(): INodeProperties {
	return {
		displayName: 'Breakout Room Name or ID',
		name: 'subroomId',
		type: 'options',
		typeOptions: {
			loadOptionsMethod: 'getBreakoutRooms',
			loadOptionsDependsOn: ['roomId.value'],
		},
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		required: true,
	};
}

// Date and time fields
//
// A date and time field is a text field, so the node gets the value as the user typed or mapped
// it. readDateTime reads it in the time zone of the step (stepTimeZone). The node does not use
// n8n's date picker: it gives no time zone, and it writes fewer forms than the parser accepts.

/** An example value that a date and time field shows while it is empty. */
export const DATE_TIME_PLACEHOLDER = '2026-10-27 10:00';

/** The time zone setting of a workflow, and where to find it. */
const WORKFLOW_TIME_ZONE = 'the time zone of the workflow (workflow Settings > Timezone)';

/**
 * Returns the common part of a date and time field's description. `zoneField` is the place of the
 * operation's Time Zone field, for example `Additional Fields > Time Zone`. Without it, values
 * without an offset are read in the time zone of the workflow.
 */
export function dateTimeDescription(zoneField?: string): string {
	const zone =
		zoneField === undefined ? WORKFLOW_TIME_ZONE : `${zoneField}, else in ${WORKFLOW_TIME_ZONE}`;
	return `Local time in ${zone}, for example 2026-10-27 10:00 or 27.10.2026 10:00. A value with an offset, for example 2026-10-27T10:00:00+01:00, and Unix time are exact times. 27/10/2026 works; 05/10/2026 is refused because day and month could be swapped. From another alfaview node, use a time without Local, for example start.`;
}

/**
 * Returns a date and time field: text with a placeholder. `description`, when given, comes before
 * the common part of dateTimeDescription(`zoneField`).
 */
export function dateTimeField(options: {
	displayName: string;
	name: string;
	required?: boolean;
	description?: string;
	zoneField?: string;
}): INodeProperties {
	const common = dateTimeDescription(options.zoneField);
	return {
		displayName: options.displayName,
		name: options.name,
		type: 'string',
		default: '',
		placeholder: DATE_TIME_PLACEHOLDER,
		...(options.required ? { required: true } : {}),
		description: options.description === undefined ? common : `${options.description} ${common}`,
	};
}

export const CREATE_MEETING_TIME_ZONE_DESCRIPTION = `Set this to the time zone of Start and End, for example Europe/Berlin. Start and End without an offset are read in it, and alfaview shows the meeting times to invitees in it. Leave empty to use ${WORKFLOW_TIME_ZONE}.`;

export const UPDATE_MEETING_TIME_ZONE_DESCRIPTION = `Set this to the time zone of Start and End, for example Europe/Berlin. Start and End without an offset are read in it, and alfaview shows the meeting times to invitees in it. Without it, the meeting keeps its time zone, and Start and End are read in ${WORKFLOW_TIME_ZONE}.`;

/**
 * The help of the Time Zone field of the guest link operations. There the field has two roles:
 * the node reads Valid From and Valid Until in it, and alfaview's email shows the times in it.
 */
export const GUEST_LINK_TIME_ZONE_DESCRIPTION = `Use the time zone of the event, for example Europe/Berlin. Valid From and Valid Until without an offset are read in it, and alfaview's email shows times in it. To show each guest their own time zone in the email, give Valid From and Valid Until with an offset. Leave empty to use ${WORKFLOW_TIME_ZONE}.`;

/**
 * Returns the Time Zone field of Meeting > Create and Update and of the guest link operations. The
 * node reads the date and time fields of the operation in it, and sends it to alfaview.
 */
export function timeZoneField(description: string): INodeProperties {
	return { displayName: 'Time Zone', name: 'timezone', type: 'string', default: '', description };
}

// Return All and Limit

/**
 * Returns the Return All and Limit fields of a Get Many operation, with the texts that n8n's lint
 * rules ask for.
 */
export function returnAllFields(resource: string, operation: string): INodeProperties[] {
	return showFor(
		resource,
		[operation],
		[
			{
				displayName: 'Return All',
				name: 'returnAll',
				type: 'boolean',
				default: false,
				description: 'Whether to return all results or only up to a given limit',
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				default: 50,
				typeOptions: { minValue: 1 },
				description: 'Max number of results to return',
				displayOptions: { show: { returnAll: [false] } },
			},
		],
	);
}

// Readers

/** Returns the value of a resource locator field: the ID of either mode. */
export function readLocator(ctx: IExecuteFunctions, name: string, itemIndex: number): unknown {
	return ctx.getNodeParameter(name, itemIndex, '', { extractValue: true });
}

/**
 * Returns the entries of a collection field (Additional Fields, Update Fields, Filters), or an
 * empty object when the field holds no object.
 */
export function readCollection(
	ctx: IExecuteFunctions,
	name: string,
	itemIndex: number,
): Record<string, unknown> {
	const value = ctx.getNodeParameter(name, itemIndex, {});
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

/** Returns the Limit of a Get Many operation, or `undefined` with Return All. */
export function readLimit(ctx: IExecuteFunctions, itemIndex: number): number | undefined {
	if (readBoolean(ctx.getNodeParameter('returnAll', itemIndex, false), 'Return All') === true) {
		return undefined;
	}
	return readInteger(ctx.getNodeParameter('limit', itemIndex, 50), 'Limit', { min: 1 }) ?? 50;
}
