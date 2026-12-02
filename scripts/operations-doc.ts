// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The text of docs/operations.md: each operation of the alfaview node and each event of the
// alfaview Trigger with its fields, read from the descriptions of the two nodes. Run
// `npm run docs:operations` after a change of an operation, a field or an event:
// test/operationsDoc.test.ts fails while the page differs from this text.
import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';
import { Alfaview } from '../nodes/Alfaview/Alfaview.node';
import { dateTimeDescription } from '../nodes/Alfaview/fields';
import { AlfaviewTrigger } from '../nodes/AlfaviewTrigger/AlfaviewTrigger.node';

/** The path of the page, from the root of the package. */
export const OPERATIONS_DOC_PATH = 'docs/operations.md';

/**
 * One row of the table of the fields of an operation or an event. `zoneField` is set for a date
 * and time field only: the row name of the Time Zone field that reads it, or `null` for the time
 * zone of the workflow.
 */
type FieldRow = {
	name: string;
	type: string;
	required: boolean;
	default: string;
	description: string;
	zoneField?: string | null;
};

/**
 * The keys of a field that the page reads, or leaves out on purpose: `placeholder` is only an
 * example value, and `noDataExpression` marks the Resource, Operation and Event fields. A field
 * with another key stops the script, so that the page loses no rule of a field.
 */
const FIELD_KEYS = new Set([
	'displayName',
	'name',
	'type',
	'default',
	'required',
	'description',
	'hint',
	'placeholder',
	'options',
	'typeOptions',
	'modes',
	'displayOptions',
	'noDataExpression',
]);

/**
 * The keys of `typeOptions` that the page reads, or leaves out on purpose: the section Fields says
 * that the lists of the link fields and of Breakout Room follow the Room field
 * (`loadOptionsDependsOn`), and `rows` only sizes a text box.
 */
const TYPE_OPTION_KEYS = new Set([
	'minValue',
	'maxValue',
	'loadOptionsMethod',
	'loadOptionsDependsOn',
	'rows',
]);

/** The fields that select the resource, the operation and the event. */
const SELECTORS = ['resource', 'operation', 'event'];

/** An HTML link of a description, which the page writes as a Markdown link. */
const HTML_LINK = /<a href="([^"]+)">([^<]+)<\/a>/g;

/** A start of HTML that the page cannot show as text. */
const OTHER_HTML = /<[a-zA-Z!?/]/;

/**
 * The text that each date and time field shares at the end of its description: the forms of a
 * value and the time zone that reads it. The section Fields gives it once, so a row keeps only the
 * text of its own field. A field read in the time zone of the workflow ends with
 * WORKFLOW_DATE_TIME. A field read in a Time Zone field ends with the place of that field between
 * ZONE_DATE_TIME_START and ZONE_DATE_TIME_END.
 */
const WORKFLOW_DATE_TIME = dateTimeDescription();
const [ZONE_DATE_TIME_START, ZONE_DATE_TIME_END] = dateTimeDescription('\u0000').split('\u0000');

/** The row name of a Time Zone field, also inside a collection. */
const TIME_ZONE_ROW = /(^|> )Time Zone$/;

/**
 * Returns the lines of the section Fields. `zoneOperations` names each operation with a Time Zone
 * field, such as "Meeting > Create", in the order of the node.
 */
