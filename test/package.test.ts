// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The npm package: what a publish from .github/workflows/publish.yml and the verification of n8n
// community nodes need from package.json.
import packageJson from '../package.json';

describe('package.json', () => {
	it('publishes the scoped package with public access, without which npm makes no provenance', () => {
		expect(packageJson.name.startsWith('@')).toBe(true);
		expect(packageJson.publishConfig).toEqual({ access: 'public' });
	});

	it('has no runtime dependencies, and n8n-workflow as its only peer', () => {
		expect('dependencies' in packageJson).toBe(false);
		expect(packageJson.peerDependencies).toEqual({ 'n8n-workflow': '*' });
	});
});
