// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// The option Personal data in the node, apart from the marker test of markers.test.ts. The
// property itself is tested in test/credentials/AlfaviewApi.test.ts.
import {
	NodeApiError,
	NodeOperationError,
	type IHttpRequestOptions,
	type JsonObject,
} from 'n8n-workflow';
import { createLookups } from '../../nodes/Alfaview/lookups';
import {
	personalDataMode,
	personalDataModeOf,
	withPersonalDataOption,
} from '../../nodes/Alfaview/personalData';
import { apiRequest } from '../../nodes/Alfaview/transport/request';
import { executeContext } from '../helpers/context';
import { errorOf, execute, locator } from '../helpers/node';
import { AxiosError, TEST_NODE, type RequestFake } from '../helpers/requests';
import {
	fakeAlfaview,
	GUEST_GROUP_ID,
	GUEST_LINK_ID,
	markedEmail,
	MEETING_ID,
	PERSONAL_MARKER,
	ROOM_ID,
	type Answer,
	type WorldOptions,
} from './fakeAlfaview';
import { AFTER_EVENT, BEFORE_MEETING, credentialsFor, type Mode } from './markerCases';

beforeEach(() => {
	jest.useFakeTimers({ now: Date.parse(AFTER_EVENT) });
});

afterEach(() => {
	jest.useRealTimers();
});

const UNKNOWN_VALUE_MESSAGE = 'Personal data must be include or omit, or empty for include.';

describe('personalDataModeOf', () => {
	it.each([undefined, null, ''])(
		'reads %p, the value of a credential saved before the property, as Include',
		(value) => {
			expect(personalDataModeOf(TEST_NODE, value)).toBe('include');
		},
	);

	it('reads the two values of the property', () => {
		expect(personalDataModeOf(TEST_NODE, 'include')).toBe('include');
		expect(personalDataModeOf(TEST_NODE, 'omit')).toBe('omit');
	});

	it.each(['incl', 'Leave out', 'OMIT', 1, true])(
		'refuses %p with an error that names the two values',
		(value) => {
			let thrown: unknown;
			try {
				personalDataModeOf(TEST_NODE, value);
			} catch (error) {
				thrown = error;
			}
			expect(thrown).toBeInstanceOf(NodeOperationError);
			expect((thrown as Error).message).toBe(UNKNOWN_VALUE_MESSAGE);
		},
	);

	it('reads the property of the credential of a context', async () => {
		expect(await personalDataMode(executeContext())).toBe('include');
		expect(await personalDataMode(executeContext({ credentials: { personalData: 'omit' } }))).toBe(
			'omit',
		);
	});
});

describe('withPersonalDataOption', () => {
	const output = {
		id: 'g',
		emailAddress: 'jane@example.com',
		displayName: 'Jane',
		roomName: 'Room',
	};
	const runner = withPersonalDataOption('guestLink', async () => output);
	const runWith = (credentials: Record<string, unknown>) =>
		runner(executeContext({ credentials }), 0, createLookups());

	it('gives n8n the result of the operation itself with Include and without the property', async () => {
		expect(await runWith({})).toBe(output);
		expect(await runWith({ personalData: 'include' })).toBe(output);
	});

	it('gives n8n a copy without the personal values of the shape with Leave out', async () => {
		expect(await runWith({ personalData: 'omit' })).toEqual({
			id: 'g',
			emailAddress: null,
			displayName: null,
			roomName: 'Room',
		});
		expect(output.emailAddress).toBe('jane@example.com');
	});

	it('stops before the operation runs for a value that the property does not offer', async () => {
		const operation = jest.fn(async () => output);
		const error = await errorOf(
			withPersonalDataOption('guestLink', operation)(
				executeContext({ credentials: { personalData: 'none' } }),
				0,
				createLookups(),
			),
		);
		expect(error.message).toBe(UNKNOWN_VALUE_MESSAGE);
		expect(operation).not.toHaveBeenCalled();
	});
});