function fieldsText(zoneOperations: string[]): string[] {
	return [
		'## Fields',
		'',
		'- You choose a room, a department, a user, a meeting, a guest link or a group link From List or By ID. The list of a link field shows the links of the room in the Room field, so choose the room first.',
		'- n8n loads the permission groups, the breakout rooms, the languages and the room types of your plan from alfaview. The Breakout Room field lists the breakout rooms of the room in the Room field, so choose the room first.',
		'- Additional Fields, Update Fields, Filters, Options and the other groups hold optional fields. A field of a group has no value until you add it with the button of the group, such as Add Field. Then it gets the value of the Default column.',
		'- A field of the type date and time is a text field. It takes a local time, such as `2026-10-27 10:00` or `27.10.2026 10:00`. A time with an offset, such as `2026-10-27T10:00:00+01:00`, and a Unix time are exact times. `27/10/2026` works, but the node refuses `05/10/2026`, because the day and the month could be swapped. From another alfaview node, map a time without Local, such as `start` ([The forms of a date and time](dates-and-time-zones.md#the-forms-of-a-date-and-time)).',
		`- The node reads a local time in the Time Zone field of the operation, else in the time zone of the workflow (workflow Settings > Timezone). These operations have a Time Zone field: ${nameList(zoneOperations, 'and')} ([The time zone of a step](dates-and-time-zones.md#the-time-zone-of-a-step)).`,
		'- Meeting > Create and Update make a meeting repeat with Repeat, Every, Ends After (Occurrences) and Until of Additional Fields and Update Fields:',
		'  - Repeat is Daily, Weekly, Monthly or Yearly. A weekly series repeats on the weekday of Start, and a monthly series on its day of the month, in the time zone of the meeting.',
		'  - Every is the interval in days, weeks, months or years. With Weekly, 2 repeats the meeting every second week. Its default is 1.',
		'  - Ends After (Occurrences) is the number of occurrences, and Until is the last day on which an occurrence starts. Set one of them, or neither for a series without an end. A date without a time in Until, such as `2026-12-31`, means the end of that day in the time zone of the step.',
		'  - Recurrence Rule takes an RFC 5545 rule, such as `FREQ=WEEKLY;BYDAY=MO,WE`, with or without the prefix `RRULE:`. It overrides Repeat, Every, Ends After (Occurrences) and Until.',
		'',
		'  Start is the start of the first occurrence, and End minus Start is the length of each occurrence. In Meeting > Update without Start, alfaview keeps the current start as the start of the first occurrence. Before any request, the node checks these values, with a message that names the field. A rule cannot repeat more often than daily, and it cannot set a time of day, because Start sets the time. Until cannot be in the past or before Start. alfaview checks what the node cannot check, such as a rule whose days never come before Until, or Until in Meeting > Update without Start. Then the node shows the message of alfaview.',
		'- Get Many has Return All and Limit (default 50). The node sorts some results after it reads them: the guest links, the group links, the meetings, and the rooms with a Room Name. There, a limit does not save requests.',
		'',
	];
}

const OUTPUTS_TEXT = [
	'## Outputs and errors',
	'',
	'- An output gives `null` for a value that is absent, and for a time that alfaview leaves unset. Times are ISO 8601 timestamps. No output holds access keys or the permission lists of a room.',
	'- The `locale` of a user or a guest link is `null` when the user or the link has no language, for which alfaview answers `unknown`.',
	'- Nested values (`quotas`, `features`, `subrooms`, `groupLinks`, `guests`, `periods`) stay nested. The Split Out node splits them into items. A room holds its breakout rooms in `subrooms`, and a participant names their breakout room in `subroomId`: the output keys keep the names of the API.',
	'- A delete returns `{ id, deleted: true }`.',
	'- Attendance > Get for Guest Link gives whether the guest attended, the minutes, the first join and the last leave. Meeting > Create, Get, Update and Cancel give the join URLs of the meeting, such as `guestJoinUrl`. Meeting > Get Many gives no join URLs.',
	'- A link that the node creates gets the origin `n8n` when Origin is empty.',
	'- Meetings, guest links, group links, the attendance of a guest link and the company statistics have a Local text next to each schedule time, such as `startLocal`: `2026-10-27 10:00 Europe/Berlin` ([Dates and time zones](dates-and-time-zones.md)).',
	'- Group Link > Get Many and Guest Link > Get Many give the newest link first. Meeting > Get Many gives the best match first. Participant > Get Many gives the people in the waiting room first, then the longest wait or visit first.',
	'- Each Get Many, Passcode > Get, File Sharing > Get and Attendance > Get for Guest Link give no item when they find nothing. To get an empty item, turn on Always Output Data in the settings of the node. Room > Get, Meeting > Get, Guest Link > Get and Group Link > Get fail when the ID does not exist. Passcode > Get gives no item for a room without a passcode. It fails for a room that alfaview does not find, or that the credential cannot see, with the message `alfaview could not find the room. It was deleted, or this credential cannot see it.`',
	'- With the option Personal data of the credential set to Leave out, the outputs give empty names, email addresses and other personal values ([Data protection](data-protection.md)).',
	'- When alfaview refuses a request, the message says what alfaview refused and what to do ([Troubleshooting](troubleshooting.md)). With Continue On Fail, a failed item becomes an item with `error`, and the other items run.',
	'',
];

