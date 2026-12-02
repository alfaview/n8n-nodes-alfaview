// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The marker test of the option Personal data for every operation, trigger event, list search
// and load options method of the node, in an ordinary room whose name holds the kept marker.
// markerCases.ts holds the cases and the checks. meetingRooms.test.ts covers meeting rooms.
import type { IDataObject } from 'n8n-workflow';
import { loadOptions } from '../../nodes/Alfaview/methods/loadOptions';
import { listSearch } from '../../nodes/Alfaview/methods/listSearch';
import { RUNNERS } from '../../nodes/Alfaview/resources';
import type { PersonalDataShape } from '../../nodes/Alfaview/shared/personalData';
import { EVENTS } from '../../nodes/AlfaviewTrigger/events';
import { executeContext, loadOptionsContext, pollContext } from '../helpers/context';
import { errorOf, execute } from '../helpers/node';
import { poll } from '../helpers/trigger';
import { fakeAlfaview, GUEST_LINK_ID, PERSONAL_MARKER, ROOM_ID, USER_ID } from './fakeAlfaview';
import {
	AFTER_EVENT,
	checkEvent,
	checkList,
	checkOperation,
	checkSample,
	EVENT_CASES,
	eventName,
	holds,
	isPersonal,
	LIST_CASES,
	listName,
	leavesOf,
	methodOf,
	OPERATION_CASES,
	operationName,
	runList,
	type ListCase,
} from './markerCases';

/** The error for a value that the property does not offer. */
const UNKNOWN_VALUE_MESSAGE = 'Personal data must be include or omit, or empty for include.';

beforeEach(() => {
	jest.useFakeTimers({ now: Date.parse(AFTER_EVENT) });
});

afterEach(() => {
	jest.useRealTimers();
});

/**
 * Returns the personal paths of each recorded operation or event that hold the personal marker in
 * none of its `outputs`. Each path must hold it at least once, so that each check of Leave out has
 * a value to remove.
 */
function unmarkedPaths(recorded: Map<string, { shape: PersonalDataShape; outputs: unknown[] }>) {
	const unmarked: string[] = [];
	for (const [name, { shape, outputs }] of recorded) {
		const marked = new Map<string, boolean>();
		for (const leaf of outputs.flatMap((output) => leavesOf(output))) {
			if (!isPersonal(shape, leaf.keys)) continue;
			marked.set(leaf.keys, (marked.get(leaf.keys) ?? false) || holds(leaf.value, PERSONAL_MARKER));
		}
		for (const [keys, holdsMarker] of marked) if (!holdsMarker) unmarked.push(`${name}: ${keys}`);
	}
	return unmarked;
}

describe('Personal data in the items of every operation', () => {
	it('has a case for every operation of the node', () => {
		const registered = Object.entries(RUNNERS).flatMap(([resource, runners]) =>
			Object.keys(runners).map((operation) => `${resource} ${operation}`),
		);
		const covered = new Set(OPERATION_CASES.map((entry) => `${entry.resource} ${entry.operation}`));
		expect([...covered].sort()).toEqual(registered.sort());
	});

	/** The items with Include of each operation, for the last test of this block. */
	const recorded = new Map<string, { shape: PersonalDataShape; outputs: unknown[] }>();

	it.each(OPERATION_CASES.map((entry) => [operationName(entry), entry] as const))(
		'%s',
		async (_name, entry) => {
			const include = await checkOperation(entry);
			const operation = `${entry.resource} ${entry.operation}`;
			const record = recorded.get(operation) ?? { shape: entry.shape, outputs: [] };
			record.outputs.push(include);
			recorded.set(operation, record);
		},
	);

	// Runs after the cases, in the order of this block.
	it('holds the personal marker in every personal path of each item, in at least one case of the operation', () => {
		expect(recorded.size).toBe(
			new Set(OPERATION_CASES.map((entry) => `${entry.resource} ${entry.operation}`)).size,
		);
		expect(unmarkedPaths(recorded)).toEqual([]);
	});

	it.each(OPERATION_CASES.map((entry) => [operationName(entry), entry] as const))(
		'%s stops before any request for a value that the property does not offer',
		async (_name, entry) => {
			jest.setSystemTime(Date.parse(entry.now));
			const fake = fakeAlfaview(entry.world);
			const ctx = executeContext({
				parameters: { resource: entry.resource, operation: entry.operation, ...entry.parameters },
				credentials: { personalData: 'Leave out' },
			});
			ctx.helpers.httpRequestWithAuthentication = fake.request;
			const error = await errorOf(execute(ctx));
			expect(error.message).toBe(UNKNOWN_VALUE_MESSAGE);
			expect(fake.requests).toEqual([]);
		},
	);
});

