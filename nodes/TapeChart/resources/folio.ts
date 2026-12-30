import type { INodeProperties } from 'n8n-workflow';

import type { Handlers } from '../shared/call';
import { reservationField, show } from '../shared/fields';

const R = 'folio';

export const folioProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [R] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				description: 'Get the charges, the payments and the balance',
				action: 'Get the folio of a reservation',
			},
			{
				name: 'Record Payment',
				value: 'recordPayment',
				description: 'Record money that was already received. No card is charged.',
				action: 'Record a payment',
			},
		],
		default: 'get',
	},
	reservationField(R, ['get', 'recordPayment']),
	{
		displayName: 'Amount',
		name: 'amount',
		type: 'number',
		typeOptions: { minValue: 0, numberPrecision: 2 },
		default: 0,
		required: true,
		displayOptions: show(R, ['recordPayment']),
		description: 'How much was received. Refunds are made in the PMS only.',
	},
	{
		displayName: 'Currency',
		name: 'currency',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'EUR',
		displayOptions: show(R, ['recordPayment']),
		description: 'Must be the currency of the folio',
	},
	{
		displayName: 'Method',
		name: 'method',
		type: 'options',
		options: [
			{ name: 'Bank Transfer', value: 'bank' },
			{ name: 'Cash', value: 'cash' },
			{ name: 'Other', value: 'other' },
		],
		default: 'bank',
		displayOptions: show(R, ['recordPayment']),
	},
	{
		displayName: 'Kind',
		name: 'kind',
		type: 'options',
		options: [
			{ name: 'Payment', value: 'payment' },
			{ name: 'Prepayment', value: 'prepayment' },
		],
		default: 'payment',
		displayOptions: show(R, ['recordPayment']),
	},
	{
		displayName: 'Note',
		name: 'note',
		type: 'string',
		default: '',
		displayOptions: show(R, ['recordPayment']),
		description: 'For example the reference of the bank transfer',
	},
];

export const folioHandlers: Handlers = {
	get: async (call) =>
		await call.send('GET', `/reservations/${call.id('reservationId', 'Reservation')}/folio`, {
			qs: { propertyId: call.propertyId() },
		}),
	recordPayment: async (call) => {
		const amount = call.value<number>('amount');
		if (!(amount > 0)) throw new Error('Amount must be more than zero');
		return await call.send(
			'POST',
			`/reservations/${call.id('reservationId', 'Reservation')}/payments`,
			{
				key: 'required',
				body: {
					propertyId: call.propertyId(),
					kind: call.value('kind'),
					method: call.value('method'),
					amount,
					currency: call.value('currency').trim().toUpperCase(),
					note: call.value('note'),
				},
			},
		);
	},
};
