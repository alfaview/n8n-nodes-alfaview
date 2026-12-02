// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The section Operations of README.md lists the resources of the alfaview node by hand, in groups.
// This test fails when a resource of the node is missing there, or when the list names a resource
// that the node does not have.
import type { INodePropertyOptions } from 'n8n-workflow';
import { resourceProperty } from '../nodes/Alfaview/resources';
import { readPackageFile } from './helpers/packageFiles';

/** Returns the part of `text` from the line `heading` to the next heading of level 1 or 2. */
function sectionOf(text: string, heading: string): string {
	const start = text.indexOf(`\n${heading}\n`);
	if (start === -1) throw new Error(`README.md has no heading ${heading}`);
	const rest = text.slice(start + heading.length + 2);
	const next = rest.search(/^#{1,2} /m);
	return next === -1 ? rest : rest.slice(0, next);
}

/** Returns the names of the first list of `section`, whose items read `- <group>: A, B and C.` */
function listedNames(section: string): string[] {
	const list = section.split('\n\n').find((block) => block.startsWith('- ')) ?? '';
	return list
		.split(/^- /m)
		.slice(1)
		.flatMap((item) =>
			item
				.replace(/\s+/g, ' ')
				.trim()
				.replace(/^[^:]+: /, '')
				.replace(/\.$/, '')
				.split(/, | and /),
		);
}

describe('README.md, section Operations', () => {
	it('lists each resource of the node once', () => {
		const section = sectionOf(readPackageFile('README.md'), '## Operations');
		const resources = ((resourceProperty.options ?? []) as INodePropertyOptions[]).map(
			(option) => option.name,
		);
		expect(listedNames(section).sort()).toEqual(resources.sort());
	});
});
