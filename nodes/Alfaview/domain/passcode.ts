// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// A passcode is a credential. Only Passcode > Get and Passcode > Regenerate output it, because
// every output lands in the execution data of each run.
export { mapPasscode, passcodePath } from '../shared/passcode';
export type { ApiPasscode, PasscodeOutput } from '../shared/passcode';

/** The notice of both passcode operations. */
export const PASSCODE_HELP =
	'The passcode is a credential: it appears in the execution data of every run. Use it only in nodes that send it to the people who need it. When the room requires a passcode, everyone who joins must enter it, also guests with a personal guest link. Such guests can join only if a node sends them the passcode: the emails from Guest Link > Create may not contain it.';
