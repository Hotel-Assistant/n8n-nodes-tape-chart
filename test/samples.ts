import type { IDataObject } from 'n8n-workflow';

import { ID } from './harness';

const propertyId = ID.property;
const reservationId = ID.reservation;
const stay = { checkIn: '2030-05-10', checkOut: '2030-05-12T00:00:00', adults: 2 };
const person = { firstName: 'Test', lastName: 'Guest', email: 'guest@example.com' };

/** One filled-in example of every operation, some in two shapes. */
export const samples: Array<[key: string, parameters: IDataObject]> = [
	[
		'reservation:getAll',
		{
			propertyId,
			returnAll: true,
			filters: {
				dateFilter: 'modified',
				from: '2030-05-10T08:00:00+02:00',
				stayStates: ['upcoming', 'in_house'],
				owing: true,
			},
		},
	],
	['reservation:getAll', { propertyId, view: 'arrivals_today', limit: 10 }],
	['reservation:get', { propertyId, reservationId }],
	['reservation:getByNumber', { propertyId, number: '#123-456-789' }],
	['reservation:getGuests', { propertyId, reservationId }],
	['reservation:getHistory', { propertyId, reservationId }],
	[
		'reservation:create',
		{
			propertyId,
			roomTypeId: ID.other,
			...stay,
			...person,
			additionalFields: {
				childAges: '6, 9',
				source: 'direct',
				ratePlanId: ID.other,
				notes: 'Late',
				checkInTime: '15:30',
				externalReference: 'T-1',
				quoteId: ID.other,
			},
		},
	],
	[
		'reservation:create',
		{ bookBy: 'unit', unitId: ID.other, ...stay, guestIs: 'profile', guestId: ID.other },
	],
	[
		'reservation:createMany',
		{
			propertyId,
			groupName: 'Team',
			reservationsJson: [
				{
					roomTypeId: ID.other,
					checkIn: '2030-05-10',
					checkOut: '2030-05-12',
					adults: 2,
					guest: person,
				},
			],
		},
	],
	[
		'reservation:update',
		{
			propertyId,
			reservationId,
			updateFields: { checkOut: '2030-05-13', childAges: '', notes: '' },
		},
	],
	[
		'reservation:addService',
		{
			propertyId,
			reservationId,
			serviceId: ID.other,
			serviceOptions: { dates: '2030-05-10, 2030-05-11', qty: 2 },
		},
	],
	['reservation:removeService', { propertyId, reservationId, serviceId: ID.other }],
	['reservation:checkIn', { propertyId, reservationId, deskOptions: { acknowledgeFlag: true } }],
	[
		'reservation:checkOut',
		{
			propertyId,
			reservationId,
			deskOptions: { allowUnsettledBalance: true, reason: 'Company pays' },
		},
	],
	[
		'reservation:cancel',
		{ propertyId, reservationId, penalty: 'none', endOptions: { reason: 'Test' } },
	],
	['reservation:cancel', { propertyId, reservationId, penalty: 'amount', penaltyAmount: 20 }],
	['reservation:noShow', { propertyId, reservationId }],
	['reservation:appendNote', { propertyId, reservationId, text: 'Arrives late' }],
	['quote:price', { propertyId, roomTypeId: ID.other, ...stay }],
	[
		'quote:booking',
		{ propertyId, bookBy: 'unit', unitId: ID.other, ...stay, additionalFields: { childAges: '3' } },
	],
	[
		'reservationChange:request',
		{
			propertyId,
			reservationId,
			kind: 'stay',
			stayFields: { checkOut: '2030-05-14' },
			reason: 'Asked',
		},
	],
	['reservationChange:request', { propertyId, reservationId, kind: 'cancel' }],
	['reservationChange:request', { propertyId, reservationId, kind: 'no_show' }],
	[
		'reservationChange:request',
		{ propertyId, reservationId, kind: 'departure', departureOptions: { checkOut: '2030-05-11' } },
	],
	[
		'reservationChange:request',
		{ propertyId, reservationId, kind: 'occupancy', adults: 1, childAges: '4' },
	],
	[
		'reservationChange:request',
		{ propertyId, reservationId, kind: 'rate_plan', ratePlanId: ID.other },
	],
	[
		'reservationChange:request',
		{ propertyId, reservationId, kind: 'swap', peerReservationId: ID.other },
	],
	['reservationChange:request', { propertyId, reservationId, kind: 'reinstate' }],
	[
		'reservationChange:request',
		{
			propertyId,
			reservationId,
			kind: 'split',
			rooms: [
				{ unitId: ID.other, adults: 2, children: 0 },
				{ unitId: ID.event, adults: 1, children: 0 },
			],
			holdLounge: true,
		},
	],
	['reservationChange:get', { propertyId, reservationId, changeId: ID.other }],
	[
		'reservationChange:apply',
		{ propertyId, reservationId, changeId: ID.other, choices: '{"rm":"rm.free"}' },
	],
	['reservationChange:discard', { propertyId, reservationId, changeId: ID.other }],
	['folio:get', { propertyId, reservationId }],
	[
		'folio:recordPayment',
		{ propertyId, reservationId, amount: 50.5, currency: 'eur', note: 'Wire' },
	],
	['availability:get', { propertyId, from: '2030-05-10', to: '2030-05-20' }],
	[
		'block:getAll',
		{ propertyId, from: '2030-05-10', to: '2030-05-20', filters: { includeArchived: true } },
	],
	['block:get', { propertyId, blockId: ID.other }],
	[
		'block:create',
		{ propertyId, unitId: ID.other, from: '2030-05-10', to: '2030-05-11', reason: 'Leak' },
	],
	['block:archive', { propertyId, blockId: ID.other }],
	['guest:getAll', { q: 'Test' }],
	['guest:get', { guestId: ID.other }],
	[
		'guest:create',
		{ firstName: 'Test', additionalFields: { lastName: 'Guest', fields: '{"car":"X"}' } },
	],
	['guest:update', { guestId: ID.other, updateFields: { phone: '', email: 'guest@example.com' } }],
	[
		'guest:recordEvent',
		{
			propertyId,
			guestIs: 'email',
			email: 'guest@example.com',
			eventName: 'review_left',
			eventOptions: { payload: '{"stars":5}' },
		},
	],
	['guest:recordEvent', { propertyId, guestId: ID.other, eventName: 'review_left' }],
	['property:getAll', {}],
	['property:getRoomTypes', { propertyId }],
	['property:getUnits', { propertyId, filters: { roomTypeId: ID.other } }],
	['property:getServices', { propertyId, includeArchived: true }],
	['property:getSetup', { propertyId }],
	['message:sendTemplate', { propertyId, reservationId, templateId: ID.other }],
	[
		'staff:notify',
		{
			propertyId,
			recipient: 'role',
			recipientRoleId: 'front_desk',
			title: 'Late cancellation',
			text: 'Room 12',
			aboutReservationId: reservationId,
		},
	],
	[
		'staff:notify',
		{
			propertyId,
			recipient: 'person',
			recipientUserId: ID.other,
			title: 'Transfer',
			text: 'Confirmed',
		},
	],
	['staff:notify', { propertyId, recipient: 'everyone', title: 'Fire drill', text: 'At 11:00' }],
];

export const parametersOf = (key: string, parameters: IDataObject): IDataObject => {
	const [resource, operation] = key.split(':');
	return { resource, operation, ...parameters };
};
