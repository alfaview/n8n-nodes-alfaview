// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// docs/operations.md is the reference of the operations and the trigger events that
// scripts/operations-doc.ts writes from the node descriptions. A change of an operation, a field
// or an event fails here until `npm run docs:operations` writes the page again: that script runs
// this file with WRITE_OPERATIONS_DOC=1, and the test then writes the page before it reads it.
import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';
import { RESOURCES, resourceProperty } from '../nodes/Alfaview/resources';
import { EVENTS, eventProperty } from '../nodes/AlfaviewTrigger/events';
import { OPERATIONS_DOC_PATH, operationsDoc } from '../scripts/operations-doc';
import { readPackageFile, writePackageFile, writesOperationsDoc } from './helpers/packageFiles';

/** Returns the options of a selector field: Resource, Operation or Event. */
function optionsOf(field: INodeProperties): INodePropertyOptions[] {
	return (field.options ?? []) as INodePropertyOptions[];
}

/**
 * Returns the part of `text` from the line `heading` to the next heading of the same level or a
 * higher one.
 */
function sectionOf(text: string, heading: string): string {
	const start = text.indexOf(`\n${heading}\n`);
	if (start === -1) throw new Error(`docs/operations.md has no heading ${heading}`);
	const level = heading.indexOf(' ');
	const rest = text.slice(start + heading.length + 2);
	const next = rest.search(new RegExp(`^#{2,${level}} `, 'm'));
	return next === -1 ? rest : rest.slice(0, next);
}

/**
 * Returns the names of the rows that `fields` need: one for each field, and for a collection one
 * for each of its options. A notice has no row.
 */
function rowNames(fields: INodeProperties[]): string[] {
	return fields.flatMap((field) => {
		if (field.type === 'notice') return [];
		if (field.type !== 'collection') return [field.displayName];
		return ((field.options ?? []) as INodeProperties[]).map(
			(option) => `${field.displayName} > ${option.displayName}`,
		);
	});
}

describe('docs/operations.md', () => {
	const expected = operationsDoc();
	if (writesOperationsDoc()) writePackageFile(OPERATIONS_DOC_PATH, expected);
	const page = readPackageFile(OPERATIONS_DOC_PATH);

	const resources = optionsOf(resourceProperty).map((option) => {
		const resource = RESOURCES[String(option.value)];
		return { name: option.name, resource, operations: optionsOf(resource.operationProperty) };
	});

	it('is the text of operationsDoc(): run npm run docs:operations after a change of a node', () => {
		expect(page).toBe(expected);
	});

	it('has the heading of each resource, operation and event, in the order of the nodes', () => {
		const headings = [...page.matchAll(/^(##|###) (.+)$/gm)].map(([line]) => line);
		expect(headings).toEqual([
			'## Fields',
			'## Outputs and errors',
			...resources.flatMap(({ name, operations }) => [
				`## ${name}`,
				...operations.map((operation) => `### ${operation.name}`),
			]),
			'## Trigger events',
			...optionsOf(eventProperty).map((event) => `### ${event.name}`),
		]);
	});

	it('gives each field of an operation its row', () => {
		const missing: string[] = [];
		for (const { name, resource, operations } of resources) {
			const resourceSection = sectionOf(page, `## ${name}`);
			for (const operation of operations) {
				const operationSection = sectionOf(resourceSection, `### ${operation.name}`);
				const fields = resource.fields.filter((field) =>
					(field.displayOptions?.show?.operation ?? []).includes(operation.value),
				);
				for (const row of rowNames(fields)) {
					if (!operationSection.includes(`\n| ${row} |`)) {
						missing.push(`${name} > ${operation.name}: ${row}`);
					}
				}
			}
		}
		expect(missing).toEqual([]);
	});

	it('gives each field of an event its row', () => {
		const missing: string[] = [];
		const triggerSection = sectionOf(page, '## Trigger events');
		for (const event of optionsOf(eventProperty)) {
			const eventSection = sectionOf(triggerSection, `### ${event.name}`);
			for (const row of rowNames(EVENTS[String(event.value)].fields)) {
				if (!eventSection.includes(`\n| ${row} |`)) missing.push(`${event.name}: ${row}`);
			}
		}
		expect(missing).toEqual([]);
	});
});
