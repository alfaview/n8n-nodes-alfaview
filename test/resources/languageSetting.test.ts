// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import problem403 from '../fixtures/core/problem-403.json';
import problem404 from '../fixtures/core/problem-404.json';
import problem500 from '../fixtures/core/problem-500.json';
import freshSettingsFixture from '../fixtures/rooms/language-settings-fresh.json';
import settingsFixture from '../fixtures/rooms/language-settings.json';
import languagesFixture from '../fixtures/rooms/languages.json';
import { fixture } from '../helpers/fixtures';
import { ROOM_ID } from '../helpers/links';
import { errorOf, locator, runNode } from '../helpers/node';
import type { ExpectedRequest } from '../helpers/requests';

const SETTINGS_PATH = `/v2/rooms/${ROOM_ID}/language-settings`;

const settings = () => fixture(settingsFixture) as Record<string, unknown>;
const freshSettings = () => fixture(freshSettingsFixture) as Record<string, unknown>;

const update = (
	updateFields: Record<string, unknown>,
	requests: ExpectedRequest[] = [],
	roomId = locator(ROOM_ID),
) =>
	runNode({
		parameters: { resource: 'languageSetting', operation: 'update', roomId, updateFields },
		requests,
	});

const settingsRead = (body: unknown = settings()): ExpectedRequest => ({
	method: 'GET',
	path: SETTINGS_PATH,
	respond: { status: 200, body },
});

const languagesRead = (): ExpectedRequest => ({
	method: 'GET',
	path: '/v2/languages',
	respond: { status: 200, body: fixture(languagesFixture) },
});

/** Returns the PATCH with exactly `body` and the read back. */
const patch = (body: object, readBack: unknown = settings()): ExpectedRequest[] => [
	{ method: 'PATCH', path: SETTINGS_PATH, body, respond: { status: 204 } },
	settingsRead(readBack),
];