describe('Personal data in the items of every trigger event', () => {
	it('has a case for every event of the trigger', () => {
		expect(EVENT_CASES.map((entry) => entry.event).sort()).toEqual(Object.keys(EVENTS).sort());
		for (const entry of EVENT_CASES) expect(EVENTS[entry.event].shape).toBe(entry.shape);
	});

	const recorded = new Map<string, { shape: PersonalDataShape; outputs: unknown[] }>();

	it.each(EVENT_CASES.map((entry) => [eventName(entry), entry] as const))(
		'%s: the first poll emits nothing, a later poll emits the items without the personal values',
		async (_name, entry) => {
			const include = await checkEvent(entry);
			const record = recorded.get(entry.event) ?? { shape: entry.shape, outputs: [] };
			record.outputs.push(include);
			recorded.set(entry.event, record);
		},
	);

	it.each(EVENT_CASES.map((entry) => [eventName(entry), entry] as const))(
		'%s: the sample of a manual run has no personal values',
		async (_name, entry) => {
			await checkSample(entry);
		},
	);

	it('holds the personal marker in every personal path of each item, in at least one case of the event', () => {
		expect(recorded.size).toBe(EVENT_CASES.length);
		expect(unmarkedPaths(recorded)).toEqual([]);
	});

	it.each(EVENT_CASES.map((entry) => [eventName(entry), entry] as const))(
		'%s stops before any request for a value that the property does not offer',
		async (_name, entry) => {
			for (const mode of ['trigger', 'manual'] as const) {
				const fake = fakeAlfaview(entry.world);
				const ctx = pollContext({
					parameters: { event: entry.event, ...entry.parameters },
					credentials: { personalData: 'none' },
					mode,
				});
				ctx.helpers.httpRequestWithAuthentication = fake.request;
				const error = await errorOf(poll(ctx));
				expect(error.message).toBe(UNKNOWN_VALUE_MESSAGE);
				expect(fake.requests).toEqual([]);
			}
		},
	);
});

describe('Personal data in the labels of every list search and load options method', () => {
	it('has a case for every list search and load options method of the node', () => {
		const methods = [
			...Object.keys(listSearch).map((method) => `listSearch ${method}`),
			...Object.keys(loadOptions).map((method) => `loadOptions ${method}`),
		];
		const covered = new Set(LIST_CASES.map((entry) => `${entry.kind} ${entry.method}`));
		expect([...covered].sort()).toEqual(methods.sort());
	});

	it.each(LIST_CASES.map((entry) => [listName(entry), entry] as const))(
		'%s',
		async (_name, entry) => {
			await checkList(entry);
		},
	);

	it.each(LIST_CASES.map((entry) => [listName(entry), entry] as const))(
		'%s stops before any request for a value that the property does not offer',
		async (_name, entry) => {
			const fake = fakeAlfaview(entry.world);
			const ctx = loadOptionsContext({
				currentParameters: entry.currentParameters,
				credentials: { personalData: 'INCLUDE' },
			});
			ctx.helpers.httpRequestWithAuthentication = fake.request;
			const error = await errorOf(methodOf(entry).call(ctx, entry.filter));
			expect(error.message).toBe(UNKNOWN_VALUE_MESSAGE);
			expect(fake.requests).toEqual([]);
		},
	);

	/** Returns the names of a list search for the text `filter`, with Include and with Leave out. */
	async function searchNames(entry: ListCase) {
		const names = async (mode: 'include' | 'omit') => {
			const { output } = await runList(entry, mode);
			return (output as { results: { name: string }[] }).results.map((result) => result.name);
		};
		return { include: await names('include'), omit: await names('omit') };
	}

	it('finds a user by name with Include, and only by user ID with Leave out', async () => {
		const byName = {
			kind: 'listSearch',
			method: 'searchUsers',
			now: AFTER_EVENT,
			filter: 'example',
			personal: true,
			kept: false,
		} as const;
		expect(await searchNames(byName)).toEqual({
			include: [expect.stringContaining(PERSONAL_MARKER)],
			omit: [],
		});
		const byId = { ...byName, filter: USER_ID.slice(0, 8) };
		expect(await searchNames(byId)).toEqual({ include: [], omit: [USER_ID] });
	});

	it('finds a guest link by name with Include, and only by its date or ID with Leave out', async () => {
		const byName = {
			kind: 'listSearch',
			method: 'searchGuestLinks',
			now: AFTER_EVENT,
			filter: 'jane',
			currentParameters: { roomId: { __rl: true, mode: 'list', value: ROOM_ID } },
			personal: true,
			kept: false,
		} as const;
		expect(await searchNames(byName)).toEqual({
			include: [expect.stringContaining(PERSONAL_MARKER)],
			omit: [],
		});
		const byDate = { ...byName, filter: 'valid from 2026-10-07' };
		expect((await searchNames(byDate)).omit).toEqual([`Valid from 2026-10-07 (${GUEST_LINK_ID})`]);
	});
});

describe('Continue On Fail', () => {
	it('gives no personal value in the item of a failed operation with Leave out', async () => {
		const entry = OPERATION_CASES.find(
			(candidate) => candidate.resource === 'guestLink' && candidate.operation === 'create',
		);
		const fake = fakeAlfaview({
			overrides: [
				{
					method: 'POST',
					path: /\/guest-links$/,
					answer: {
						status: 422,
						body: {
							title: 'Unprocessable Entity',
							status: 422,
							detail: `ACTION_INVALID: invalid email address: '${PERSONAL_MARKER}'`,
						},
					},
				},
			],
		});
		const ctx = executeContext({
			parameters: { resource: 'guestLink', operation: 'create', ...entry?.parameters },
			credentials: { personalData: 'omit' },
			continueOnFail: true,
		});
		ctx.helpers.httpRequestWithAuthentication = fake.request;
		const [item] = await execute(ctx);
		expect(item.json).toEqual({
			error:
				'alfaview could not process the input. The reason from alfaview is hidden because Personal data is set to Leave out.',
		} satisfies IDataObject);
	});
});
