// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The memory of the trigger in the node's static data: the dedupe IDs that earlier polls have
// seen, the configuration they belong to, and a guard against two polls of one store at once.
//
// Write-back rule: nothing writes into the stored `seen` object in place. n8n saves static data
// only when its proxies see an assignment to a key of an observed object. A `seen` object that
// the node assigned itself is a plain object, so a write into it would never be saved. The
// functions below change a working copy, and `writeStore` assigns fresh top-level values.
import type { IDataObject } from 'n8n-workflow';

/** A dedupe ID and the time (ms) after which it may be forgotten, or `null` for never. */
export type SeenEntry = { id: string; expiresAt: number | null };

/** The working copy of the static data of one poll. */
export type SeenStore = {
	/** JSON text of the configuration: event, credential, company, parameters. */
	configKey: string;
	/** Seen dedupe IDs and the time (ms) after which each may be forgotten, or `null` for never. */
	seen: Record<string, number | null>;
};

function isSeenMap(value: unknown): value is Record<string, number | null> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	return Object.values(value).every(
		(expiresAt) =>
			expiresAt === null || (typeof expiresAt === 'number' && Number.isFinite(expiresAt)),
	);
}

function has(seen: Record<string, number | null>, id: string): boolean {
	return Object.prototype.hasOwnProperty.call(seen, id);
}

/**
 * Returns the configuration key. Another event, credential, company or key parameter gives
 * another key, and a poll with another key records a new baseline. The Company ID is compared
 * trimmed and in any case.
 */
export function buildConfigKey(configuration: {
	event: string;
	credentialId: string;
	companyId: string;
	keyParameters: readonly string[];
}): string {
	return JSON.stringify([
		configuration.event,
		configuration.credentialId,
		configuration.companyId.trim().toLowerCase(),
		...configuration.keyParameters,
	]);
}

/**
 * Returns a working copy of the store in `staticData` that shares no object with it, or `null`
 * for a missing store, a store of another configuration or a malformed one. The poll then records
 * a baseline.
 */
export function readStore(staticData: IDataObject, configKey: string): SeenStore | null {
	if (staticData.configKey !== configKey || !isSeenMap(staticData.seen)) return null;
	return { configKey, seen: { ...staticData.seen } };
}

/** Returns the candidates whose ID the store has not seen, each ID once, in their order. */
export function unseen<T extends SeenEntry>(store: SeenStore, candidates: readonly T[]): T[] {
	const taken = new Set<string>();
	return candidates.filter((candidate) => {
		if (has(store.seen, candidate.id) || taken.has(candidate.id)) return false;
		taken.add(candidate.id);
		return true;
	});
}

/** Records the entries as seen. A known expiry is extended, never shortened, and `null` wins. */
export function markSeen(store: SeenStore, entries: readonly SeenEntry[]): void {
	for (const { id, expiresAt } of entries) {
		const known = has(store.seen, id) ? store.seen[id] : undefined;
		if (known === null || expiresAt === null) {
			store.seen[id] = null;
		} else {
			store.seen[id] = known === undefined ? expiresAt : Math.max(known, expiresAt);
		}
	}
}

/** Forgets the IDs whose expiry is before `now`. */
export function prune(store: SeenStore, now: number): void {
	for (const [id, expiresAt] of Object.entries(store.seen)) {
		if (expiresAt !== null && expiresAt < now) delete store.seen[id];
	}
}

/** Writes the store into `staticData` with fresh top-level values, so that n8n sees it. */
export function writeStore(staticData: IDataObject, store: SeenStore): void {
	staticData.configKey = store.configKey;
	staticData.seen = { ...store.seen };
}

/**
 * The static data objects that have a poll in flight. n8n starts a poll at each tick of each Poll
 * Times entry and does not wait for a poll that still runs, so two polls could read the same
 * store and emit the same items. The key is the static data object: a reactivation loads a new
 * one, so an old poll does not block the new activation.
 */
const pollsInFlight = new WeakSet<object>();

/** Claims `staticData` for one poll. Returns `false` when another poll of it is in flight. */
export function claimPoll(staticData: object): boolean {
	if (pollsInFlight.has(staticData)) return false;
	pollsInFlight.add(staticData);
	return true;
}

/** Ends the claim of `claimPoll`. */
export function releasePoll(staticData: object): void {
	pollsInFlight.delete(staticData);
}
