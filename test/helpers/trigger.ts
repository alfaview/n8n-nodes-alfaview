// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Runs the trigger as n8n does: poll() of the node class in a poll context, with the static data
// root that n8n keeps for the workflow.
import type { IDataObject, IObservableObject } from 'n8n-workflow';
import { AlfaviewTrigger } from '../../nodes/AlfaviewTrigger/AlfaviewTrigger.node';
import {
	pollContext,
	TRIGGER_NODE_NAME,
	type PollContext,
	type PollContextOptions,
} from './context';

/** Runs one poll in `ctx` and returns the json of each item, or `null` for no items. */
export async function poll(ctx: PollContext): Promise<IDataObject[] | null> {
	const result = await new AlfaviewTrigger().poll.call(ctx);
	return result === null ? null : result[0].map((item) => item.json);
}

/** Runs one poll in a new context with `options`. */
export function runPoll(options: PollContextOptions): Promise<IDataObject[] | null> {
	return poll(pollContext(options));
}

/** Returns the IDs of the items of a poll, or `null` when it returned nothing. */
export function idsOf(items: IDataObject[] | null): unknown[] | null {
	return items === null ? null : items.map((item) => item.id);
}

/** Returns the static data of the trigger node in `root`, as the node stores it. */
export function storedData(root: IObservableObject): IDataObject | undefined {
	return root[`node:${TRIGGER_NODE_NAME}`] as IDataObject | undefined;
}

/** Returns the seen IDs and their expiry in the static data of the trigger node in `root`. */
export function storedSeen(root: IObservableObject): Record<string, number | null> | undefined {
	return storedData(root)?.seen as Record<string, number | null> | undefined;
}
