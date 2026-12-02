// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The event New Group Link: the group links of the room or of the company that match the origin
// filter and were created in the last 7 days. A poll reads the names of rooms and permission
// groups only for the links that it emits.
import type { IPollFunctions } from 'n8n-workflow';
import {
	groupLinkOutputs,
	groupLinksHint,
	groupLinksPath,
	type ApiGroupLink,
} from '../../Alfaview/domain/groupLinks';
import { originMatches } from '../../Alfaview/domain/guestLinks';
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

function start(ctx: IPollFunctions): EventPoll<ApiGroupLink> {
	const roomId = readString(readRoomParameter(ctx), 'Room');
	const originContains = readString(ctx.getNodeParameter('originContains', ''), 'Origin Contains');
	const timeZone = platformTimeZone(ctx.getTimezone());

	const listCreatedLinks = async (): Promise<CreatedItem<ApiGroupLink>[]> =>
		(
			await readLinkList<ApiGroupLink>(ctx, {
				path: groupLinksPath(roomId),
				roomId,
				hint: groupLinksHint(roomId),
			})
		)
			.filter((link) => originMatches(link.origin, originContains))
			.map((link) => ({ id: link.id, createdAt: normalizeTimestamp(link.createdAt), data: link }));

	return {
		keyParameters: [keyText(roomId), keyText(originContains)],
		async sample(_now, lookups) {
			const newest = newestItems(await listCreatedLinks(), SAMPLE_ITEM_COUNT);
			return groupLinkOutputs(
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
			const outputs = await groupLinkOutputs(
				ctx,
				lookups,
				fresh.map((candidate) => candidate.data),
				timeZone,
			);
			return outputs.map((json) => ({ id: json.id, json }));
		},
	};
}

export const newGroupLink: TriggerEvent = {
	shape: 'groupLink',
	fields: [
		optionalRoomField(),
		originContainsField(
			'Only group links whose origin contains this text, for example n8n. Case does not matter.',
		),
	],
	start,
};