const TRIGGER_TEXT = [
	'The alfaview Trigger polls alfaview, because alfaview has no webhooks for customers. The field Poll Times, which n8n adds to each trigger, sets when the trigger polls (every minute by default).',
	'',
	'- When you turn on a workflow for the first time, the first poll records each item that exists and emits nothing. So the rooms, links and users that exist do not start the workflow.',
	'- Each later poll emits the items that no earlier poll saw, one n8n item for each result, the oldest first. The trigger keeps the IDs that it saw in the static data of the workflow.',
	'- A change of the event or of the credential starts again with a first poll. A change of the Company ID of the credential does the same. So does a change of a field that selects the items: Room, Origin Contains, Room or Department, Attendees and Participants. A change of Minimum Minutes to Count as Attended does not.',
	'- Fetch Test Event shows up to 3 sample items, seen or not. A manual run does not read or save the seen IDs, so it does not change what the active workflow emits.',
	'- New Attendance Report emits one report for each room and validity period. New Attendee in Room reads the attendance of the last 24 hours, and it emits a person without a guest link once each day, by the day in UTC.',
	'- A visit of the participant events starts when a person connects. A new connection within 2 minutes and the admission from the waiting room keep the visit. A later visit triggers again.',
	'',
];

/** Returns whether `field` shows when the field `key` has `value`. A field without that rule shows. */
function shows(field: INodeProperties, key: string, value: unknown): boolean {
	const allowed = field.displayOptions?.show?.[key];
	return allowed === undefined || (allowed as unknown[]).includes(value);
}

/** Returns `text` on one line, with a period at its end when it has no end mark. */
function sentence(text: string): string {
	const line = text.replace(/\s+/g, ' ').trim();
	return /[.!?:]$/.test(line) ? line : `${line}.`;
}

/**
 * Returns `text` as Markdown: each HTML link as a Markdown link. Other HTML and the text `]:`
 * stop the script, because the page cannot show them as text.
 */
function markdownText(text: string, where: string): string {
	const markdown = text.replace(
		HTML_LINK,
		(_match, url: string, label: string) => `[${label}](${url})`,
	);
	if (OTHER_HTML.test(markdown) || markdown.includes(']:')) {
		throw new TypeError(`${where}: the text holds HTML or "]:" that the page cannot show.`);
	}
	return markdown;
}

/** Returns a text for a table cell, with each `|` escaped. */
function cell(text: string): string {
	return text.replace(/\|/g, '\\|');
}

/** Returns `names` joined with commas, and `conjunction` before the last one. */
function nameList(names: string[], conjunction: 'and' | 'or'): string {
	if (names.length <= 1) return names.join('');
	return `${names.slice(0, -1).join(', ')} ${conjunction} ${names[names.length - 1]}`;
}

/** Returns the options of a field of the type `options` or `multiOptions`. */
function choices(field: INodeProperties): INodePropertyOptions[] {
	return (field.options ?? []) as INodePropertyOptions[];
}

/** Returns `value` of `field` as the form shows it: the name of an option, or a literal. */
function valueText(field: INodeProperties, value: unknown, where: string): string {
	if (value === '' || (Array.isArray(value) && value.length === 0)) return 'empty';
	if (field.type === 'options') {
		const option = choices(field).find((choice) => choice.value === value);
		if (option === undefined) {
			throw new TypeError(`${where}: no option has the value ${String(value)}.`);
		}
		return option.name;
	}
	if (field.type === 'resourceLocator') {
		const locator = value as { value?: unknown };
		if (locator.value === '') return 'empty';
		throw new TypeError(`${where}: a locator with a default value.`);
	}
	if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
		return `\`${String(value)}\``;
	}
	throw new TypeError(`${where}: the value ${JSON.stringify(value)} is not known.`);
}

/** Returns the type of `field` in words, with its options or its range. */
function typeText(field: INodeProperties, where: string): string {
	const loaded = field.typeOptions?.loadOptionsMethod !== undefined;
	switch (field.type) {
		case 'string':
			return 'text';
		case 'boolean':
			return 'boolean';
		case 'number': {
			const low = field.typeOptions?.minValue;
			const high = field.typeOptions?.maxValue;
			if (low !== undefined && high !== undefined) return `number, ${low} to ${high}`;
			if (low !== undefined) return `number, at least ${low}`;
			if (high !== undefined) return `number, at most ${high}`;
			return 'number';
		}
		case 'options':
			return loaded
				? 'list from alfaview'
				: nameList(
						choices(field).map((choice) => choice.name),
						'or',
					);
		case 'multiOptions':
			return loaded
				? 'one or more of a list from alfaview'
				: `one or more of ${nameList(
						choices(field).map((choice) => choice.name),
						'or',
					)}`;
		case 'resourceLocator':
			return nameList(
				(field.modes ?? []).map((mode) => mode.displayName),
				'or',
			);
		default:
			throw new TypeError(`${where}: the type ${field.type} is not known.`);
	}
}