describe('Language Setting > Update', () => {
	it('checks the codes, sends the set fields, then reads the settings back', async () => {
		const output = await update(
			{
				transcriptionEnabled: 'yes',
				transcriptionType: 'simple_transcription',
				defaultSpokenLanguage: 'de-DE',
				targetTranscriptionLanguages: ['en-US', 'fr-FR'],
				removeAllTranslationLanguages: false,
			},
			[
				languagesRead(),
				...patch({
					defaultSpokenLanguage: 'de-DE',
					targetTranscriptionLanguages: ['en-US', 'fr-FR'],
					transcriptionEnabled: true,
					transcriptionType: 'simple_transcription',
				}),
			],
		);
		expect(output).toEqual([
			{
				roomId: ROOM_ID,
				transcriptionEnabled: true,
				transcriptionType: 'simple_transcription',
				defaultSpokenLanguage: 'de-DE',
				targetTranscriptionLanguages: ['en-US', 'fr-FR'],
			},
		]);
	});

	it('sends the codes as alfaview lists them, whatever case the input uses', async () => {
		await update(
			{
				transcriptionType: 'DIGITAL_INTERPRETER',
				defaultSpokenLanguage: ' DE-de ',
				targetTranscriptionLanguages: ['EN-us', 'fr-fr'],
			},
			[
				languagesRead(),
				...patch({
					defaultSpokenLanguage: 'de-DE',
					targetTranscriptionLanguages: ['en-US', 'fr-FR'],
					transcriptionType: 'digital_interpreter',
				}),
			],
		);
	});

	it.each([
		['a list', ['en-US', 'fr-FR']],
		['a comma-separated text', 'en-US, fr-FR'],
		['a list with empty entries', ['', 'en-US', ' ', 'fr-FR', null]],
		['a mapped comma-separated text in one list entry', ['en-US, fr-FR']],
	])('reads the translation languages from %s', async (_case, targets) => {
		await update({ defaultSpokenLanguage: 'de-DE', targetTranscriptionLanguages: targets }, [
			languagesRead(),
			...patch({
				defaultSpokenLanguage: 'de-DE',
				targetTranscriptionLanguages: ['en-US', 'fr-FR'],
			}),
		]);
	});

	it('sends only Enable Transcription, without any read before the change', async () => {
		expect(
			await update(
				{ transcriptionEnabled: false },
				patch({ transcriptionEnabled: false }, freshSettings()),
			),
		).toEqual([
			{
				roomId: ROOM_ID,
				transcriptionEnabled: false,
				transcriptionType: null,
				defaultSpokenLanguage: null,
				targetTranscriptionLanguages: [],
			},
		]);
	});

	it('sends only the spoken language, after checking it against the current translation languages', async () => {
		await update({ defaultSpokenLanguage: 'en-us' }, [
			settingsRead({ ...settings(), targetTranscriptionLanguages: ['fr-FR', 'es-ES'] }),
			languagesRead(),
			...patch({ defaultSpokenLanguage: 'en-US' }),
		]);
	});

	it('refuses a spoken language that the current translation languages do not follow, before any change', async () => {
		const error = await errorOf(
			update({ defaultSpokenLanguage: 'es-ES', transcriptionEnabled: true }, [
				settingsRead(),
				languagesRead(),
			]),
		);
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(
			'alfaview does not translate es-ES into these Translation Languages of this room: en-US, fr-FR. Set Translation Languages too, or Remove All Translation Languages.',
		);
	});

	it('reads no current settings for a spoken language with Remove All Translation Languages', async () => {
		await update({ defaultSpokenLanguage: 'es-ES', removeAllTranslationLanguages: true }, [
			languagesRead(),
			...patch({ defaultSpokenLanguage: 'es-ES', targetTranscriptionLanguages: [] }),
		]);
	});

	it('removes every translation language with an empty list, and reads no languages', async () => {
		const [output] = await update(
			{ removeAllTranslationLanguages: 'yes' },
			patch(
				{ targetTranscriptionLanguages: [] },
				{ ...settings(), targetTranscriptionLanguages: null },
			),
		);
		expect(output.targetTranscriptionLanguages).toEqual([]);
	});

	it('refuses Translation Languages together with Remove All Translation Languages, before any request', async () => {
		const error = await errorOf(
			update({ targetTranscriptionLanguages: ['en-US'], removeAllTranslationLanguages: true }),
		);
		expect(error.message).toBe(
			'Choose Translation Languages or Remove All Translation Languages, not both.',
		);
	});

	it.each([
		[{}],
		[
			{
				transcriptionType: ' ',
				defaultSpokenLanguage: '',
				targetTranscriptionLanguages: [],
				removeAllTranslationLanguages: false,
			},
		],
	])('refuses the Update Fields %p before any request: no field to change', async (fields) => {
		const error = await errorOf(update(fields));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe('Choose at least one field to change.');
	});

	it.each([
		[
			{ transcriptionType: 'live' },
			'Transcription Type must be Simple Transcription or Digital Interpreter.',
		],
		[{ transcriptionEnabled: 'maybe' }, 'Enable Transcription must be true or false.'],
		[
			{ removeAllTranslationLanguages: 'maybe' },
			'Remove All Translation Languages must be true or false.',
		],
		[
			{ targetTranscriptionLanguages: { code: 'en-US' } },
			'Translation Languages must be a list of text values.',
		],
		[{ defaultSpokenLanguage: ['de-DE'] }, 'Default Spoken Language must be text.'],
	])('names the field of a value it cannot use, before any request', async (fields, message) => {
		const error = await errorOf(update(fields));
		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error.message).toBe(message);
	});

	it('requires a room before the fields', async () => {
		const error = await errorOf(update({ transcriptionType: 'live' }, [], locator('')));
		expect(error.message).toBe('Room is required.');
	});

	it('refuses Transcription Type alone on a room without a spoken language, after the read and before any change', async () => {
		const error = await errorOf(
			update({ transcriptionType: 'simple_transcription' }, [settingsRead(freshSettings())]),
		);
		expect(error.message).toBe(
			'Set Default Spoken Language too. This room has no default spoken language yet.',
		);
	});

	it.each([null, 'und'])('treats the current spoken language %p as none', async (spoken) => {
		const error = await errorOf(
			update({ transcriptionType: 'digital_interpreter' }, [
				settingsRead({ ...freshSettings(), defaultSpokenLanguage: spoken }),
			]),
		);
		expect(error.message).toBe(
			'Set Default Spoken Language too. This room has no default spoken language yet.',
		);
	});

	it('refuses Transcription Type alone when the current settings have no body', async () => {
		const error = await errorOf(
			update({ transcriptionType: 'digital_interpreter' }, [settingsRead('null')]),
		);
		expect(error.message).toBe(
			'Set Default Spoken Language too. This room has no default spoken language yet.',
		);
	});

	it('sends Transcription Type alone on a room with a spoken language: the read, the change, the read back', async () => {
		const [output] = await update({ transcriptionType: 'digital_interpreter' }, [
			settingsRead(),
			...patch(
				{ transcriptionType: 'digital_interpreter' },
				{ ...settings(), transcriptionType: 'digital_interpreter' },
			),
		]);
		expect(output.transcriptionType).toBe('digital_interpreter');
	});

	it('checks Translation Languages alone against the current spoken language', async () => {
		await update({ targetTranscriptionLanguages: 'fr-fr' }, [
			settingsRead(),
			languagesRead(),
			...patch({ targetTranscriptionLanguages: ['fr-FR'] }),
		]);
	});

	it('refuses a spoken language that alfaview does not offer, before any change', async () => {
		const error = await errorOf(
			update({ defaultSpokenLanguage: 'xx-XX', transcriptionEnabled: true }, [
				settingsRead(),
				languagesRead(),
			]),
		);
		expect(error.message).toBe(
			'alfaview does not offer xx-XX as a spoken language. Choose Default Spoken Language from the list.',
		);
	});

	it('refuses a translation language that alfaview does not offer, before any change', async () => {
		const error = await errorOf(
			update({ defaultSpokenLanguage: 'de-DE', targetTranscriptionLanguages: ['en-US', 'sw-KE'] }, [
				languagesRead(),
			]),
		);
		expect(error.message).toBe(
			'alfaview does not translate into sw-KE. Choose Translation Languages from the list.',
		);
	});

	it('refuses a translation language that alfaview does not offer for the current spoken language, before any change', async () => {
		const error = await errorOf(
			update({ targetTranscriptionLanguages: ['es-ES'] }, [settingsRead(), languagesRead()]),
		);
		expect(error.message).toBe(
			'alfaview does not translate de-DE into es-ES. Choose other Translation Languages or another Default Spoken Language.',
		);
	});

	it('skips the pair check when the room has no spoken language yet, and sends the translation languages', async () => {
		await update({ targetTranscriptionLanguages: ['es-ES'] }, [
			settingsRead(freshSettings()),
			languagesRead(),
			...patch({ targetTranscriptionLanguages: ['es-ES'] }),
		]);
	});

	it('sends an uppercase room ID in lowercase and outputs the Room input', async () => {
		const [output] = await update(
			{ transcriptionEnabled: true },
			patch({ transcriptionEnabled: true }),
			locator(ROOM_ID.toUpperCase(), 'id'),
		);
		expect(output.roomId).toBe(ROOM_ID.toUpperCase());
	});

	it('names the room when alfaview cannot find it', async () => {
		const error = await errorOf(
			update({ transcriptionEnabled: false }, [
				{
					method: 'PATCH',
					path: SETTINGS_PATH,
					body: { transcriptionEnabled: false },
					respond: { status: 404, body: problem404 },
				},
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the room. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});

	// This read answers 404 for a room that alfaview does not find or that the API key's user
	// cannot see.
	it('names the room and changes nothing when the read before the change answers 404', async () => {
		const error = await errorOf(
			update({ transcriptionType: 'simple_transcription' }, [
				{ method: 'GET', path: SETTINGS_PATH, respond: { status: 404, body: problem404 } },
			]),
		);
		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			message:
				"alfaview could not find the room. It was deleted, or the API key's user cannot see it.",
			httpCode: '404',
		});
	});

	it('shows a missing permission', async () => {
		const error = await errorOf(
			update({ transcriptionEnabled: true }, [
				{
					method: 'PATCH',
					path: SETTINGS_PATH,
					body: { transcriptionEnabled: true },
					respond: { status: 403, body: problem403 },
				},
			]),
		);
		expect(error).toMatchObject({ httpCode: '403' });
	});

	it('fails normally when the read after the change fails, because a retry is safe', async () => {
		const error = await errorOf(
			update({ transcriptionEnabled: false }, [
				{
					method: 'PATCH',
					path: SETTINGS_PATH,
					body: { transcriptionEnabled: false },
					respond: { status: 204 },
				},
				{ method: 'GET', path: SETTINGS_PATH, respond: { status: 503, body: problem500 } },
			]),
		);
		expect(error).toMatchObject({ httpCode: '503' });
	});
});
