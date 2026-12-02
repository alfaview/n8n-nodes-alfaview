// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Language Setting > Update: the transcription and translation settings of a room.
import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import {
	checkLanguageCodes,
	hasSpokenLanguage,
	languageSettingsPath,
	listLanguages,
	mapLanguageSettings,
	type ApiLanguageSettings,
	type LanguageSettingsOutput,
} from '../domain/languages';
import { readRoomId } from '../domain/rooms';
import {
	readCollection,
	readLocator,
	roomLocator,
	showFor,
	type ResourceDescription,
} from '../fields';
import { withPersonalDataOption } from '../personalData';
import { textList } from '../shared/outputValues';
import { InvalidInputError } from '../transport/errors';
import { apiRequest } from '../transport/request';
import { compact, readBoolean, readString, readStringList } from '../values/inputs';

const RESOURCE = 'languageSetting';

const operationProperty: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: [RESOURCE] } },
	options: [
		{
			name: 'Update',
			value: 'update',
			description: 'Change the transcription and translation settings of a room',
			action: 'Update the language settings of a room',
		},
	],
	default: 'update',
};

const updateFields: INodeProperties[] = [
	roomLocator({ required: true }),
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		options: [
			{
				displayName: 'Default Spoken Language Name or ID',
				name: 'defaultSpokenLanguage',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getSpokenLanguages' },
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				hint: 'The language that people speak in this room.',
			},
			{
				displayName: 'Enable Transcription',
				name: 'transcriptionEnabled',
				type: 'boolean',
				default: false,
				description:
					'Whether transcription is available in this room, so that it can be started in alfaview. While it runs, alfaview sends what people say to its transcription service, writes it down and translates it into the translation languages. It can cost extra and needs transcription in your alfaview plan: tell the participants. When false, transcription stops and is not available. Needs the user permission Room Admin.',
			},
			{
				displayName: 'Remove All Translation Languages',
				name: 'removeAllTranslationLanguages',
				type: 'boolean',
				default: false,
				description:
					'Whether the room gets no translation languages. Leave Translation Languages empty then.',
			},
			{
				displayName: 'Transcription Type',
				name: 'transcriptionType',
				type: 'options',
				options: [
					{ name: 'Digital Interpreter', value: 'digital_interpreter' },
					{ name: 'Simple Transcription', value: 'simple_transcription' },
				],
				default: 'simple_transcription',
				description:
					'With Digital Interpreter, each participant can choose the language they speak. With Simple Transcription, the room uses Default Spoken Language.',
			},
			{
				displayName: 'Translation Language Names or IDs',
				name: 'targetTranscriptionLanguages',
				type: 'multiOptions',
				typeOptions: { loadOptionsMethod: 'getTranslationLanguages' },
				default: [],
				description:
					'Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				hint: 'Each language is translated all the time while transcription runs, also when nobody reads it. Not every spoken language can be translated into every language: this operation refuses pairs that alfaview does not offer. Your alfaview plan limits the number of languages. The list replaces the current list.',
			},
		],
	},
];

type TranscriptionType = 'simple_transcription' | 'digital_interpreter';

function readTranscriptionType(value: unknown): TranscriptionType | undefined {
	const text = readString(value, 'Transcription Type')?.toLowerCase();
	if (text === undefined) return undefined;
	if (text === 'simple_transcription' || text === 'digital_interpreter') return text;
	throw new InvalidInputError(
		'Transcription Type must be Simple Transcription or Digital Interpreter.',
	);
}

async function getLanguageSettings(
	ctx: IExecuteFunctions,
	roomId: string,
): Promise<ApiLanguageSettings | undefined> {
	const { data } = await apiRequest<ApiLanguageSettings>(ctx, {
		method: 'GET',
		path: languageSettingsPath(roomId),
	});
	return data ?? undefined;
}

/**
 * Sends only the fields that are set, then reads the settings back. alfaview refuses a
 * transcription type without a spoken language with 422. The API docs do not say that alfaview
 * refuses a well-formed language code that it does not offer. So the operation checks both first,
 * with messages that name the fields:
 * 1. It reads the room's current settings when it needs them. Without a Default Spoken Language
 *    in the operation: a transcription type needs the current one, and the translation languages
 *    are checked against it. With a Default Spoken Language but no Translation Languages and no
 *    Remove All Translation Languages: the room keeps its translation languages, so they are
 *    checked against the new spoken language.
 * 2. It checks the codes against the languages that alfaview offers, and sends them as listed.
 * The change can be retried safely, so a failed read after it is a normal error.
 */
async function update(ctx: IExecuteFunctions, itemIndex: number): Promise<LanguageSettingsOutput> {
	const roomId = readRoomId(readLocator(ctx, 'roomId', itemIndex));
	const fields = readCollection(ctx, 'updateFields', itemIndex);
	const transcriptionEnabled = readBoolean(fields.transcriptionEnabled, 'Enable Transcription');
	const transcriptionType = readTranscriptionType(fields.transcriptionType);
	const spoken = readString(fields.defaultSpokenLanguage, 'Default Spoken Language');
	const targets = readStringList(fields.targetTranscriptionLanguages, 'Translation Languages');
	const removeAllTargets =
		readBoolean(fields.removeAllTranslationLanguages, 'Remove All Translation Languages') === true;

	const nothingSet = [transcriptionEnabled, transcriptionType, spoken, targets].every(
		(value) => value === undefined,
	);
	if (nothingSet && !removeAllTargets) {
		throw new InvalidInputError('Choose at least one field to change.');
	}
	if (targets !== undefined && removeAllTargets) {
		throw new InvalidInputError(
			'Choose Translation Languages or Remove All Translation Languages, not both.',
		);
	}

	const needsCurrentSpoken =
		spoken === undefined && (transcriptionType !== undefined || targets !== undefined);
	const keepsCurrentTargets = spoken !== undefined && targets === undefined && !removeAllTargets;
	const current =
		needsCurrentSpoken || keepsCurrentTargets ? await getLanguageSettings(ctx, roomId) : undefined;
	if (
		needsCurrentSpoken &&
		transcriptionType !== undefined &&
		!hasSpokenLanguage(current?.defaultSpokenLanguage)
	) {
		throw new InvalidInputError(
			'Set Default Spoken Language too. This room has no default spoken language yet.',
		);
	}

	let checked: { spoken?: string; targets?: string[] } = {};
	if (spoken !== undefined || targets !== undefined) {
		checked = checkLanguageCodes(await listLanguages(ctx), {
			spoken,
			targets,
			knownSpoken: current?.defaultSpokenLanguage,
			knownTargets: keepsCurrentTargets
				? textList(current?.targetTranscriptionLanguages)
				: undefined,
		});
	}

	await apiRequest(ctx, {
		method: 'PATCH',
		path: languageSettingsPath(roomId),
		body: compact({
			defaultSpokenLanguage: checked.spoken,
			targetTranscriptionLanguages: removeAllTargets ? [] : checked.targets,
			transcriptionEnabled,
			transcriptionType,
		}),
	});
	return mapLanguageSettings(roomId, await getLanguageSettings(ctx, roomId));
}

export const languageSetting: ResourceDescription = {
	operationProperty,
	fields: showFor(RESOURCE, ['update'], updateFields),
	runners: { update: withPersonalDataOption('languageSettings', update) },
};
