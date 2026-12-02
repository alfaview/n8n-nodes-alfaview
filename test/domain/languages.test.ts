// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

import problem500 from '../fixtures/core/problem-500.json';
import languagesFixture from '../fixtures/rooms/languages.json';
import {
	languageOptions,
	listLanguages,
	type Languages,
} from '../../nodes/Alfaview/domain/languages';
import { executeContext } from '../helpers/context';
import { fixture } from '../helpers/fixtures';
import type { ExpectedRequest } from '../helpers/requests';

/** The languages of the fixture, as listLanguages reads them. */
const LANGUAGES: Languages = {
	transcription: ['en-US', 'de-DE', 'fr-FR', 'es-ES', 'it-IT', 'de-DE'],
	translation: [
		{ in: 'de-DE', out: ['en-US', 'fr-FR'] },
		{ in: 'en-US', out: ['de-DE', 'fr-FR', 'es-ES', 'ja-JP'] },
		{ in: 'fr-FR', out: ['de-DE', 'en-US'] },
		{ in: 'es-ES', out: [] },
	],
};

describe('languageOptions', () => {
	it('lists each spoken language once, labeled with its name and code, sorted by label', () => {
		expect(languageOptions(LANGUAGES.transcription)).toEqual([
			{ name: 'American English, en-US', value: 'en-US' },
			{ name: 'European Spanish, es-ES', value: 'es-ES' },
			{ name: 'French (France), fr-FR', value: 'fr-FR' },
			{ name: 'German (Germany), de-DE', value: 'de-DE' },
			{ name: 'Italian (Italy), it-IT', value: 'it-IT' },
		]);
	});

	it('lists every target language of any spoken language once', () => {
		expect(languageOptions(LANGUAGES.translation.flatMap((pair) => pair.out))).toEqual([
			{ name: 'American English, en-US', value: 'en-US' },
			{ name: 'European Spanish, es-ES', value: 'es-ES' },
			{ name: 'French (France), fr-FR', value: 'fr-FR' },
			{ name: 'German (Germany), de-DE', value: 'de-DE' },
			{ name: 'Japanese (Japan), ja-JP', value: 'ja-JP' },
		]);
	});

	it('treats a code in another case as the same language and keeps the first spelling', () => {
		expect(languageOptions(['xx-XX', 'XX-xx'])).toEqual([{ name: 'xx-XX', value: 'xx-XX' }]);
		expect(languageOptions([])).toEqual([]);
	});
});

describe('listLanguages', () => {
	const answer = (respond: ExpectedRequest['respond']): ExpectedRequest => ({
		method: 'GET',
		path: '/v2/languages',
		respond,
	});

	it('reads the spoken languages and the translation pairs, with null lists as empty', async () => {
		const ctx = executeContext({
			requests: [answer({ status: 200, body: fixture(languagesFixture) })],
		});
		expect(await listLanguages(ctx)).toEqual(LANGUAGES);
	});

	it('gives no languages for null lists and a null body', async () => {
		const ctx = executeContext({
			requests: [
				answer({ status: 200, body: { transcription: null, translation: null } }),
				answer({ status: 200, body: 'null' }),
			],
		});
		expect(await listLanguages(ctx)).toEqual({ transcription: [], translation: [] });
		expect(await listLanguages(ctx)).toEqual({ transcription: [], translation: [] });
	});

	it('leaves out translation entries without a spoken language', async () => {
		const ctx = executeContext({
			requests: [
				answer({
					status: 200,
					body: {
						transcription: ['de-DE'],
						translation: [
							{ in: '', out: ['en-US'] },
							{ out: ['fr-FR'] },
							null,
							{ in: 'de-DE', out: ['en-US'] },
						],
					},
				}),
			],
		});
		expect(await listLanguages(ctx)).toEqual({
			transcription: ['de-DE'],
			translation: [{ in: 'de-DE', out: ['en-US'] }],
		});
	});

	it('fails when the body is not an object, and shows alfaview errors', async () => {
		const ctx = executeContext({
			requests: [
				answer({ status: 200, body: ['de-DE'] }),
				answer({ status: 503, body: problem500 }),
			],
		});
		await expect(listLanguages(ctx)).rejects.toMatchObject({
			message: 'alfaview sent an unexpected language response.',
		});
		await expect(listLanguages(ctx)).rejects.toMatchObject({ httpCode: '503' });
	});
});
