// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// Languages for the n8n node: the options of the language dropdowns, the request of the offered
// languages and the code check with the n8n labels. The API shapes and the rules that do not
// depend on n8n are in ../shared/languages.ts.
import { platform } from '../platform';
import {
	createLanguageChecks,
	languageEntries,
	readLanguages,
	type Languages,
} from '../shared/languages';
import { responseError } from '../transport/errors';
import { apiRequest, type AlfaviewContext } from '../transport/request';

export { hasSpokenLanguage, languageSettingsPath, mapLanguageSettings } from '../shared/languages';
export type { ApiLanguageSettings, LanguageSettingsOutput, Languages } from '../shared/languages';

/**
 * Returns the options of a language dropdown: each code once in any case, labeled with its English
 * name and the code, and sorted by label.
 */
export function languageOptions(codes: readonly string[]): { name: string; value: string }[] {
	return languageEntries(codes).map(({ id, label }) => ({ name: label, value: id }));
}

/**
 * Returns the languages that alfaview offers (`GET /v2/languages`). A `null` body or list gives no
 * languages, and an entry of `translation` without a non-empty `in` is left out.
 */
export async function listLanguages(ctx: AlfaviewContext): Promise<Languages> {
	const { data } = await apiRequest<unknown>(ctx, { method: 'GET', path: '/v2/languages' });
	const languages = readLanguages(data);
	if (languages === undefined) {
		throw responseError(ctx.getNode(), 'alfaview sent an unexpected language response.');
	}
	return languages;
}

export const { checkLanguageCodes } = createLanguageChecks(platform, {
	defaultSpokenLanguage: 'Default Spoken Language',
	translationLanguages: 'Translation Languages',
	removeAllTranslationLanguages: 'Remove All Translation Languages',
});
