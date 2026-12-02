// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The options of the dropdown fields. Each list comes from one request, without pages.
import type { ILoadOptionsFunctions, INodePropertyOptions } from 'n8n-workflow';
import { languageOptions, listLanguages } from '../domain/languages';
import { listPermissionGroups } from '../domain/permissionGroups';
import {
	byRoomTypeSize,
	bySortOrder,
	listRoomTypes,
	listSubrooms,
	mapSubroom,
	planRoomTypeLabel,
} from '../domain/rooms';
import { personalDataMode } from '../personalData';
import { readString } from '../values/inputs';

/** Lists the permission groups of the company, in the order that the company configured. */
async function getPermissionGroups(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	await personalDataMode(this);
	return (await listPermissionGroups(this)).map((group) => ({ name: group.name, value: group.id }));
}

/**
 * Lists the breakout rooms of the room in the Room field, in the order of the alfaview client (by
 * sort order, then by ID), labeled by name, else by ID. Without a room, it gives no options and
 * sends no request.
 */
async function getBreakoutRooms(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	await personalDataMode(this);
	const roomId = readString(this.getCurrentNodeParameter('roomId', { extractValue: true }), 'Room');
	if (roomId === undefined) return [];
	return (await listSubrooms(this, roomId))
		.map((subroom) => mapSubroom(roomId, subroom))
		.sort(bySortOrder)
		.map(({ id, displayName }) => ({
			name: displayName !== null && displayName.trim() !== '' ? displayName : id,
			value: id,
		}));
}

/** Lists the spoken languages that alfaview offers. */
async function getSpokenLanguages(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	await personalDataMode(this);
	return languageOptions((await listLanguages(this)).transcription);
}

/**
 * Lists every language that alfaview translates into from any spoken language. The list does not
 * depend on the spoken language, because Default Spoken Language is optional.
 */
async function getTranslationLanguages(
	this: ILoadOptionsFunctions,
): Promise<INodePropertyOptions[]> {
	await personalDataMode(this);
	const { translation } = await listLanguages(this);
	return languageOptions(translation.flatMap((pair) => pair.out));
}

/**
 * Lists the named room types of the company's plan, smallest first. The entry without a name is
 * left out: it counts the rooms that fit no room type. The value is the name.
 */
async function getPlanRoomTypes(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	await personalDataMode(this);
	return (await listRoomTypes(this))
		.filter((type) => type.name.trim() !== '')
		.sort(byRoomTypeSize)
		.map((type) => ({ name: planRoomTypeLabel(type), value: type.name }));
}

/**
 * The load options methods of the node. Each reads the Personal data option of the credential
 * first, so that a value that the option does not offer stops it before any request. The labels
 * are the same with Include and with Leave out: permission group, breakout room, language and
 * room type names hold no personal data.
 */
export const loadOptions = {
	getBreakoutRooms,
	getPermissionGroups,
	getPlanRoomTypes,
	getSpokenLanguages,
	getTranslationLanguages,
};
