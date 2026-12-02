// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The Personal data option of the credential, bound to the n8n contexts. The operations and the
// trigger remove the personal values last, so that the requests, the matching, the counting and
// the sorting see the full values.
import { NodeOperationError, type INode } from 'n8n-workflow';
import type { OperationRunner } from './items';
import {
	leaveOutPersonalData,
	readPersonalDataMode,
	type PersonalDataMode,
	type PersonalDataShape,
} from './shared/personalData';
import { CREDENTIAL_NAME } from './transport/config';
import type { AlfaviewContext } from './transport/request';

export type { PersonalDataMode, PersonalDataShape } from './shared/personalData';

/**
 * Returns the mode that `value` of the Personal data option names: `include` (Include) or `omit`
 * (Leave out). A missing or empty value is `include`, the default. The option offers only these
 * two values, so any other value, such as an expression that resolves to another text, stops the
 * node with a message that names the two values.
 */
export function personalDataModeOf(node: INode, value: unknown): PersonalDataMode {
	const read = readPersonalDataMode(value);
	if ('problem' in read) throw new NodeOperationError(node, read.problem);
	return read.mode;
}

/** Returns the Personal data mode of the credential of `ctx`. */
export async function personalDataMode(ctx: AlfaviewContext): Promise<PersonalDataMode> {
	const credentials = await ctx.getCredentials(CREDENTIAL_NAME);
	return personalDataModeOf(ctx.getNode(), credentials.personalData);
}

/**
 * Returns the runner of `run` with the Personal data option of its credential. The runner reads
 * the mode before any request, runs `run`, and gives its result without the personal values of
 * `shape` when the mode is `omit`. With `include`, the result is the value of `run` itself. A
 * result that is a list, as Get Many returns it, loses the personal values of each entry. A result
 * with fewer keys than its shape, such as the result of a delete, keeps its keys.
 */
export function withPersonalDataOption(
	shape: PersonalDataShape,
	run: OperationRunner,
): OperationRunner {
	return async (ctx, itemIndex, lookups) => {
		const mode = await personalDataMode(ctx);
		return leaveOutPersonalData(shape, await run(ctx, itemIndex, lookups), mode);
	};
}
