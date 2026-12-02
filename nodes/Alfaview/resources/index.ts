// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The resources of the action node: the Resource field, every resource's fields in one list, and
// the runner of each resource and operation.
import type { INodeProperties } from 'n8n-workflow';
import type { ResourceDescription } from '../fields';
import type { OperationRegistry } from '../items';
import { attendance } from './attendance';
import { breakoutRoom } from './breakoutRoom';
import { company } from './company';
import { fileSharing } from './fileSharing';
import { groupLink } from './groupLink';
import { guestLink } from './guestLink';
import { languageSetting } from './languageSetting';
import { meeting } from './meeting';
import { participant } from './participant';
import { passcode } from './passcode';
import { room } from './room';
import { roomFeature } from './roomFeature';
import { roomPermission } from './roomPermission';
import { user } from './user';

/** The resources by the value of the Resource field. */
export const RESOURCES: Record<string, ResourceDescription> = {
	attendance,
	breakoutRoom,
	company,
	fileSharing,
	groupLink,
	guestLink,
	languageSetting,
	meeting,
	participant,
	passcode,
	room,
	roomFeature,
	roomPermission,
	user,
};

export const resourceProperty: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	options: [
		{ name: 'Attendance', value: 'attendance' },
		{ name: 'Breakout Room', value: 'breakoutRoom' },
		{ name: 'Company', value: 'company' },
		{ name: 'File Sharing', value: 'fileSharing' },
		{ name: 'Group Link', value: 'groupLink' },
		{ name: 'Guest Link', value: 'guestLink' },
		{ name: 'Language Setting', value: 'languageSetting' },
		{ name: 'Meeting', value: 'meeting' },
		{ name: 'Participant', value: 'participant' },
		{ name: 'Passcode', value: 'passcode' },
		{ name: 'Room', value: 'room' },
		{ name: 'Room Feature', value: 'roomFeature' },
		{ name: 'Room Permission', value: 'roomPermission' },
		{ name: 'User', value: 'user' },
	],
	default: 'room',
};

/** The properties of the node: the Resource field, then each resource's Operation and fields. */
export const PROPERTIES: INodeProperties[] = [
	resourceProperty,
	...Object.values(RESOURCES).flatMap((resource) => [
		resource.operationProperty,
		...resource.fields,
	]),
];

/** The runners by resource and operation value. */
export const RUNNERS: OperationRegistry = Object.fromEntries(
	Object.entries(RESOURCES).map(([name, resource]) => [name, resource.runners]),
);