/** Stops the script for a key of `field` that the page does not read. */
function checkKeys(field: INodeProperties, where: string): void {
	for (const key of Object.keys(field)) {
		if (!FIELD_KEYS.has(key)) throw new TypeError(`${where}: the key ${key} is not known.`);
	}
	for (const key of Object.keys(field.typeOptions ?? {})) {
		if (!TYPE_OPTION_KEYS.has(key)) {
			throw new TypeError(`${where}: typeOptions.${key} is not known.`);
		}
	}
	for (const key of Object.keys(field.displayOptions ?? {})) {
		if (key !== 'show') throw new TypeError(`${where}: displayOptions.${key} is not known.`);
	}
}

/**
 * Returns the condition of `field` besides its resource, operation and event, such as "Shown
 * when Return All is `false`.", or `undefined`. `siblings` are the fields of the same operation
 * or event.
 */
function conditionText(
	field: INodeProperties,
	siblings: INodeProperties[],
	where: string,
): string | undefined {
	const parts = Object.entries(field.displayOptions?.show ?? {})
		.filter(([key]) => !SELECTORS.includes(key))
		.map(([key, values]) => {
			const other = siblings.find((sibling) => sibling.name === key);
			if (other === undefined) throw new TypeError(`${where}: the condition names ${key}.`);
			const texts = (values ?? []).map((value) => valueText(other, value, `${where}: ${key}`));
			return `${other.displayName} is ${nameList(texts, 'or')}`;
		});
	return parts.length === 0 ? undefined : `Shown when ${nameList(parts, 'and')}.`;
}

/**
 * Splits the description of a date and time field into the text of the field and the place of the
 * Time Zone field that reads it, `null` for the time zone of the workflow. Returns `undefined` for
 * a description without the shared text of a date and time field.
 */
function dateTimeParts(description: string): { own: string; zoneField: string | null } | undefined {
	if (description.endsWith(WORKFLOW_DATE_TIME)) {
		return { own: description.slice(0, -WORKFLOW_DATE_TIME.length).trim(), zoneField: null };
	}
	if (!description.endsWith(ZONE_DATE_TIME_END)) return undefined;
	const rest = description.slice(0, -ZONE_DATE_TIME_END.length);
	const start = rest.lastIndexOf(ZONE_DATE_TIME_START);
	if (start === -1) return undefined;
	return {
		own: rest.slice(0, start).trim(),
		zoneField: rest.slice(start + ZONE_DATE_TIME_START.length),
	};
}

/** Returns the row of `field`, with `prefix` before its name. */
function fieldRow(
	field: INodeProperties,
	prefix: string,
	siblings: INodeProperties[],
	where: string,
): FieldRow {
	const dateTime =
		field.type === 'string' && field.description !== undefined
			? dateTimeParts(field.description)
			: undefined;
	const texts = [dateTime === undefined ? field.description : dateTime.own, field.hint]
		.filter((text): text is string => text !== undefined && text !== '')
		.map((text) => sentence(markdownText(text, where)));
	const condition = conditionText(field, siblings, where);
	if (condition !== undefined) texts.push(condition);
	return {
		name: `${prefix}${field.displayName}`,
		type: dateTime === undefined ? typeText(field, where) : 'date and time',
		required: field.required === true,
		default: valueText(field, field.default, where),
		description: texts.join(' '),
		...(dateTime === undefined ? {} : { zoneField: dateTime.zoneField }),
	};
}

/**
 * Stops the script when a date and time field of `rows` is not read as the section Fields says:
 * in the Time Zone field of its operation, or in the time zone of the workflow when the operation
 * has no Time Zone field. Returns whether the operation has a Time Zone field.
 */
function checkTimeZones(rows: FieldRow[], where: string): boolean {
	const zoneRows = rows.filter((row) => TIME_ZONE_ROW.test(row.name)).map((row) => row.name);
	for (const row of rows) {
		if (row.zoneField === undefined) continue;
		const known = row.zoneField === null ? zoneRows.length === 0 : zoneRows.includes(row.zoneField);
		if (!known) {
			throw new TypeError(
				`${where} > ${row.name}: the field reads the time zone of ${row.zoneField ?? 'the workflow'}, but the Time Zone fields of the operation are ${JSON.stringify(zoneRows)}.`,
			);
		}
	}
	return zoneRows.length > 0;
}

/**
 * Returns the rows of `fields`: one row for each field, and for a collection one row for each of
 * its options, as "Additional Fields > Time Zone". A notice and a hidden field have no row: the
 * user fills neither of them, and the section shows the text of each notice.
 */
