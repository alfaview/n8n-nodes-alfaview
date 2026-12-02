// SPDX-FileCopyrightText: 2026 alfaview Video Conferencing Systems GmbH & Co. KG
// SPDX-License-Identifier: MIT

// User > Delete, Get Many and Invite: the users of the company. Get Many without an email address
// lists every user.
import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { readRequiredString } from '../domain/guestLinks';
import { readUserId } from '../domain/rooms';
import {
	byUserId,
	findUsersByEmail,
	listUsers,
	mapUser,
	readLocale,
	userPath,
	type InvitedUserOutput,
	type UserDeleteOutput,
	type UserOutput,
} from '../domain/users';
import {
	INVITE_PERMISSIONS,
	invitedUserOutput,
	LOOKUP_STATUSES_WITHOUT_USER,
	type InvitePermissionKey,
} from '../shared/users';
import {
	readCollection,
	readLimit,
	readLocator,
	returnAllFields,
	showFor,
	userLocator,
	type ResourceDescription,
} from '../fields';
import { withPersonalDataOption } from '../personalData';
import { apiRequest } from '../transport/request';
import { compact, readBoolean, readString } from '../values/inputs';

const RESOURCE = 'user';

const operationProperty: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: [RESOURCE] } },
	options: [
		{
			name: 'Delete',
			value: 'delete',
			description: 'Delete a user from the company',
			action: 'Delete a user',
		},
		{
			name: 'Get Many',
			value: 'getAll',
			description: 'Retrieve a list of users',
			action: 'Get many users',
		},
		{
			name: 'Invite',
			value: 'invite',
			description: 'Invite a person to the company as a user',
			action: 'Invite a user',
		},
	],
	default: 'invite',
};

const deleteFields: INodeProperties[] = [
	userLocator({
		required: true,
		hint: 'The user loses all access. Access can last up to one hour after deletion. This cannot be undone.',
	}),
];

const getManyFilterFields: INodeProperties[] = [
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		options: [
			{
				displayName: 'Email Address',
				name: 'emailAddress',
				type: 'string',
				placeholder: 'name@email.com',
				default: '',
				description: 'Only the user with this email address',
			},
		],
	},
];

const inviteFields: INodeProperties[] = [
	{
		displayName: 'Email Address',
		name: 'emailAddress',
		type: 'string',
		placeholder: 'name@email.com',
		default: '',
		required: true,
		description: 'The address that gets the invitation from alfaview',
	},
	{
		displayName: 'First Name',
		name: 'firstName',
		type: 'string',
		default: '',
		required: true,
	},
	{
		displayName: 'Last Name',
		name: 'lastName',
		type: 'string',
		default: '',
		required: true,
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		options: [
			{
				displayName: 'Language',
				name: 'locale',
				type: 'options',
				options: [
					{ name: 'English', value: 'en-US' },
					{ name: 'German', value: 'de-DE' },
				],
				default: 'de-DE',
				description: "The user's language in alfaview",
			},
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				default: '',
				description: 'Shown before the name, for example Dr. or Prof.',
			},
		],
	},
	{
		displayName: 'User Permissions',
		name: 'userPermissions',
		type: 'collection',
		placeholder: 'Add Permission',
		default: {},
		options: [
			{
				displayName: 'Create Rooms',
				name: 'roomCreate',
				type: 'boolean',
				default: false,
				description: 'Whether the user can create rooms',
			},
			{
				displayName: 'List Rooms',
				name: 'roomList',
				type: 'boolean',
				default: false,
				description: 'Whether the user can see all rooms of the company',
			},
			{
				displayName: 'List Users',
				name: 'userList',
				type: 'boolean',
				default: false,
				description: 'Whether the user can see all users of the company',
			},
			{
				displayName: 'Manage Company',
				name: 'manageCompany',
				type: 'boolean',
				default: false,
				description:
					'Whether the user can change the company settings. This includes User Admin, Room Admin and Show User Names.',
			},
			{
				displayName: 'Room Admin',
				name: 'roomAdmin',
				type: 'boolean',
				default: false,
				description:
					'Whether the user can create, change and delete every room. This includes List Rooms and Create Rooms.',
			},
			{
				displayName: 'Show User Names',
				name: 'userShow',
				type: 'boolean',
				default: false,
				description: 'Whether the user sees the names of all users in the rooms they can access',
			},
			{
				displayName: 'User Admin',
				name: 'userAdmin',
				type: 'boolean',
				default: false,
				description:
					'Whether the user can add, change and delete other users. This includes List Users.',
			},
		],
	},
];