describe('the room name lookup', () => {
	/** Returns the room name of the world with `mode`, twice from one lookup, and the requests. */
	async function roomNames(mode: Mode, world: WorldOptions) {
		const fake = fakeAlfaview(world);
		const ctx = executeContext({ credentials: credentialsFor(mode) });
		ctx.helpers.httpRequestWithAuthentication = fake.request;
		const lookups = createLookups();
		const names = [await lookups.roomName(ctx, ROOM_ID), await lookups.roomName(ctx, ROOM_ID)];
		return { names, requests: fake.requests };
	}

	it('gives null for a meeting room with Leave out, from the one request that also gives its name', async () => {
		const include = await roomNames('include', { meetingRoom: true });
		expect(include.names).toEqual([
			`Review with ${PERSONAL_MARKER}`,
			`Review with ${PERSONAL_MARKER}`,
		]);
		expect(include.requests).toHaveLength(1);
		expect(await roomNames(undefined, { meetingRoom: true })).toEqual(include);
		expect(await roomNames('omit', { meetingRoom: true })).toEqual({
			names: [null, null],
			requests: include.requests,
		});
	});

	it('keeps the name of an ordinary room with Leave out', async () => {
		const include = await roomNames('include', {});
		expect(await roomNames('omit', {})).toEqual(include);
		expect(include.names[0]).toMatch(/^Advisory Room /);
	});
});

// The text of a 422

/**
 * Returns a 422 whose texts repeat an email address of the input. alfaview answers an invalid
 * email address in this way.
 */
function problem422(location?: string): Answer {
	const address = markedEmail('max');
	return {
		status: 422,
		body: {
			title: 'Unprocessable Entity',
			status: 422,
			detail: `ACTION_INVALID: invalid email address: '${address}'`,
			errors: [
				{
					message: `expected string to be RFC 5322 email: mail: expected single address, got ", ${address}"`,
					...(location === undefined ? {} : { location }),
				},
			],
		},
	};
}

type ErrorCase = {
	name: string;
	resource: string;
	operation: string;
	parameters: Record<string, unknown>;
	method: string;
	path: RegExp;
	location?: string;
	/** The text with Leave out. */
	message: string;
};

const HIDDEN = 'The reason from alfaview is hidden because Personal data is set to Leave out.';

const GUEST_LINK_INPUT = {
	roomId: locator(ROOM_ID),
	emailAddress: markedEmail('max'),
	displayName: `Max ${PERSONAL_MARKER}`,
	locale: 'de-DE',
	sendEmail: false,
	additionalFields: { permissionGroupId: GUEST_GROUP_ID },
};

const ERROR_CASES: ErrorCase[] = [
	{
		name: 'Guest Link > Create',
		resource: 'guestLink',
		operation: 'create',
		parameters: GUEST_LINK_INPUT,
		method: 'POST',
		path: /\/guest-links$/,
		location: 'body.create[0].emailAddress',
		message: `alfaview could not process the input. Check create[0].emailAddress. ${HIDDEN}`,
	},
	{
		name: 'Guest Link > Find or Create',
		resource: 'guestLink',
		operation: 'findOrCreate',
		parameters: { ...GUEST_LINK_INPUT, origin: 'Webinar 2026-10-07' },
		method: 'POST',
		path: /\/guest-links$/,
		location: 'body.create[0].emailAddress',
		message: `alfaview could not process the input. Check create[0].emailAddress. ${HIDDEN}`,
	},
	{
		name: 'Guest Link > Update',
		resource: 'guestLink',
		operation: 'update',
		parameters: {
			roomId: locator(ROOM_ID),
			guestLinkId: locator(GUEST_LINK_ID),
			sendEmail: false,
			updateFields: { emailAddress: markedEmail('max') },
		},
		method: 'PATCH',
		path: /^\/v2\/guest-links\//,
		location: 'body.emailAddress',
		message: `alfaview could not process the input. Check emailAddress. ${HIDDEN}`,
	},
	{
		name: 'User > Invite',
		resource: 'user',
		operation: 'invite',
		parameters: {
			emailAddress: markedEmail('max'),
			firstName: 'Max',
			lastName: `Mustermann ${PERSONAL_MARKER}`,
		},
		method: 'POST',
		path: /^\/v2\/users\/invitation$/,
		message: `alfaview could not process the input. ${HIDDEN}`,
	},
	{
		name: 'User > Get Many with an email address',
		resource: 'user',
		operation: 'getAll',
		parameters: { filters: { emailAddress: markedEmail('max') } },
		method: 'GET',
		path: /^\/v2\/users$/,
		location: 'query.emailAddress',
		message: `alfaview could not process the input. Check query.emailAddress. ${HIDDEN}`,
	},
];

/** Returns every text that `value` holds, also in its properties that are not enumerable. */
function everyText(value: unknown, seen = new Set<unknown>()): string[] {
	if (typeof value === 'string') return [value];
	if (typeof value !== 'object' || value === null || seen.has(value)) return [];
	seen.add(value);
	return Object.getOwnPropertyNames(value).flatMap((key) =>
		everyText((value as Record<string, unknown>)[key], seen),
	);
}

