import type { INodeProperties } from 'n8n-workflow';

import type { Handlers } from '../shared/call';
import {
	childAgesField,
	ratePlanOption,
	roomChoiceFields,
	roomTypeField,
	show,
	stayFields,
} from '../shared/fields';
import { agesIn, roomChoice, stay } from './reservation';

const R = 'quote';

export const quoteProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [R] } },
		options: [
			{
				name: 'Booking',
				value: 'booking',
				description: 'Fix a price for 15 minutes. Then use Reservation > Create with the quote ID.',
				action: 'Fix a price for a booking',
			},
			{
				name: 'Price',
				value: 'price',
				description: 'What a stay costs and whether it can be booked. Holds nothing.',
				action: 'Get the price of a stay',
			},
		],
		default: 'price',
	},
	...roomChoiceFields(R, ['booking']),
	roomTypeField(R, ['price']),
	...stayFields(R, ['booking', 'price']),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show(R, ['booking', 'price']),
		options: [childAgesField, ratePlanOption],
	},
];

export const quoteHandlers: Handlers = {
	price: async (call) => {
		const more = call.group('additionalFields');
		return await call.send('POST', '/quotes', {
			body: {
				...more,
				...agesIn(more),
				propertyId: call.propertyId(),
				roomTypeId: call.id('roomTypeId', 'Room Type'),
				...stay(call),
			},
		});
	},
	booking: async (call) => {
		const more = call.group('additionalFields');
		return await call.send('POST', '/reservations/quotes', {
			body: {
				...more,
				...agesIn(more),
				propertyId: call.propertyId(),
				...roomChoice(call),
				...stay(call),
			},
		});
	},
};