/** Deletes the user. alfaview removes every way the user can sign in. */
async function remove(ctx: IExecuteFunctions, itemIndex: number): Promise<UserDeleteOutput> {
	const userId = readUserId(readLocator(ctx, 'userId', itemIndex));
	await apiRequest(ctx, { method: 'DELETE', path: userPath(userId) });
	return { id: userId, deleted: true };
}

/**
 * Returns the users. With Email Address, alfaview finds zero or one user, and a 404 means none.
 * Without it, the result is every user of the company, sorted by ID. The limit applies last.
 */
async function getAll(ctx: IExecuteFunctions, itemIndex: number): Promise<UserOutput[]> {
	const filters = readCollection(ctx, 'filters', itemIndex);
	const emailAddress = readString(filters.emailAddress, 'Email Address');
	const limit = readLimit(ctx, itemIndex);

	const users =
		emailAddress === undefined
			? (await listUsers(ctx)).sort(byUserId)
			: await findUsersByEmail(ctx, emailAddress, [404]);
	const found = users.map(mapUser);
	return limit === undefined ? found : found.slice(0, limit);
}

/**
 * Sends the invitation (alfaview answers 202 without a user ID), then looks the user up by email
 * address once. A new user can take a few minutes to appear. Until then, the output has no ID.
 */
async function invite(ctx: IExecuteFunctions, itemIndex: number): Promise<InvitedUserOutput> {
	const emailAddress = readRequiredString(
		ctx.getNodeParameter('emailAddress', itemIndex, ''),
		'Email Address',
	);
	const firstName = readRequiredString(
		ctx.getNodeParameter('firstName', itemIndex, ''),
		'First Name',
	);
	const lastName = readRequiredString(ctx.getNodeParameter('lastName', itemIndex, ''), 'Last Name');
	const additionalFields = readCollection(ctx, 'additionalFields', itemIndex);
	const title = readString(additionalFields.title, 'Title');
	const locale = readLocale(additionalFields.locale);
	const chosenPermissions = readCollection(ctx, 'userPermissions', itemIndex);
	const permissions = {} as Record<InvitePermissionKey, boolean>;
	for (const { key, label } of INVITE_PERMISSIONS) {
		permissions[key] = readBoolean(chosenPermissions[key], label) ?? false;
	}

	await apiRequest(ctx, {
		method: 'POST',
		path: '/v2/users/invitation',
		body: { user: compact({ emailAddress, firstName, lastName, title, locale }), permissions },
		personalInput: true,
	});

	const [user] = await findUsersByEmail(ctx, emailAddress, LOOKUP_STATUSES_WITHOUT_USER);
	return invitedUserOutput(user, { emailAddress, firstName, lastName, title, locale });
}

export const user: ResourceDescription = {
	operationProperty,
	fields: [
		...showFor(RESOURCE, ['delete'], deleteFields),
		...returnAllFields(RESOURCE, 'getAll'),
		...showFor(RESOURCE, ['getAll'], getManyFilterFields),
		...showFor(RESOURCE, ['invite'], inviteFields),
	],
	runners: {
		delete: withPersonalDataOption('user', remove),
		getAll: withPersonalDataOption('user', getAll),
		invite: withPersonalDataOption('user', invite),
	},
};
