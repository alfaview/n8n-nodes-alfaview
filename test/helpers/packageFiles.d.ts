// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The types of packageFiles.js.

/** Returns the text of `file`, a path from the root of the package, with LF line endings. */
export function readPackageFile(file: string): string;

/** Writes `text` to `file`, a path from the root of the package, and makes its folder. */
export function writePackageFile(file: string, text: string): void;

/** Returns whether this run writes docs/operations.md: `npm run docs:operations` sets the variable. */
export function writesOperationsDoc(): boolean;
