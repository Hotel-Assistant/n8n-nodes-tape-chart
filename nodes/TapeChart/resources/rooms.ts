import type { INodeProperties } from 'n8n-workflow';

import type { Handlers } from '../shared/call';
import { dayField, show, unitField, unitOption } from '../shared/fields';
import { toDay, toId } from '../shared/values';

export const availabilityProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['availability'] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				description: 'Get the free rooms by room type and night',
				action: 'Get availability',
			},
		],
		default: 'get',
	},
	dayField('From', 'from', 'The first night', show('availability', ['get'])),
	dayField(
		'To',
		'to',
		'The day after the last night. At most 62 nights.',
		show('availability', ['get']),
	),
];

export const availabilityHandlers: Handlers = {
	get: async (call) =>
		await call.list('/availability', {
			propertyId: call.propertyId(),
			from: toDay(call.value<unknown>('from'), 'From'),
			to: toDay(call.value<unknown>('to'), 'To'),
		}),
};

const R = 'block';

export const blockProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [R] } },
		options: [
			{
				name: 'Archive',
				value: 'archive',
				description: 'End a block, so the room can be sold again',
				action: 'Archive a block',
			},
			{
				name: 'Create',
				value: 'create',
				description: 'Take a room out of service',
				action: 'Create a block',
			},
			{ name: 'Get', value: 'get', description: 'Get a block', action: 'Get a block' },
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get many blocks',
				action: 'Get many blocks',
			},
		],
		default: 'getAll',
	},
	{
		displayName: 'Block ID',
		name: 'blockId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: show(R, ['archive', 'get']),
	},
	unitField(R, ['create']),
	dayField('From', 'from', 'The first night', show(R, ['create', 'getAll'])),
	dayField('To', 'to', 'The day after the last night', show(R, ['create', 'getAll'])),
	{
		displayName: 'Reason',
		name: 'reason',
		type: 'string',
		default: '',
		required: true,
		displayOptions: show(R, ['create']),
		description: 'Seen by staff on the tape chart. At most 200 characters.',
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show(R, ['getAll']),
		options: [
			{
				displayName: 'Include Archived',
				name: 'includeArchived',
				type: 'boolean',
				default: false,
				description: 'Whether to return ended blocks too',
			},
			unitOption,
		],
	},
];

export const blockHandlers: Handlers = {
	getAll: async (call) =>
		await call.list('/blocks', {
			...call.group('filters'),
			propertyId: call.propertyId(),
			from: toDay(call.value<unknown>('from'), 'From'),
			to: toDay(call.value<unknown>('to'), 'To'),
		}),
	get: async (call) =>
		await call.send('GET', `/blocks/${toId(call.value('blockId'), 'Block ID')}`, {
			qs: { propertyId: call.propertyId() },
		}),
	create: async (call) =>
		await call.send('POST', '/blocks', {
			key: 'required',
			body: {
				propertyId: call.propertyId(),
				unitId: call.id('unitId', 'Room'),
				from: toDay(call.value<unknown>('from'), 'From'),
				to: toDay(call.value<unknown>('to'), 'To'),
				reason: call.value('reason'),
			},
		}),
	archive: async (call) =>
		await call.send('DELETE', `/blocks/${toId(call.value('blockId'), 'Block ID')}`, {
			qs: { propertyId: call.propertyId() },
		}),
};