/**
 * Runs the operation of `entry` with `mode`, with `answer` for its request, and returns the error.
 */
async function failure(entry: Omit<ErrorCase, 'message'>, mode: Mode, answer: Answer) {
	const fake = fakeAlfaview({ overrides: [{ method: entry.method, path: entry.path, answer }] });
	const ctx = executeContext({
		parameters: { resource: entry.resource, operation: entry.operation, ...entry.parameters },
		credentials: credentialsFor(mode),
	});
	ctx.helpers.httpRequestWithAuthentication = fake.request;
	const error = await errorOf(execute(ctx));
	expect(fake.unknown).toEqual([]);
	return error;
}

/** Returns the parts of an error that n8n shows and saves. */
const shown = (error: Error & Record<string, unknown>) => ({
	name: error.name,
	message: error.message,
	description: error.description,
	httpCode: error.httpCode,
});

describe('a 422 of a request with a personal input', () => {
	it.each(ERROR_CASES.map((entry) => [entry.name, entry] as const))(
		"%s gives its own text with Leave out, and alfaview's texts with Include and without the property",
		async (_name, entry) => {
			const answer = problem422(entry.location);
			const missing = await failure(entry, undefined, answer);
			const include = await failure(entry, 'include', answer);
			const omit = await failure(entry, 'omit', answer);

			expect(shown(include)).toEqual(shown(missing));
			expect(missing).toBeInstanceOf(NodeApiError);
			expect(missing.httpCode).toBe('422');
			expect(missing.message.toLowerCase()).toContain(PERSONAL_MARKER);
			expect(String(missing.description).toLowerCase()).toContain(PERSONAL_MARKER);

			expect(omit).toBeInstanceOf(NodeApiError);
			expect(shown(omit)).toEqual({
				name: 'NodeApiError',
				message: entry.message,
				description: undefined,
				httpCode: '422',
			});
			expect(everyText(omit).join(' ').toLowerCase()).not.toContain(PERSONAL_MARKER);
		},
	);

	it("keeps alfaview's texts of the other statuses of these requests with Leave out", async () => {
		const [entry] = ERROR_CASES as [ErrorCase];
		const forbidden: Answer = {
			status: 403,
			body: { title: 'Forbidden', status: 403, detail: 'missing permission roomAdmin' },
		};
		const include = await failure(entry, 'include', forbidden);
		expect(shown(await failure(entry, 'omit', forbidden))).toEqual(shown(include));
		expect(include.message).toContain('missing permission roomAdmin');
	});

	it("keeps alfaview's texts of a 422 of another operation with Leave out", async () => {
		jest.setSystemTime(Date.parse(BEFORE_MEETING));
		const createMeeting = {
			name: 'Meeting > Create',
			resource: 'meeting',
			operation: 'create',
			parameters: { title: 'Review', start: '2026-10-12 10:00', end: '2026-10-12 11:00' },
			method: 'POST',
			path: /^\/v2\/meetings$/,
		};
		const answer: Answer = {
			status: 422,
			body: {
				title: 'Unprocessable Entity',
				status: 422,
				detail: 'meeting start time is too far away',
			},
		};
		const include = await failure(createMeeting, 'include', answer);
		expect(shown(await failure(createMeeting, 'omit', answer))).toEqual(shown(include));
		expect(include.message).toContain('meeting start time is too far away');
	});

	it('gives the invitation without an error when the lookup after it answers 422, in both modes', async () => {
		const [, , , invite] = ERROR_CASES as ErrorCase[];
		for (const mode of ['include', 'omit'] as const) {
			const fake = fakeAlfaview({
				overrides: [
					{ method: 'GET', path: /^\/v2\/users$/, answer: problem422('query.emailAddress') },
				],
			});
			const ctx = executeContext({
				parameters: { resource: 'user', operation: 'invite', ...invite.parameters },
				credentials: credentialsFor(mode),
			});
			ctx.helpers.httpRequestWithAuthentication = fake.request;
			const [item] = await execute(ctx);
			expect(item.json).toMatchObject({ id: null, invited: true });
		}
	});
});

// A request that gets no answer

/**
 * Returns what n8n throws when a request gets no answer: a NodeApiError around the axios error,
 * which keeps the request with its URL, query and body in its `config`.
 */
function noAnswer(http: IHttpRequestOptions): NodeApiError {
	const axiosError = Object.assign(new AxiosError('socket hang up'), {
		code: 'ECONNRESET',
		config: { method: http.method, url: http.url, params: http.qs, data: http.body },
	});
	return new NodeApiError(TEST_NODE, axiosError as unknown as JsonObject);
}

