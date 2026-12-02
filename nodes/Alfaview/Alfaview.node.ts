// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import {
	NodeConnectionTypes,
	type IExecuteFunctions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
} from 'n8n-workflow';
import { findRunner, runForEachItem } from './items';
import { listSearch } from './methods/listSearch';
import { loadOptions } from './methods/loadOptions';
import { PROPERTIES, RUNNERS } from './resources';

export class Alfaview implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'alfaview',
		name: 'alfaview',
		icon: { light: 'file:alfaview.svg', dark: 'file:alfaview.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Manage alfaview rooms, meetings, guest links and attendance',
		defaults: { name: 'alfaview' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'alfaviewApi', required: true }],
		properties: PROPERTIES,
	};

	methods = { listSearch, loadOptions };

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;
		return runForEachItem(this, findRunner(this.getNode(), RUNNERS, resource, operation));
	}
}
