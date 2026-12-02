// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The poll that every event of the alfaview Trigger shares. New Room serves as the event, because
// its requests are the simplest. The event rules have their own test files.
import { NodeApiError, NodeOperationError, type IDataObject } from 'n8n-workflow';
import roomFixture from '../fixtures/rooms/room.json';
import { mapRoom, type ApiRoom } from '../../nodes/Alfaview/domain/rooms';
import { listSearch } from '../../nodes/Alfaview/methods/listSearch';
import { AlfaviewTrigger } from '../../nodes/AlfaviewTrigger/AlfaviewTrigger.node';
import {
	pollContext,
	reloadStaticData,
	staticDataRoot,
	type PollContextOptions,
} from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import { errorOf } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';
import { idsOf, poll, runPoll, storedData, storedSeen } from '../helpers/trigger';

const NOW = Date.parse('2026-09-25T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const SEEN_FOR = 7 * DAY + HOUR;

const PARAMETERS = { event: 'newRoom', roomType: 'room' };
const KEY = '["newRoom","credential-1","company-1","room"]';

/** Returns a room created `age` milliseconds before NOW. */
function room(id: string, age: number, type = 'room'): ApiRoom {
	return {
		...(fixture(roomFixture) as ApiRoom),
		id,
		type,
		displayName: `Room ${id}`,
		createdAt: new Date(NOW - age).toISOString(),
	};
}

/** Returns the request of the room list, one page. */
function roomsRequest(rooms: ApiRoom[], options: { roomType?: string } = {}): ExpectedRequest {
	return {
		method: 'GET',
		path: '/v2/rooms',
		qs: { roomTypes: options.roomType ?? 'room', limit: '50' },
		respond: { status: 200, body: { data: rooms } },
	};
}

/** Polls New Room with the rooms `rooms` on the static data `root`. */
function pollRooms(
	root: PollContextOptions['staticData'],
	rooms: ApiRoom[],
	options: Omit<PollContextOptions, 'staticData' | 'requests'> = {},
) {
	return runPoll({
		parameters: PARAMETERS,
		requests: [roomsRequest(rooms)],
		staticData: root,
		...options,
	});
}

/** Returns a root whose store has seen `seen`, as n8n loads it from the database. */
function savedRoot(seen: Record<string, number | null>, configKey = KEY) {
	return staticDataRoot({ 'node:alfaview Trigger': { configKey, seen } } as IDataObject);
}

beforeEach(() => {
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

describe('the trigger description', () => {
	const trigger = new AlfaviewTrigger();

	it('is a polling trigger with the alfaview credential, not a tool', () => {
		expect(trigger.description).toMatchObject({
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
			outputs: ['main'],
			credentials: [{ name: 'alfaviewApi', required: true }],
		});
		expect(trigger.description.usableAsTool).toBeUndefined();
	});

	it('starts with the Event field: New Guest Link by default, no expression', () => {
		expect(trigger.description.properties[0]).toMatchObject({
			displayName: 'Event',
			name: 'event',
			type: 'options',
			noDataExpression: true,
			default: 'newGuestLink',
		});
	});

	it('offers the room list of the action node to its Room fields', () => {
		expect(trigger.methods.listSearch.searchRooms).toBe(listSearch.searchRooms);
	});
});

describe('the first poll of a configuration', () => {
	it('records every candidate with its expiry, returns nothing, and marks the static data as changed', async () => {
		const root = staticDataRoot();
		const items = await pollRooms(root, [room('a', 2 * DAY), room('b', DAY), room('old', 8 * DAY)]);

		expect(items).toBeNull();
		expect(root.__dataChanged).toBe(true);
		expect(JSON.parse(JSON.stringify(storedData(root)))).toEqual({
			configKey: KEY,
			seen: { a: NOW - 2 * DAY + SEEN_FOR, b: NOW - DAY + SEEN_FOR },
		});
	});

	it('records an empty store when there is no candidate', async () => {
		const root = staticDataRoot();
		expect(await pollRooms(root, [])).toBeNull();
		expect(JSON.parse(JSON.stringify(storedData(root)))).toEqual({ configKey: KEY, seen: {} });
	});
});

describe('the next polls', () => {
	it('emit only the new items, oldest first, record them, and emit nothing for the same data', async () => {
		const root = staticDataRoot();
		await pollRooms(root, [room('a', 2 * DAY)]);

		const newer = [room('a', 2 * DAY), room('c', HOUR), room('b', 2 * HOUR)];
		const items = await pollRooms(root, newer);
		expect(idsOf(items)).toEqual(['b', 'c']);
		expect(items?.[0]).toEqual(mapRoom(room('b', 2 * HOUR)));
		expect(Object.keys(storedSeen(root) ?? {}).sort()).toEqual(['a', 'b', 'c']);

		expect(await pollRooms(root, newer)).toBeNull();
	});

	it('order items of the same time by ID, and emit an item listed twice once', async () => {
		const root = savedRoot({});
		const items = await pollRooms(root, [room('y', HOUR), room('x', HOUR), room('y', HOUR)]);
		expect(idsOf(items)).toEqual(['x', 'y']);
	});

	it('record a new baseline when a key parameter changes', async () => {
		const root = savedRoot({ a: NOW + DAY });
		const departments = runPoll({
			parameters: { ...PARAMETERS, roomType: 'department' },
			requests: [roomsRequest([room('d', HOUR, 'department')], { roomType: 'department' })],
			staticData: root,
		});
		expect(await departments).toBeNull();
		expect(storedData(root)?.configKey).toBe('["newRoom","credential-1","company-1","department"]');
	});

	it('record a new baseline when the Company ID of the same credential changes', async () => {
		const root = savedRoot({ a: NOW + DAY });
		const items = await pollRooms(root, [room('a', DAY), room('other-company', HOUR)], {
			credentials: { companyId: 'company-2' },
		});
		expect(items).toBeNull();
		expect(storedData(root)?.configKey).toBe('["newRoom","credential-1","company-2","room"]');
		expect(Object.keys(storedSeen(root) ?? {}).sort()).toEqual(['a', 'other-company']);
	});

	it('keep the store when the Company ID differs only in case and spaces', async () => {
		const root = savedRoot({ a: NOW + DAY });
		const items = await pollRooms(root, [room('a', DAY), room('b', HOUR)], {
			credentials: { companyId: ' COMPANY-1 ' },
		});
		expect(idsOf(items)).toEqual(['b']);
	});

	it.each([['production'], ['https://apis.example.com'], ['']])(
		'keep the store when an earlier version saved the Environment %p in the credential',
		async (environment) => {
			const root = savedRoot({ a: NOW + DAY });
			const items = await pollRooms(root, [room('a', DAY), room('b', HOUR)], {
				credentials: { environment },
			});
			expect(idsOf(items)).toEqual(['b']);
		},
	);

	it('record one new baseline for a store whose key holds the Environment of an earlier version', async () => {
		const root = savedRoot(
			{ a: NOW + DAY },
			'["newRoom","credential-1","production","company-1","room"]',
		);
		expect(await pollRooms(root, [room('a', DAY), room('b', HOUR)])).toBeNull();
		expect(storedData(root)?.configKey).toBe(KEY);
		expect(Object.keys(storedSeen(root) ?? {}).sort()).toEqual(['a', 'b']);

		const items = await pollRooms(root, [room('a', DAY), room('b', HOUR), room('c', 0)]);
		expect(idsOf(items)).toEqual(['c']);
	});

	it('record a new baseline for another credential', async () => {
		const root = savedRoot({ a: NOW + DAY });
		expect(await pollRooms(root, [room('b', HOUR)], { credentialId: 'credential-2' })).toBeNull();
		expect(storedData(root)?.configKey).toBe('["newRoom","credential-2","company-1","room"]');
	});

	it('forget an ID after its expiry, when the item is already out of the window', async () => {
		const root = staticDataRoot();
		await pollRooms(root, [room('a', DAY)]);
		const expiry = NOW - DAY + SEEN_FOR;
		expect(storedSeen(root)).toEqual({ a: expiry });

		jest.setSystemTime(expiry);
		expect(await pollRooms(root, [room('a', DAY + (expiry - NOW))])).toBeNull();
		expect(storedSeen(root)).toEqual({ a: expiry });

		jest.setSystemTime(expiry + 1);
		expect(await pollRooms(root, [room('a', DAY + (expiry + 1 - NOW))])).toBeNull();
		expect(storedSeen(root)).toEqual({});
	});

	it('drop a malformed store and record a new baseline', async () => {
		const root = savedRoot({ a: 'soon' as unknown as number });
		expect(await pollRooms(root, [room('a', DAY)])).toBeNull();
		expect(storedSeen(root)).toEqual({ a: NOW - DAY + SEEN_FOR });
	});

	it('use empty parts of the key for a credential reference without ID and a Company ID that is not text', async () => {
		const root = staticDataRoot();
		const ctx = pollContext({
			parameters: PARAMETERS,
			requests: [roomsRequest([])],
			staticData: root,
			credentials: { companyId: 42 },
		});
		const node = ctx.getNode();
		ctx.getNode = () => ({ ...node, credentials: { alfaviewApi: { id: null, name: 'account' } } });

		expect(await poll(ctx)).toBeNull();
		expect(storedData(root)?.configKey).toBe('["newRoom","","","room"]');
	});
});

describe('a manual run', () => {
	it('returns the newest 3 items whatever their age, and neither reads nor writes the static data', async () => {
		const root = savedRoot({ a: NOW + DAY });
		const ctx = pollContext({
			parameters: PARAMETERS,
			mode: 'manual',
			requests: [
				roomsRequest([
					room('a', 40 * DAY),
					room('b', 30 * DAY),
					room('c', 20 * DAY),
					room('d', 50 * DAY),
				]),
			],
			staticData: root,
		});
		const getWorkflowStaticData = jest.spyOn(ctx, 'getWorkflowStaticData');

		expect(idsOf(await poll(ctx))).toEqual(['c', 'b', 'a']);
		expect(getWorkflowStaticData).not.toHaveBeenCalled();
		expect(root.__dataChanged).toBe(false);
		expect(JSON.parse(JSON.stringify(storedData(root)))).toEqual({
			configKey: KEY,
			seen: { a: NOW + DAY },
		});
	});

	it('returns nothing when there is no item', async () => {
		expect(
			await runPoll({ parameters: PARAMETERS, mode: 'manual', requests: [roomsRequest([])] }),
		).toBeNull();
	});
});

describe('the static data', () => {
	it('is marked as changed by the baseline, by an emitting poll and by a poll without items', async () => {
		const root = staticDataRoot();
		await pollRooms(root, [room('a', DAY)]);
		expect(root.__dataChanged).toBe(true);

		root.__dataChanged = false;
		await pollRooms(root, [room('a', DAY), room('b', HOUR)]);
		expect(root.__dataChanged).toBe(true);

		root.__dataChanged = false;
		await pollRooms(root, [room('a', DAY), room('b', HOUR)]);
		expect(root.__dataChanged).toBe(true);
	});

	it('is never written in place: the seen object from before an emitting poll stays as it was', async () => {
		const root = savedRoot({ a: NOW + DAY });
		const before = storedSeen(root) as IDataObject;
		await pollRooms(root, [room('a', DAY), room('b', HOUR)]);

		expect(storedSeen(root)).not.toBe(before);
		expect({ ...before }).toEqual({ a: NOW + DAY });
		expect(Object.keys(storedSeen(root) ?? {}).sort()).toEqual(['a', 'b']);
	});

	it('emits nothing again after a save and a load of the store', async () => {
		const root = staticDataRoot();
		await pollRooms(root, [room('a', DAY)]);
		expect(idsOf(await pollRooms(root, [room('a', DAY), room('b', HOUR)]))).toEqual(['b']);

		const loaded = reloadStaticData(root);
		expect(await pollRooms(loaded, [room('a', DAY), room('b', HOUR)])).toBeNull();
		expect(idsOf(await pollRooms(loaded, [room('a', DAY), room('b', HOUR), room('c', 0)]))).toEqual(
			['c'],
		);
	});
});

describe('overlapping polls', () => {
	it('let only one of two polls of one store run: the other returns nothing without a request', async () => {
		const root = savedRoot({ a: NOW + DAY });
		const first = pollContext({
			parameters: PARAMETERS,
			requests: [roomsRequest([room('a', DAY), room('b', HOUR)])],
			staticData: root,
		});
		const second = pollContext({ parameters: PARAMETERS, requests: [], staticData: root });

		const [firstItems, secondItems] = await Promise.all([poll(first), poll(second)]);
		expect(idsOf(firstItems)).toEqual(['b']);
		expect(secondItems).toBeNull();
		expect(second.getCredentials).not.toHaveBeenCalled();
		expect(second.helpers.httpRequestWithAuthentication).not.toHaveBeenCalled();
	});

	it('do not block the next poll after a poll that failed, and the failed poll writes nothing', async () => {
		const root = savedRoot({ a: NOW + DAY });
		root.__dataChanged = false;
		const failed = runPoll({
			parameters: PARAMETERS,
			requests: [
				{
					method: 'GET',
					path: '/v2/rooms',
					qs: { roomTypes: 'room', limit: '50' },
					respond: { status: 503 },
				},
			],
			staticData: root,
		});
		await expect(failed).rejects.toBeInstanceOf(NodeApiError);
		expect(root.__dataChanged).toBe(false);
		expect(storedSeen(root)).toEqual({ a: NOW + DAY });

		expect(idsOf(await pollRooms(root, [room('a', DAY), room('b', HOUR)]))).toEqual(['b']);
	});

	it('do not block a store of another activation', async () => {
		const stored = savedRoot({ a: NOW + DAY });
		const reloaded = reloadStaticData(stored);
		const [left, right] = await Promise.all([
			pollRooms(stored, [room('a', DAY), room('b', HOUR)]),
			pollRooms(reloaded, [room('a', DAY), room('b', HOUR)]),
		]);
		expect([idsOf(left), idsOf(right)]).toEqual([['b'], ['b']]);
	});
});

describe('a workflow turned on again', () => {
	it('emits the items created while it was off, from the saved store', async () => {
		const root = staticDataRoot();
		await pollRooms(root, [room('a', 3 * DAY)]);
		const saved = reloadStaticData(root);

		jest.setSystemTime(NOW + 2 * DAY);
		const items = await pollRooms(saved, [room('a', 5 * DAY), room('while-off', DAY)], {
			activationMode: 'activate',
		});
		expect(idsOf(items)).toEqual(['while-off']);
	});
});

describe('errors', () => {
	it('refuses an invalid parameter before any request', async () => {
		const error = await errorOf(
			runPoll({
				parameters: { event: 'newRoom', roomType: 'meeting' },
				staticData: staticDataRoot(),
			}),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('Room or Department must be Room or Department.');
	});

	it('refuses an event that the form does not offer', async () => {
		for (const event of ['newThing', 'constructor', 5]) {
			const error = await errorOf(runPoll({ parameters: { event } }));
			expect(error).toBeInstanceOf(NodeOperationError);
			expect(error.message).toBe(`The event ${String(event)} is not supported.`);
		}
	});

	it('shows an alfaview answer as NodeApiError with the mapped message', async () => {
		const error = await errorOf(
			runPoll({
				parameters: PARAMETERS,
				requests: [
					{
						method: 'GET',
						path: '/v2/rooms',
						qs: { roomTypes: 'room', limit: '50' },
						respond: { status: 500 },
					},
				],
			}),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message: 'alfaview had a temporary problem (HTTP 500). Try again later.',
			httpCode: '500',
		});
	});
});