function fieldRows(fields: INodeProperties[], where: string): FieldRow[] {
	const rows: FieldRow[] = [];
	for (const field of fields) {
		const at = `${where} > ${field.displayName}`;
		checkKeys(field, at);
		if (field.type === 'notice' || field.type === 'hidden') continue;
		if (field.type !== 'collection') {
			rows.push(fieldRow(field, '', fields, at));
			continue;
		}
		const options = (field.options ?? []) as INodeProperties[];
		for (const option of options) {
			const optionAt = `${at} > ${option.displayName}`;
			checkKeys(option, optionAt);
			if (option.type === 'collection' || option.type === 'notice') {
				throw new TypeError(`${optionAt}: the type ${option.type} in a collection is not known.`);
			}
			rows.push(fieldRow(option, `${field.displayName} > `, options, optionAt));
		}
	}
	return rows;
}

/**
 * Returns the lines of the section of an operation or an event: its heading, its description, the
 * text of each notice and the table of its fields. `timeZone` tells whether it has a Time Zone
 * field. `where` names the section in an error.
 */
function section(
	heading: string,
	where: string,
	description: string,
	fields: INodeProperties[],
	noun: 'operation' | 'event',
): { lines: string[]; timeZone: boolean } {
	const lines = [`### ${heading}`, '', sentence(markdownText(description, where)), ''];
	for (const notice of fields.filter((field) => field.type === 'notice')) {
		lines.push(sentence(markdownText(notice.displayName, where)), '');
	}
	const rows = fieldRows(fields, where);
	const timeZone = checkTimeZones(rows, where);
	if (rows.length === 0) {
		lines.push(`This ${noun} has no fields.`, '');
		return { lines, timeZone };
	}
	lines.push(
		'| Field | Type | Required | Default | Description |',
		'| --- | --- | --- | --- | --- |',
		...rows.map(
			(row) =>
				`| ${cell(row.name)} | ${cell(row.type)} | ${row.required ? 'yes' : 'no'} | ${cell(row.default)} | ${cell(row.description)} |`,
		),
		'',
	);
	return { lines, timeZone };
}

/** Returns the options of the selector field `name` of `properties`. */
function selectorOptions(properties: INodeProperties[], name: string): INodePropertyOptions[] {
	const selector = properties.find((property) => property.name === name);
	if (selector === undefined) throw new TypeError(`The node has no field ${name}.`);
	return choices(selector);
}

/** Returns the fields of `properties` that show for each of `rules`, without the selectors. */
function fieldsFor(
	properties: INodeProperties[],
	rules: Record<string, unknown>,
): INodeProperties[] {
	return properties.filter(
		(property) =>
			!SELECTORS.includes(property.name) &&
			Object.entries(rules).every(([key, value]) => shows(property, key, value)),
	);
}

/** Returns the text of docs/operations.md. */
export function operationsDoc(): string {
	const nodeProperties = new Alfaview().description.properties;
	const triggerProperties = new AlfaviewTrigger().description.properties;

	const resourceLines: string[] = [];
	const zoneOperations: string[] = [];
	let operationCount = 0;
	const resources = selectorOptions(nodeProperties, 'resource');
	for (const resource of resources) {
		const operationFields = nodeProperties.filter(
			(property) => property.name === 'operation' && shows(property, 'resource', resource.value),
		);
		if (operationFields.length !== 1) {
			throw new TypeError(`${resource.name}: the resource needs one Operation field.`);
		}
		resourceLines.push(`## ${resource.name}`, '');
		for (const operation of choices(operationFields[0])) {
			operationCount += 1;
			const fields = fieldsFor(nodeProperties, {
				resource: resource.value,
				operation: operation.value,
			});
			const where = `${resource.name} > ${operation.name}`;
			const { lines, timeZone } = section(
				operation.name,
				where,
				operation.description ?? '',
				fields,
				'operation',
			);
			resourceLines.push(...lines);
			if (timeZone) zoneOperations.push(where);
		}
	}

	const events = selectorOptions(triggerProperties, 'event');
	const eventLines: string[] = ['## Trigger events', '', ...TRIGGER_TEXT];
	for (const event of events) {
		const fields = fieldsFor(triggerProperties, { event: event.value });
		const { lines } = section(event.name, event.name, event.description ?? '', fields, 'event');
		eventLines.push(...lines);
	}

	const lines = [
		'# Operations and trigger events',
		'',
		'This page lists each operation of the alfaview node and each event of the alfaview Trigger, with their fields. This page is generated from the node descriptions, so its names and help texts are the ones that n8n shows in the nodes.',
		'',
		`The alfaview node has ${operationCount} operations on ${resources.length} resources. The alfaview Trigger has ${events.length} events.`,
		'',
		...fieldsText(zoneOperations),
		...OUTPUTS_TEXT,
		...resourceLines,
		...eventLines,
	];
	return `${lines.join('\n').trimEnd()}\n`;
}
