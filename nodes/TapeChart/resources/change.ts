import type { IDataObject, INodeProperties } from 'n8n-workflow';

import type { Call, Handlers } from '../shared/call';
import {
	CHECK_OUT_HINT,
	childAgesField,
	dayField,
	locator,
	reasonOption,
	reservationField,
	show,
	unitOption,
} from '../shared/fields';
import { isPlainObject, toAges, toId, toJson, toOptionalDay } from '../shared/values';

const R = 'reservationChange';
const REQUEST = ['request'];

export const changeProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [R] } },
		options: [
			{
				name: 'Apply',
				value: 'apply',
				description: 'Make a requested change at the prices it showed',
				action: 'Apply a reservation change',
			},
			{
				name: 'Discard',
				value: 'discard',
				description: 'Drop a requested change',
				action: 'Discard a reservation change',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get a requested change',
				action: 'Get a reservation change',
			},
			{
				name: 'Request',
				value: 'request',
				description:
					'See what a change costs. Nothing is changed until you apply it, within 15 minutes.',
				action: 'Request a reservation change',
			},
		],
		default: 'request',
	},
	reservationField(R, ['apply', 'discard', 'get', 'request']),
	{
		displayName: 'Change ID',
		name: 'changeId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: show(R, ['apply', 'discard', 'get']),
		description: 'The ID that Request returned',
	},
	{
		displayName: 'Choices (JSON)',
		name: 'choices',
		type: 'json',
		default: '{}',
		required: true,
		displayOptions: show(R, ['apply']),
		description:
			'One option for every section that Request returned, for example {"rm": "rm.free"}. Use {} when it returned no sections.',
	},
	{
		displayName: 'Change',
		name: 'kind',
		type: 'options',
		options: [
			{ name: 'Cancel', value: 'cancel', description: 'Cancel the reservation' },
			{ name: 'Dates or Room', value: 'stay', description: 'Other dates, another room, or both' },
			{
				name: 'Early Departure',
				value: 'departure',
				description: 'A guest in the house leaves early. Applying it also checks the guest out.',
			},
			{ name: 'No-Show', value: 'no_show', description: 'The guest never came' },
			{ name: 'Party', value: 'occupancy', description: 'Other number of adults or children' },
			{ name: 'Rate Plan', value: 'rate_plan', description: 'The whole stay on another plan' },
			{
				name: 'Reinstate',
				value: 'reinstate',
				description: 'Bring back a cancelled or no-show reservation',
			},
			{
				name: 'Split Into Rooms',
				value: 'split',
				description: 'A stay in an apartment becomes one reservation per room',
			},
			{ name: 'Swap Rooms', value: 'swap', description: 'Two reservations exchange rooms' },
		],
		default: 'stay',
		displayOptions: show(R, REQUEST),
	},
	{
		displayName: 'New Stay',
		name: 'stayFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show(R, REQUEST, { kind: ['stay'] }),
		description: 'At least one of the dates or the room',
		options: [
			dayField('Check-In', 'checkIn', 'The new arrival day'),
			dayField('Check-Out', 'checkOut', CHECK_OUT_HINT),
			unitOption,
		],
	},
	{
		displayName: 'Adults',
		name: 'adults',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 2,
		required: true,
		displayOptions: show(R, REQUEST, { kind: ['occupancy'] }),
	},
	{ ...childAgesField, displayOptions: show(R, REQUEST, { kind: ['occupancy'] }) },
	locator({
		displayName: 'Rate Plan',
		name: 'ratePlanId',
		search: 'searchRatePlans',
		displayOptions: show(R, REQUEST, { kind: ['rate_plan'] }),
		description: 'The new rate plan',
	}),
	locator({
		displayName: 'Other Reservation',
		name: 'peerReservationId',
		search: 'searchReservations',
		displayOptions: show(R, REQUEST, { kind: ['swap'] }),
		description: 'The reservation to exchange rooms with',
	}),
	{
		displayName: 'Rooms (JSON)',
		name: 'rooms',
		type: 'json',
		default:
			'[\n  { "unitId": "", "adults": 2, "children": 0 },\n  { "unitId": "", "adults": 2, "children": 0 }\n]',
		required: true,
		displayOptions: show(R, REQUEST, { kind: ['split'] }),
		description:
			'Every room of the apartment once. The first one keeps the reservation number and the folio.',
	},
	{
		displayName: 'Block the Shared Space',
		name: 'holdLounge',
		type: 'boolean',
		default: false,
		displayOptions: show(R, REQUEST, { kind: ['split'] }),
		description: 'Whether to block the shared space of the apartment for the stay',
	},
	{
		displayName: 'Options',
		name: 'departureOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show(R, REQUEST, { kind: ['departure'] }),
		options: [dayField('Check-Out', 'checkOut', 'The new departure day. Today when left out.')],
	},
	{
		...reasonOption,
		displayOptions: show(R, REQUEST, { kind: ['cancel', 'departure', 'no_show', 'stay'] }),
	},
];

const changePath = (call: Call, rest = ''): string =>
	`/reservations/${call.id('reservationId', 'Reservation')}/changes${rest}`;

const oneChange = (call: Call, rest = ''): string =>
	changePath(call, `/${toId(call.value('changeId'), 'Change ID')}${rest}`);

function wantedChange(call: Call): IDataObject {
	const kind = call.value('kind');
	const reason = (): string | undefined => call.value('reason').trim() || undefined;
	switch (kind) {
		case 'stay': {
			const fields = call.group('stayFields');
			return {
				kind,
				checkIn: toOptionalDay(fields.checkIn, 'Check-In'),
				checkOut: toOptionalDay(fields.checkOut, 'Check-Out'),
				unitId: fields.unitId || undefined,
				reason: reason(),
			};
		}
		case 'departure':
			return {
				kind,
				checkOut: toOptionalDay(call.group('departureOptions').checkOut, 'Check-Out'),
				reason: reason(),
			};
		case 'occupancy':
			return {
				kind,
				adults: call.value<number>('adults'),
				childAges: toAges(call.value<unknown>('childAges')),
			};
		case 'rate_plan':
			return { kind, ratePlanId: call.id('ratePlanId', 'Rate Plan') };
		case 'swap':
			return { kind, peerReservationId: call.id('peerReservationId', 'Other Reservation') };
		case 'split':
			return {
				kind,
				rooms: toJson<IDataObject[]>(
					call.value<unknown>('rooms'),
					'Rooms (JSON)',
					(list) => Array.isArray(list) && list.length > 0 && list.every(isPlainObject),
				),
				holdLounge: call.value<boolean>('holdLounge') || undefined,
			};
		case 'reinstate':
			return { kind };
		default:
			return { kind, reason: reason() };
	}
}

export const changeHandlers: Handlers = {
	// No idempotency key: a request changes nothing, and a stored answer could be an expired one
	request: async (call) =>
		await call.send('POST', changePath(call), {
			body: { propertyId: call.propertyId(), change: wantedChange(call) },
		}),
	get: async (call) =>
		await call.send('GET', oneChange(call), { qs: { propertyId: call.propertyId() } }),
	// Apply and discard are done once per change ID by the PMS itself
	apply: async (call) =>
		await call.send('POST', oneChange(call, '/apply'), {
			body: {
				propertyId: call.propertyId(),
				choices: toJson<IDataObject>(
					call.value<unknown>('choices'),
					'Choices (JSON)',
					isPlainObject,
				),
			},
		}),
	discard: async (call) =>
		await call.send('POST', oneChange(call, '/cancel'), {
			body: { propertyId: call.propertyId() },
		}),
};
