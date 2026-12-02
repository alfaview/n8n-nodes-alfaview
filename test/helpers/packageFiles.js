// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The file access of the tests of docs/operations.md and README.md. The n8n lint refuses `fs` and
// `process` in each TypeScript file, also in a test, so this helper is plain JavaScript.
const fs = require('node:fs');
const path = require('node:path');

const PACKAGE_ROOT = path.join(__dirname, '..', '..');

/** Returns the text of `file`, a path from the root of the package, with LF line endings. */
function readPackageFile(file) {
	return fs.readFileSync(path.join(PACKAGE_ROOT, file), 'utf8').replace(/\r\n/g, '\n');
}

/** Writes `text` to `file`, a path from the root of the package, and makes its folder. */
function writePackageFile(file, text) {
	const target = path.join(PACKAGE_ROOT, file);
	fs.mkdirSync(path.dirname(target), { recursive: true });
	fs.writeFileSync(target, text);
}

/** Returns whether this run writes docs/operations.md: `npm run docs:operations` sets the variable. */
function writesOperationsDoc() {
	return process.env.WRITE_OPERATIONS_DOC === '1';
}

module.exports = { readPackageFile, writePackageFile, writesOperationsDoc };
