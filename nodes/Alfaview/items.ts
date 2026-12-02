// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The item loop of the action node: one run per input item, each result paired with its item,
// errors converted to n8n errors that name the item, and "Continue On Fail" honored.
import {
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type INode,
	type INodeExecutionData,
	type NodeApiError,
} from 'n8n-workflow';
import { createLookups, type Lookups } from './lookups';
import { nodeError } from './transport/errors';

/**
 * The function that runs one operation for input item `itemIndex` and returns its result or a list
 * of results.
 */
export type OperationRunner = (
	ctx: IExecuteFunctions,
	itemIndex: number,
	lookups: Lookups,
) => Promise<IDataObject | IDataObject[]>;

/** The runners by resource and operation value. */
export type OperationRegistry = Record<string, Record<string, OperationRunner>>;

function ownEntry<T>(record: Record<string, T>, key: string): T | undefined {
	return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

/**
 * Returns the runner of `resource` and `operation`. An unknown pair throws, although the node's
 * form cannot give one.
 */
export function findRunner(
	node: INode,
	registry: OperationRegistry,
	resource: string,
	operation: string,
): OperationRunner {
	const operations = ownEntry(registry, resource);
	const runner = operations === undefined ? undefined : ownEntry(operations, operation);
	if (runner === undefined) {
		throw new NodeOperationError(
			node,
			`The operation ${operation} of ${resource} is not supported.`,
		);
	}
	return runner;
}

/** Returns the error to throw for input item `itemIndex`. */
export function itemError(
	node: INode,
	error: unknown,
	itemIndex: number,
): NodeApiError | NodeOperationError {
	return nodeError(node, error, itemIndex);
}

/** Returns the error to throw from a poll of the trigger. */
export function pollError(node: INode, error: unknown): NodeApiError | NodeOperationError {
	return nodeError(node, error);
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * Runs `run` for each input item and returns one output item per result, each paired with its
 * input item. The lookups (room names, permission groups) are shared by the items of this
 * execution. With "Continue On Fail", a failed item gives `{ error }` and the loop goes on.
 * Without it, the error stops the execution and names the item.
 */
export async function runForEachItem(
	ctx: IExecuteFunctions,
	run: OperationRunner,
): Promise<INodeExecutionData[][]> {
	const items = ctx.getInputData();
	const lookups = createLookups();
	const returnData: INodeExecutionData[] = [];

	for (let itemIndex = 0; itemIndex < items.length; itemIndex += 1) {
		try {
			const result = await run(ctx, itemIndex, lookups);
			for (const json of Array.isArray(result) ? result : [result]) {
				returnData.push({ json, pairedItem: { item: itemIndex } });
			}
		} catch (error) {
			if (ctx.continueOnFail()) {
				returnData.push({ json: { error: messageOf(error) }, pairedItem: { item: itemIndex } });
				continue;
			}
			throw itemError(ctx.getNode(), error, itemIndex);
		}
	}
	return [returnData];
}
