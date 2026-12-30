import type { INodeProperties } from 'n8n-workflow';

import type { Handlers } from '../shared/call';
import { roomTypeOption, show } from '../shared/fields';

const R = 'property';

export const propertyProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [R] } },
		options: [
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get the properties this connection reaches',
				action: 'Get many properties',
			},
			{
				name: 'Get Room Types',
				value: 'getRoomTypes',
				description: 'Get the room types',
				action: 'Get the room types of a property',
			},
			{
				name: 'Get Rooms',
				value: 'getUnits',
				description: 'Get the rooms',
				action: 'Get the rooms of a property',
			},
			{
				name: 'Get Services',
				value: 'getServices',
				description: 'Get the services and their prices',
				action: 'Get the services of a property',
			},
			{
				name: 'Get Setup',
				value: 'getSetup',
				description: 'Get the day of the hotel, its currency, times and taxes',
				action: 'Get the setup of a property',
			},
		],
		default: 'getAll',
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show(R, ['getUnits']),
		options: [roomTypeOption],
	},
	{
		displayName: 'Include Archived',
		name: 'includeArchived',
		type: 'boolean',
		default: false,
		displayOptions: show(R, ['getServices']),
		description: 'Whether to return services no longer sold',
	},
];

export const propertyHandlers: Handlers = {
	getAll: async (call) => await call.list('/properties'),
	getRoomTypes: async (call) => await call.list('/room-types', { propertyId: call.propertyId() }),
	getUnits: async (call) =>
		await call.list('/units', { ...call.group('filters'), propertyId: call.propertyId() }),
	getServices: async (call) =>
		await call.list('/services', {
			propertyId: call.propertyId(),
			includeArchived: call.value<boolean>('includeArchived') || undefined,
		}),
	getSetup: async (call) =>
		await call.send('GET', '/setup', { qs: { propertyId: call.propertyId() } }),
};
