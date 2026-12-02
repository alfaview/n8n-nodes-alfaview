// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New Guest Link: the guest links of the room or of the company that match the origin
// filter and were created in the last 7 days. A poll reads the names of rooms and permission
// groups only for the links that it emits.
import type { IPollFunctions } from 'n8n-workflow';
import {
	guestLinkOutputs,
	guestLinksHint,
	guestLinksPath,
	originMatches,
	type ApiGuestLink,
} from '../../Alfaview/domain/guestLinks';
import { newestItems, SAMPLE_ITEM_COUNT } from '../../Alfaview/shared/polling';
import { normalizeTimestamp, platformTimeZone } from '../../Alfaview/shared/time';
import { readString } from '../../Alfaview/values/inputs';
import {
	createdItemCandidates,
	keyText,
	optionalRoomField,
	originContainsField,
	readLinkList,
	readRoomParameter,
	type CreatedItem,
	type EventPoll,
	type TriggerEvent,
} from './triggerEvent';

function start(ctx: IPollFunctions): EventPoll<ApiGuestLink> {
	const roomId = readString(readRoomParameter(ctx), 'Room');
	const originContains = readString(ctx.getNodeParameter('originContains', ''), 'Origin Contains');
	const timeZone = platformTimeZone(ctx.getTimezone());

	const listCreatedLinks = async (): Promise<CreatedItem<ApiGuestLink>[]> =>
		(
			await readLinkList<ApiGuestLink>(ctx, {
				path: guestLinksPath(roomId),
				roomId,
				hint: guestLinksHint(roomId),
			})
		)
			.filter((link) => originMatches(link.origin, originContains))
			.map((link) => ({ id: link.id, createdAt: normalizeTimestamp(link.createdAt), data: link }));

	return {
		keyParameters: [keyText(roomId), keyText(originContains)],
		async sample(_now, lookups) {
			const newest = newestItems(await listCreatedLinks(), SAMPLE_ITEM_COUNT);
			return guestLinkOutputs(
				ctx,
				lookups,
				newest.map((item) => item.data),
				timeZone,
			);
		},
		async candidates(now) {
			return createdItemCandidates(await listCreatedLinks(), now);
		},
		async outputs(fresh, _now, lookups) {
			const outputs = await guestLinkOutputs(
				ctx,
				lookups,
				fresh.map((candidate) => candidate.data),
				timeZone,
			);
			return outputs.map((json) => ({ id: json.id, json }));
		},
	};
}

export const newGuestLink: TriggerEvent = {
	shape: 'guestLink',
	fields: [
		optionalRoomField(),
		originContainsField(
			'Only guest links whose origin contains this text, for example Booking bridge. Case does not matter.',
		),
	],
	start,
};
