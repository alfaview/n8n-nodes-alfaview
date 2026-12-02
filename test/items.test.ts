// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The item loop of the action node, the runner lookup, the error conversion of items and polls,
// and the node frame that uses them.
import { NodeApiError, NodeOperationError, type IDataObject } from 'n8n-workflow';
import problem404 from './fixtures/core/problem-404.json';
import { Alfaview } from '../nodes/Alfaview/Alfaview.node';
import {
	findRunner,
	itemError,
	pollError,
	runForEachItem,
	type OperationRegistry,
	type OperationRunner,
} from '../nodes/Alfaview/items';
import { InvalidInputError } from '../nodes/Alfaview/transport/errors';
import { executeContext } from './helpers/context';
import { permissionGroupsRequest } from './helpers/links';
import { httpError, TEST_NODE } from './helpers/requests';

describe('runForEachItem', () => {
	it('gives one output item per result, paired with its input item', async () => {
		const ctx = executeContext({ items: [{ a: 1 }, { a: 2 }] });
		const run: OperationRunner = async (_ctx, itemIndex) => ({ index: itemIndex });
		expect(await runForEachItem(ctx, run)).toEqual([
			[
				{ json: { index: 0 }, pairedItem: { item: 0 } },
				{ json: { index: 1 }, pairedItem: { item: 1 } },
			],
		]);
	});

	it('gives several output items with the same pairedItem for an array result', async () => {
		const ctx = executeContext({ items: [{}, {}] });
		const run: OperationRunner = async (_ctx, itemIndex) =>
			itemIndex === 0 ? [{ id: 'a' }, { id: 'b' }] : [];
		expect(await runForEachItem(ctx, run)).toEqual([
			[
				{ json: { id: 'a' }, pairedItem: { item: 0 } },
				{ json: { id: 'b' }, pairedItem: { item: 0 } },
			],
		]);
	});

	it('shares one set of lookups between the items of an execution', async () => {
		const ctx = executeContext({ items: [{}, {}], requests: [permissionGroupsRequest()] });
		const run: OperationRunner = async (runCtx, _itemIndex, lookups) => ({
			groups: (await lookups.permissionGroups(runCtx)).length,
		});
		const [output] = await runForEachItem(ctx, run);
		expect(output.map((item) => item.json)).toEqual([{ groups: 5 }, { groups: 5 }]);
		expect(ctx.helpers.httpRequestWithAuthentication).toHaveBeenCalledTimes(1);
	});

	it('with Continue On Fail, gives the error item and goes on', async () => {
		const ctx = executeContext({ items: [{}, {}, {}], continueOnFail: true });
		const run: OperationRunner = async (_ctx, itemIndex) => {
			if (itemIndex === 1) throw new InvalidInputError('Room is required.');
			if (itemIndex === 2) throw 'plain text';
			return { ok: true };
		};
		expect(await runForEachItem(ctx, run)).toEqual([
			[
				{ json: { ok: true }, pairedItem: { item: 0 } },
				{ json: { error: 'Room is required.' }, pairedItem: { item: 1 } },
				{ json: { error: 'plain text' }, pairedItem: { item: 2 } },
			],
		]);
	});

	it('without Continue On Fail, stops with an error that names the item', async () => {
		const ctx = executeContext({ items: [{}, {}] });
		const run: OperationRunner = async (_ctx, itemIndex) => {
			if (itemIndex === 1) throw new InvalidInputError('Room is required.');
			return {} as IDataObject;
		};
		const promise = runForEachItem(ctx, run);
		await expect(promise).rejects.toBeInstanceOf(NodeOperationError);
		await expect(promise).rejects.toMatchObject({
			message: 'Room is required.',
			context: { itemIndex: 1 },
		});
	});

	it('keeps an API error and adds the item index', async () => {
		const apiError = httpError(404, problem404);
		const ctx = executeContext({ items: [{}] });
		const promise = runForEachItem(ctx, async () => {
			throw apiError;
		});
		await expect(promise).rejects.toBe(apiError);
		expect(apiError.context.itemIndex).toBe(0);
	});
});

describe('findRunner', () => {
	const run: OperationRunner = async () => ({});
	const registry: OperationRegistry = { room: { get: run } };

	it('finds the runner of a resource and operation', () => {
		expect(findRunner(TEST_NODE, registry, 'room', 'get')).toBe(run);
	});

	it.each([
		['an unknown operation', 'room', 'rename'],
		['an unknown resource', 'desk', 'get'],
		['an inherited name', 'constructor', 'name'],
		['an inherited operation name', 'room', 'toString'],
	])('refuses %s', (_case, resource, operation) => {
		const find = () => findRunner(TEST_NODE, registry, resource, operation);
		expect(find).toThrow(NodeOperationError);
		expect(find).toThrow(`The operation ${operation} of ${resource} is not supported.`);
	});
});

describe('itemError and pollError', () => {
	it('keep API and operation errors, and set the item index only for items', () => {
		const forItem = httpError(404, problem404);
		expect(itemError(TEST_NODE, forItem, 3)).toBe(forItem);
		expect(forItem.context.itemIndex).toBe(3);

		const forPoll = httpError(404, problem404);
		expect(pollError(TEST_NODE, forPoll)).toBe(forPoll);
		expect(forPoll.context.itemIndex).toBeUndefined();
	});

	it('turn input errors into operation errors with the same text', () => {
		const item = itemError(TEST_NODE, new InvalidInputError('Room is required.'), 0);
		expect(item).toBeInstanceOf(NodeOperationError);
		expect(item.message).toBe('Room is required.');
		expect(item.context.itemIndex).toBe(0);

		const poll = pollError(TEST_NODE, new InvalidInputError('Room is required.'));
		expect(poll).toBeInstanceOf(NodeOperationError);
		expect(poll.context.itemIndex).toBeUndefined();
	});

	it('wrap any other error', () => {
		expect(pollError(TEST_NODE, new Error('boom'))).toBeInstanceOf(NodeOperationError);
		expect(itemError(TEST_NODE, new NodeApiError(TEST_NODE, { message: 'x' }), 1)).toBeInstanceOf(
			NodeApiError,
		);
	});
});

describe('Alfaview node', () => {
	const node = new Alfaview();

	it('describes an action node that can be a tool, with the alfaview credential', () => {
		expect(node.description).toMatchObject({
			displayName: 'alfaview',
			name: 'alfaview',
			icon: { light: 'file:alfaview.svg', dark: 'file:alfaview.dark.svg' },
			group: ['transform'],
			version: 1,
			subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
			defaults: { name: 'alfaview' },
			usableAsTool: true,
			inputs: ['main'],
			outputs: ['main'],
			credentials: [{ name: 'alfaviewApi', required: true }],
		});
		expect(Object.keys(node.methods)).toEqual(['listSearch', 'loadOptions']);
	});

	it('refuses a resource and operation without a runner', async () => {
		const ctx = executeContext({ parameters: { resource: 'room', operation: 'rename' } });
		await expect(node.execute.call(ctx)).rejects.toMatchObject({
			message: 'The operation rename of room is not supported.',
		});
	});
});