/**
 * Runs the operation with `mode` while its request `method` `path` gets no answer, and returns the
 * error.
 */
async function networkFailure(
	resource: string,
	operation: string,
	parameters: Record<string, unknown>,
	mode: Mode,
	request: { method: string; path: RegExp },
) {
	const world = fakeAlfaview();
	const fake = jest.fn(async (credentialType: string, http: IHttpRequestOptions) => {
		const path = http.url.replace(/^https:\/\/[^/]+/, '');
		if (http.method === request.method && request.path.test(path)) throw noAnswer(http);
		return world.request(credentialType, http);
	}) as RequestFake;
	const ctx = executeContext({
		parameters: { resource, operation, ...parameters },
		credentials: credentialsFor(mode),
	});
	ctx.helpers.httpRequestWithAuthentication = fake;
	return errorOf(execute(ctx));
}

describe('a request with a personal input that gets no answer', () => {
	const PERSONAL_REQUESTS = [
		[
			'User > Get Many with an email address',
			'user',
			'getAll',
			{ filters: { emailAddress: markedEmail('max') } },
			{ method: 'GET', path: /^\/v2\/users$/ },
		],
		[
			'User > Invite, the invitation',
			'user',
			'invite',
			ERROR_CASES[3].parameters,
			{ method: 'POST', path: /^\/v2\/users\/invitation$/ },
		],
		[
			'User > Invite, the lookup after it',
			'user',
			'invite',
			ERROR_CASES[3].parameters,
			{ method: 'GET', path: /^\/v2\/users$/ },
		],
		[
			'Guest Link > Create',
			'guestLink',
			'create',
			GUEST_LINK_INPUT,
			{ method: 'POST', path: /\/guest-links$/ },
		],
		[
			'Guest Link > Find or Create',
			'guestLink',
			'findOrCreate',
			ERROR_CASES[1].parameters,
			{ method: 'POST', path: /\/guest-links$/ },
		],
		[
			'Guest Link > Update',
			'guestLink',
			'update',
			ERROR_CASES[2].parameters,
			{ method: 'PATCH', path: /^\/v2\/guest-links\// },
		],
	] as const;

	it.each(PERSONAL_REQUESTS)(
		"%s keeps n8n's message and leaves out the request with Leave out, and passes n8n's error with Include",
		async (_name, resource, operation, parameters, request) => {
			const missing = await networkFailure(resource, operation, parameters, undefined, request);
			const include = await networkFailure(resource, operation, parameters, 'include', request);
			const omit = await networkFailure(resource, operation, parameters, 'omit', request);

			expect(shown(include)).toEqual(shown(missing));
			expect(everyText(missing).join(' ').toLowerCase()).toContain(PERSONAL_MARKER);
			expect(missing.cause).toBeDefined();

			expect(omit).toBeInstanceOf(NodeApiError);
			expect(shown(omit)).toEqual(shown(missing));
			expect(omit.messages).toEqual(missing.messages);
			expect(omit.cause).toBeUndefined();
			expect(everyText(omit).join(' ').toLowerCase()).not.toContain(PERSONAL_MARKER);
		},
	);

	it('passes the error of a request without a personal input with Leave out', async () => {
		const room = { method: 'GET', path: new RegExp(`^/v2/meetings/${MEETING_ID}$`) };
		const parameters = { meetingId: locator(MEETING_ID) };
		const include = await networkFailure('meeting', 'get', parameters, 'include', room);
		const omit = await networkFailure('meeting', 'get', parameters, 'omit', room);
		expect(shown(omit)).toEqual(shown(include));
		expect(omit.cause).toBeDefined();
	});
});

describe('a value that the property does not offer', () => {
	it('stops a request with a personal input before it is sent', async () => {
		const fake = fakeAlfaview();
		const ctx = executeContext({
			parameters: {
				resource: 'user',
				operation: 'getAll',
				filters: { emailAddress: markedEmail('max') },
			},
			credentials: { personalData: 'Leave out' },
		});
		ctx.helpers.httpRequestWithAuthentication = fake.request;
		const error = await errorOf(
			apiRequest(ctx, {
				method: 'GET',
				path: '/v2/users',
				qs: { emailAddress: 'max@example.com' },
				personalInput: true,
			}),
		);
		expect(error.message).toBe(UNKNOWN_VALUE_MESSAGE);
		expect(fake.requests).toEqual([]);
	});
});
