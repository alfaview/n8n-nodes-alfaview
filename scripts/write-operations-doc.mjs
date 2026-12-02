// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Writes docs/operations.md from the node descriptions: `npm run docs:operations`. It runs the
// test of the page with WRITE_OPERATIONS_DOC=1, so that the test writes the page and then checks
// it, with the jest of the package on each operating system.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const testFile = fileURLToPath(new URL('../test/operationsDoc.test.ts', import.meta.url));

const result = spawnSync(
	process.execPath,
	[require.resolve('jest/bin/jest'), '--runTestsByPath', testFile],
	{
		cwd: packageRoot,
		env: { ...process.env, WRITE_OPERATIONS_DOC: '1' },
		stdio: 'inherit',
	},
);
if (result.error !== undefined) throw result.error;
process.exitCode = result.status ?? 1;
