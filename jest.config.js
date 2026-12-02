// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

module.exports = {
	testEnvironment: 'node',
	roots: ['<rootDir>/test'],
	// test/helpers/ holds no tests. Without this entry, Jest's default pattern takes spec.ts for a
	// test file.
	testPathIgnorePatterns: ['/node_modules/', '/test/helpers/'],
	transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.test.json' }] },
	testTimeout: 10000,
	collectCoverageFrom: [
		'<rootDir>/credentials/**/*.ts',
		'<rootDir>/nodes/**/*.ts',
		'!<rootDir>/nodes/Alfaview/shared/**',
	],
	coverageThreshold: { global: { statements: 95, branches: 90, functions: 95, lines: 99 } },
};
