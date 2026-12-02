// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { PASSCODE_HELP } from '../../nodes/Alfaview/domain/passcode';

describe('PASSCODE_HELP', () => {
	it('warns that the passcode is a credential and may not reach guests with a personal guest link', () => {
		expect(PASSCODE_HELP).toBe(
			'The passcode is a credential: it appears in the execution data of every run. Use it only in nodes that send it to the people who need it. When the room requires a passcode, everyone who joins must enter it, also guests with a personal guest link. Such guests can join only if a node sends them the passcode: the emails from Guest Link > Create may not contain it.',
		);
	});
});
