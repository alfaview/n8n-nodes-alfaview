// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The seen store of the trigger: the working copy, the expiry rules, the write-back that n8n can
// see, and the guard against overlapping polls. The static data is n8n's own ObservableObject, so
// these tests see what n8n would save.
import type { IDataObject } from 'n8n-workflow';
import {
	buildConfigKey,
	claimPoll,
	markSeen,
	prune,
	readStore,
	releasePoll,
	unseen,
	writeStore,
	type SeenStore,
} from '../../nodes/AlfaviewTrigger/seenStore';
import { pollContext, reloadStaticData, staticDataRoot } from '../helpers/context';
import { storedData } from '../helpers/trigger';

const KEY = '["newRoom","credential-1","company-1","room"]';

/** Returns the node's static data object as n8n hands it to the node, and the root around it. */
function nodeData(stored?: IDataObject) {
	const root = staticDataRoot(stored);
	const staticData = pollContext({ staticData: root }).getWorkflowStaticData('node');
	return { root, staticData };
}

const store = (seen: Record<string, number | null> = {}): SeenStore => ({ configKey: KEY, seen });

describe('buildConfigKey', () => {
	const base = {
		event: 'newGuestLink',
		credentialId: 'credential-1',
		companyId: 'company-1',
		keyParameters: ['0b7c5d2e-91a4-5f3b-8e27-0f4a6c9d1e22', 'webinar'],
	};

	it('is the JSON text of the event, the credential, the company and the parameters', () => {
		expect(buildConfigKey(base)).toBe(
			'["newGuestLink","credential-1","company-1","0b7c5d2e-91a4-5f3b-8e27-0f4a6c9d1e22","webinar"]',
		);
	});

	it('compares the Company ID trimmed and in any case', () => {
		expect(buildConfigKey({ ...base, companyId: ' COMPANY-1 ' })).toBe(buildConfigKey(base));
	});

	it('changes with each part', () => {
		const keys = [
			base,
			{ ...base, event: 'newGroupLink' },
			{ ...base, credentialId: 'credential-2' },
			{ ...base, companyId: 'company-2' },
			{ ...base, keyParameters: ['0b7c5d2e-91a4-5f3b-8e27-0f4a6c9d1e22', ''] },
			{ ...base, keyParameters: ['', 'webinar'] },
		].map(buildConfigKey);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it('cannot be forged by a parameter that contains a separator', () => {
		expect(buildConfigKey({ ...base, keyParameters: ['a","b'] })).not.toBe(
			buildConfigKey({ ...base, keyParameters: ['a', 'b'] }),
		);
	});
});

describe('readStore', () => {
	it('gives null for a missing store, another configuration and a malformed store', () => {
		expect(readStore({}, KEY)).toBeNull();
		expect(readStore({ configKey: 'other', seen: {} }, KEY)).toBeNull();
		expect(readStore({ configKey: KEY }, KEY)).toBeNull();
		expect(readStore({ configKey: KEY, seen: null }, KEY)).toBeNull();
		expect(readStore({ configKey: KEY, seen: [] }, KEY)).toBeNull();
		expect(readStore({ configKey: KEY, seen: 'a' }, KEY)).toBeNull();
		expect(readStore({ configKey: KEY, seen: { a: '1' } }, KEY)).toBeNull();
		expect(readStore({ configKey: KEY, seen: { a: Number.NaN } }, KEY)).toBeNull();
	});

	it('returns a working copy that shares no object with the static data', () => {
		const { staticData } = nodeData({
			'node:alfaview Trigger': { configKey: KEY, seen: { a: 5, b: null } },
		});
		const copy = readStore(staticData, KEY) as SeenStore;
		expect(copy).toEqual({ configKey: KEY, seen: { a: 5, b: null } });
		expect(copy.seen).not.toBe(staticData.seen);

		copy.seen.c = 7;
		delete copy.seen.a;
		expect({ ...(staticData.seen as IDataObject) }).toEqual({ a: 5, b: null });
	});
});

describe('unseen', () => {
	it('keeps the candidates that the store has not seen, in order, each ID once', () => {
		const candidates = [
			{ id: 'b', expiresAt: 1 },
			{ id: 'a', expiresAt: 1 },
			{ id: 'c', expiresAt: 1 },
			{ id: 'b', expiresAt: 2 },
		];
		expect(unseen(store({ a: 10 }), candidates)).toEqual([
			{ id: 'b', expiresAt: 1 },
			{ id: 'c', expiresAt: 1 },
		]);
	});

	it("reads only the store's own IDs, not the names of object methods", () => {
		const candidates = [
			{ id: 'constructor', expiresAt: 1 },
			{ id: 'toString', expiresAt: 1 },
		];
		expect(unseen(store(), candidates)).toEqual(candidates);
	});
});

describe('markSeen', () => {
	it('adds new IDs with their expiry', () => {
		const working = store();
		markSeen(working, [
			{ id: 'a', expiresAt: 10 },
			{ id: 'b', expiresAt: null },
		]);
		expect(working.seen).toEqual({ a: 10, b: null });
	});

	it('extends an expiry and never shortens it', () => {
		const working = store({ a: 10, b: 30 });
		markSeen(working, [
			{ id: 'a', expiresAt: 20 },
			{ id: 'b', expiresAt: 20 },
		]);
		expect(working.seen).toEqual({ a: 20, b: 30 });
	});

	it('lets null (never forget) win in both directions', () => {
		const working = store({ a: null, b: 10 });
		markSeen(working, [
			{ id: 'a', expiresAt: 20 },
			{ id: 'b', expiresAt: null },
		]);
		expect(working.seen).toEqual({ a: null, b: null });
	});
});

describe('prune', () => {
	it('forgets the IDs whose expiry is before now, and keeps the others', () => {
		const working = store({ past: 99, now: 100, later: 101, never: null });
		prune(working, 100);
		expect(working.seen).toEqual({ now: 100, later: 101, never: null });
	});
});

describe('writeStore', () => {
	it('assigns a fresh seen object to a node object that n8n created in this process, and n8n sees it', () => {
		const { root, staticData } = nodeData();
		expect(root.__dataChanged).toBe(false);

		const working = store({ a: 1 });
		writeStore(staticData, working);
		expect(root.__dataChanged).toBe(true);
		expect(staticData.seen).not.toBe(working.seen);
		expect(JSON.parse(JSON.stringify(storedData(root)))).toEqual({
			configKey: KEY,
			seen: { a: 1 },
		});
	});

	it('also marks a node object that n8n loaded from the database as changed', () => {
		const { root, staticData } = nodeData({
			'node:alfaview Trigger': { configKey: KEY, seen: { a: 1 } },
		});
		root.__dataChanged = false;

		const seenBefore = staticData.seen;
		writeStore(staticData, store({ a: 1, b: 2 }));
		expect(root.__dataChanged).toBe(true);
		expect(staticData.seen).not.toBe(seenBefore);
		expect({ ...(seenBefore as IDataObject) }).toEqual({ a: 1 });
	});

	it('is needed: a write into a seen object that the node assigned itself sets no flag', () => {
		const { root, staticData } = nodeData();
		writeStore(staticData, store());
		root.__dataChanged = false;

		(staticData.seen as IDataObject).a = 1;
		expect(root.__dataChanged).toBe(false);
	});

	it('survives a save and a load', () => {
		const { root, staticData } = nodeData();
		writeStore(staticData, store({ a: 1, b: null }));
		const loaded = reloadStaticData(root);
		const reloaded = pollContext({ staticData: loaded }).getWorkflowStaticData('node');
		expect(readStore(reloaded, KEY)).toEqual(store({ a: 1, b: null }));
	});
});

describe('claimPoll and releasePoll', () => {
	it('refuse a second claim of the same static data until the first is released', () => {
		const first = {};
		const second = {};
		expect(claimPoll(first)).toBe(true);
		expect(claimPoll(first)).toBe(false);
		expect(claimPoll(second)).toBe(true);

		releasePoll(first);
		expect(claimPoll(first)).toBe(true);
		releasePoll(first);
		releasePoll(second);
	});
});
