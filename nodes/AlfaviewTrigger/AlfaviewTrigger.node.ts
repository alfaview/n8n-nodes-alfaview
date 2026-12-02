// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import {
	NodeConnectionTypes,
	type IDataObject,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type IPollFunctions,
} from 'n8n-workflow';
import { pollError } from '../Alfaview/items';
import { createLookups } from '../Alfaview/lookups';
import { listSearch } from '../Alfaview/methods/listSearch';
import { personalDataMode } from '../Alfaview/personalData';
import { leaveOutPersonalData } from '../Alfaview/shared/personalData';
import { CREDENTIAL_NAME } from '../Alfaview/transport/config';
import { EVENT_PROPERTIES, findEvent } from './events';
import type { Candidate, EventOutput } from './events/triggerEvent';
import {
	buildConfigKey,
	claimPoll,
	markSeen,
	prune,
	readStore,
	releasePoll,
	unseen,
	writeStore,
} from './seenStore';

/** Returns the configuration key of this poll: event, credential, company and key parameters. */
async function configurationKey(
	ctx: IPollFunctions,
	event: string,
	keyParameters: string[],
): Promise<string> {
	const credentials = await ctx.getCredentials(CREDENTIAL_NAME);
	return buildConfigKey({
		event,
		credentialId: ctx.getNode().credentials?.[CREDENTIAL_NAME]?.id ?? '',
		companyId: typeof credentials.companyId === 'string' ? credentials.companyId : '',
		keyParameters,
	});
}

/**
 * Returns the outputs in the order of their candidates: oldest time first, then by ID. An event
 * gives every candidate a time, or none (New User): then the ID alone orders. A candidate that
 * the event left out has no output.
 */
function inTimeOrder(outputs: EventOutput[], fresh: Candidate<unknown>[]): IDataObject[] {
	const outputsById = new Map(outputs.map((output) => [output.id, output.json]));
	return [...fresh]
		.sort((left, right) => {
			const byTime = (left.time ?? 0) - (right.time ?? 0);
			if (byTime !== 0) return byTime;
			return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
		})
		.flatMap((candidate) => {
			const json = outputsById.get(candidate.id);
			return json === undefined ? [] : [json];
		});
}

/**
 * Runs one poll. A manual run returns the sample and leaves the static data alone. Otherwise the
 * first poll of a configuration records every candidate as seen and returns nothing. Later polls
 * return the candidates that no poll has seen, oldest first. The mode of Personal data is read
 * before any request. With Leave out, the items reach n8n without the personal values of the
 * event's shape.
 */
async function pollEvent(ctx: IPollFunctions): Promise<INodeExecutionData[][] | null> {
	const eventName = ctx.getNodeParameter('event') as string;
	const event = findEvent(ctx.getNode(), eventName);
	const eventPoll = event.start(ctx);
	const now = Date.now();
	const lookups = createLookups();

	if (ctx.getMode() === 'manual') {
		const mode = await personalDataMode(ctx);
		const items = leaveOutPersonalData(event.shape, await eventPoll.sample(now, lookups), mode);
		return items.length === 0 ? null : [ctx.helpers.returnJsonArray(items)];
	}

	// Everything up to the claim runs in the tick in which n8n starts the poll: no await before it.
	const staticData = ctx.getWorkflowStaticData('node');
	if (!claimPoll(staticData)) return null;
	try {
		const mode = await personalDataMode(ctx);
		const configKey = await configurationKey(ctx, eventName, eventPoll.keyParameters);
		const store = readStore(staticData, configKey);
		const candidates = await eventPoll.candidates(now);

		if (store === null) {
			const baseline = { configKey, seen: {} };
			markSeen(baseline, candidates);
			writeStore(staticData, baseline);
			return null;
		}

		const fresh = unseen(store, candidates);
		const outputs = fresh.length === 0 ? [] : await eventPoll.outputs(fresh, now, lookups);
		const freshIds = new Set(fresh.map((candidate) => candidate.id));
		const emittedIds = new Set(outputs.map((output) => output.id));
		markSeen(
			store,
			candidates.filter((candidate) => !freshIds.has(candidate.id) || emittedIds.has(candidate.id)),
		);
		prune(store, now);
		writeStore(staticData, store);

		if (outputs.length === 0) return null;
		const items = leaveOutPersonalData(event.shape, inTimeOrder(outputs, fresh), mode);
		return [ctx.helpers.returnJsonArray(items)];
	} finally {
		releasePoll(staticData);
	}
}

export class AlfaviewTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'alfaview Trigger',
		name: 'alfaviewTrigger',
		icon: { light: 'file:../Alfaview/alfaview.svg', dark: 'file:../Alfaview/alfaview.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Starts the workflow when something happens in alfaview',
		defaults: { name: 'alfaview Trigger' },
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'alfaviewApi', required: true }],
		// n8n adds its Poll Times field to this list each time it loads the node, so every trigger
		// gets its own list.
		properties: [...EVENT_PROPERTIES],
	};

	methods = { listSearch: { searchRooms: listSearch.searchRooms } };

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		try {
			return await pollEvent(this);
		} catch (error) {
			throw pollError(this.getNode(), error);
		}
	}
}
