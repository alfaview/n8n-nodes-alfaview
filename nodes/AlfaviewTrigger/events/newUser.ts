// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New User: every user of the company. Users have no creation time, so there is no time
// window, and a seen user ID is kept without expiry: a bounded list would trigger for old users
// after a pause or after a short empty answer of alfaview.
import type { IPollFunctions } from 'n8n-workflow';
import { byUserId, listUsers, mapUser, type ApiUser } from '../../Alfaview/domain/users';
import { SAMPLE_ITEM_COUNT } from '../../Alfaview/shared/polling';
import { notice, type EventPoll, type TriggerEvent } from './triggerEvent';

function start(ctx: IPollFunctions): EventPoll<ApiUser> {
	return {
		keyParameters: [],
		async sample() {
			return (await listUsers(ctx)).map(mapUser).sort(byUserId).slice(0, SAMPLE_ITEM_COUNT);
		},
		async candidates() {
			return (await listUsers(ctx)).map((user) => ({
				id: user.id,
				expiresAt: null,
				time: null,
				data: user,
			}));
		},
		async outputs(fresh) {
			return fresh.map((candidate) => ({ id: candidate.id, json: mapUser(candidate.data) }));
		},
	};
}

export const newUser: TriggerEvent = {
	shape: 'user',
	fields: [
		notice(
			'newUserNotice',
			'A user triggers this once alfaview lists them. An invited user can take a few minutes to appear.',
		),
	],
	start,
};
