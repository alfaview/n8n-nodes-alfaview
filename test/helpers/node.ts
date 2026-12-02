// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Runs the action node as n8n does: execute() of the node class, with the parameters of each item.
import type { IDataObject, INodeExecutionData } from 'n8n-workflow';
import { Alfaview } from '../../nodes/Alfaview/Alfaview.node';
import { executeContext, type ExecuteContext, type ExecuteContextOptions } from './context';

/** Returns a resource locator value as n8n stores it in the node parameters. */
export function locator(value: string, mode: 'list' | 'id' = 'list') {
	return { __rl: true, mode, value };
}

/** Runs the node once in `ctx` and returns its output items. */
export async function execute(ctx: ExecuteContext): Promise<INodeExecutionData[]> {
	const [items] = await new Alfaview().execute.call(ctx);
	return items;
}

/** Runs the node with `options` and returns the json of each output item. */
export async function runNode(options: ExecuteContextOptions): Promise<IDataObject[]> {
	return (await execute(executeContext(options))).map((item) => item.json);
}

/** Returns the error that `promise` rejects with, and fails the test when it resolves. */
export async function errorOf(promise: Promise<unknown>): Promise<Error & Record<string, unknown>> {
	try {
		await promise;
	} catch (error) {
		return error as Error & Record<string, unknown>;
	}
	throw new Error('Expected the operation to fail, but it succeeded.');
}
