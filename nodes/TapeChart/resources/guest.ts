import type { IDataObject, INodeProperties } from 'n8n-workflow';

import type { Handlers } from '../shared/call';
import { guestField, returnAllFields, show } from '../shared/fields';
import { isPlainObject, toDayOrMoment, toJson } from '../shared/values';

const R = 'guest';
const GUEST_PAGE = 50;

const profileFields: INodeProperties[] = [
	{ displayName: 'Document Number', name: 'documentNo', type: 'string', default: '' },
	{
		displayName: 'Email',
		name: 'email',
		type: 'string',
		placeholder: 'name@email.com',
		default: '',
	},
	{
		displayName: 'Hotel Fields (JSON)',
		name: 'fields',
		type: 'json',
		default: '{}',
		description: 'The extra guest fields your hotel has set up',
	},
	{
		displayName: 'Language',
		name: 'locale',
		type: 'string',
		default: '',
		placeholder: 'en',
		description: 'The language the guest is written to in',
	},
	{ displayName: 'Last Name', name: 'lastName', type: 'string', default: '' },
	{ displayName: 'Middle Name', name: 'middleName', type: 'string', default: '' },
	{
		displayName: 'Nationality',
		name: 'nationality',
		type: 'string',
		default: '',
		placeholder: 'DE',
		description: 'Two-letter country code',
	},
	{
		displayName: 'Phone',
		name: 'phone',
		type: 'string',
		default: '',
		placeholder: '+359888123456',
	},
];

export const guestProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [R] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				description: 'Create a guest profile',
				action: 'Create a guest',
			},
			{ name: 'Get', value: 'get', description: 'Get a guest profile', action: 'Get a guest' },
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Search guest profiles',
				action: 'Get many guests',
			},
			{
				name: 'Record Event',
				value: 'recordEvent',
				description:
					'Record that something happened with a guest. Message rules in the PMS can react to it.',
				action: 'Record a guest event',
			},
			{
				name: 'Update',
				value: 'update',
				description: 'Update a guest profile',
				action: 'Update a guest',
			},
		],
		default: 'getAll',
	},
	{
		displayName: 'Search',
		name: 'q',
		type: 'string',
		default: '',
		required: true,
		displayOptions: show(R, ['getAll']),
		description:
			'A name, at least two letters. Email and phone work only when the connection may see contacts.',
	},
	...returnAllFields(R, ['getAll']),
	guestField(R, ['get', 'update']),
	{
		displayName: 'First Name',
		name: 'firstName',
		type: 'string',
		default: '',
		required: true,
		displayOptions: show(R, ['create']),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show(R, ['create']),
		options: profileFields,
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show(R, ['update']),
		description: 'A field added and left empty is cleared in the profile',
		options: [
			...profileFields.slice(0, 2),
			{ displayName: 'First Name', name: 'firstName', type: 'string', default: '' },
			...profileFields.slice(2),
		],
	},

	// Record Event
	{
		displayName: 'Guest Is',
		name: 'guestIs',
		type: 'options',
		options: [
			{ name: 'By Email', value: 'email', description: 'Works when exactly one profile has it' },
			{ name: 'Existing Profile', value: 'profile' },
		],
		default: 'profile',
		displayOptions: show(R, ['recordEvent']),
	},
	guestField(R, ['recordEvent'], { guestIs: ['profile'] }),
	{
		displayName: 'Email',
		name: 'email',
		type: 'string',
		placeholder: 'name@email.com',
		default: '',
		required: true,
		displayOptions: show(R, ['recordEvent'], { guestIs: ['email'] }),
	},
	{
		displayName: 'Event Name',
		name: 'eventName',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'review_left',
		displayOptions: show(R, ['recordEvent']),
		description: 'Small letters, digits and underscores. The same name as in the message rule.',
	},
	{
		displayName: 'Options',
		name: 'eventOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show(R, ['recordEvent']),
		options: [
			{
				displayName: 'Data (JSON)',
				name: 'payload',
				type: 'json',
				default: '{}',
				description: 'Extra data the message can show. Do not put contacts here.',
			},
			{
				displayName: 'Happened At',
				name: 'occurredAt',
				type: 'string',
				default: '',
				placeholder: '2026-10-10T08:00:00+02:00',
				description: 'Now when left out. Not older than 30 days.',
			},
		],
	},
];

function hotelFields(group: IDataObject): IDataObject {
	return 'fields' in group
		? { fields: toJson<IDataObject>(group.fields, 'Hotel Fields (JSON)', isPlainObject) }
		: {};
}

/** An emptied field is cleared; `''` would be dropped as "not said". */
const cleared = (group: IDataObject): IDataObject =>
	Object.fromEntries(
		Object.entries(group).map(([name, value]) => [name, value === '' ? null : value]),
	) as IDataObject;

export const guestHandlers: Handlers = {
	getAll: async (call) => await call.pages('/guests', { q: call.value('q').trim() }, GUEST_PAGE),
	get: async (call) => await call.send('GET', `/guests/${call.id('guestId', 'Guest')}`),
	create: async (call) => {
		const more = call.group('additionalFields');
		return await call.send('POST', '/guests', {
			key: 'required',
			body: { ...more, ...hotelFields(more), firstName: call.value('firstName') },
		});
	},
	update: async (call) => {
		const fields = call.group('updateFields');
		if (Object.keys(fields).length === 0) throw new Error('Add at least one field to change');
		if (fields.firstName === '') throw new Error('First Name cannot be cleared');
		return await call.send('PATCH', `/guests/${call.id('guestId', 'Guest')}`, {
			key: 'auto',
			body: { ...cleared(fields), ...hotelFields(fields) },
		});
	},
	recordEvent: async (call) => {
		const more = call.group('eventOptions');
		return await call.send('POST', '/events', {
			key: 'event',
			body: {
				propertyId: call.propertyId(),
				...(call.value('guestIs') === 'email'
					? { email: call.value('email').trim() }
					: { guestId: call.id('guestId', 'Guest') }),
				name: call.value('eventName').trim(),
				payload:
					'payload' in more
						? toJson<IDataObject>(more.payload, 'Data (JSON)', isPlainObject)
						: undefined,
				occurredAt: toDayOrMoment(more.occurredAt, 'Happened At'),
			},
		});
	},
};
