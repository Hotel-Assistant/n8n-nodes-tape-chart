import type { IDataObject, INodeProperties } from 'n8n-workflow';

import type { Call, Handlers } from '../shared/call';
import {
	CHECK_OUT_HINT,
	SOURCES,
	childAgesField,
	dayField,
	guestField,
	locator,
	ratePlanOption,
	reasonOption,
	reservationField,
	returnAllFields,
	roomChoiceFields,
	roomTypeOption,
	show,
	stayFields,
	unitOption,
} from '../shared/fields';
import { noteRequest } from '../shared/newer';
import {
	isPlainObject,
	toAges,
	toBookingNumber,
	toDay,
	toDayOrMoment,
	toDays,
	toJson,
	toOptionalDay,
} from '../shared/values';

const R = 'reservation';

export const reservationProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [R] } },
		options: [
			{
				name: 'Add Service',
				value: 'addService',
				description: 'Add a service, for example breakfast, to a reservation',
				action: 'Add a service to a reservation',
			},
			{
				name: 'Append Note',
				value: 'appendNote',
				description: 'Add a line to the staff notes without touching what is there',
				action: 'Append a note to a reservation',
			},
			{
				name: 'Cancel',
				value: 'cancel',
				description: 'Cancel a reservation',
				action: 'Cancel a reservation',
			},
			{
				name: 'Check In',
				value: 'checkIn',
				description: 'Check a guest in',
				action: 'Check in a reservation',
			},
			{
				name: 'Check Out',
				value: 'checkOut',
				description: 'Check a guest out',
				action: 'Check out a reservation',
			},
			{
				name: 'Create',
				value: 'create',
				description: 'Book one stay',
				action: 'Create a reservation',
			},
			{
				name: 'Create Many',
				value: 'createMany',
				description: 'Book up to 20 stays, all or none',
				action: 'Create many reservations',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get a reservation by its ID',
				action: 'Get a reservation',
			},
			{
				name: 'Get by Number',
				value: 'getByNumber',
				description: 'Get a reservation by the number staff and guests use',
				action: 'Get a reservation by number',
			},
			{
				name: 'Get Guests',
				value: 'getGuests',
				description: 'Get the people staying',
				action: 'Get the guests of a reservation',
			},
			{
				name: 'Get History',
				value: 'getHistory',
				description: 'Get who changed what and when',
				action: 'Get the history of a reservation',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get many reservations',
				action: 'Get many reservations',
			},
			{
				name: 'No-Show',
				value: 'noShow',
				description: 'Record that the guest never came',
				action: 'Mark a reservation as no show',
			},
			{
				name: 'Remove Service',
				value: 'removeService',
				description: 'Take a service off a reservation',
				action: 'Remove a service from a reservation',
			},
			{
				name: 'Update',
				value: 'update',
				description: 'Change dates, room, party or notes in one step',
				action: 'Update a reservation',
			},
		],
		default: 'getAll',
	},
	reservationField(R, [
		'addService',
		'appendNote',
		'cancel',
		'checkIn',
		'checkOut',
		'get',
		'getGuests',
		'getHistory',
		'noShow',
		'removeService',
		'update',
	]),

	{
		displayName: 'Booking Number',
		name: 'number',
		type: 'string',
		default: '',
		required: true,
		placeholder: '123-456-789',
		displayOptions: show(R, ['getByNumber']),
		description: 'The number staff and guests quote. Dashes and spaces are ignored.',
	},

	// Get Many
	{
		displayName: 'View',
		name: 'view',
		type: 'options',
		options: [
			{ name: 'Arrivals Today', value: 'arrivals_today', description: 'Booked and arriving today' },
			{ name: 'By Filters', value: 'filters', description: 'Whatever the filters below say' },
			{
				name: 'Departures Today',
				value: 'departures_today',
				description: 'In the house and leaving today',
			},
			{ name: 'In House', value: 'in_house', description: 'Everyone checked in now' },
		],
		default: 'filters',
		displayOptions: show(R, ['getAll']),
		description: 'A front desk list, counted on the day of the hotel, or your own filters',
	},
	...returnAllFields(R, ['getAll']),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show(R, ['getAll']),
		options: [
			{
				displayName: 'Date Filter',
				name: 'dateFilter',
				type: 'options',
				options: [
					{ name: 'Arrival', value: 'arrival' },
					{ name: 'Cancelled', value: 'cancelled' },
					{ name: 'Created', value: 'created' },
					{ name: 'Departure', value: 'departure' },
					{ name: 'Modified', value: 'modified' },
					{ name: 'Stay', value: 'stay' },
				],
				default: 'arrival',
				description: 'What From and To are compared with',
			},
			{
				displayName: 'From',
				name: 'from',
				type: 'string',
				default: '',
				placeholder: '2026-10-10',
				description:
					'First day, as YYYY-MM-DD. For Created, Modified and Cancelled also a time with an offset, for example 2026-10-10T08:00:00+02:00.',
			},
			{
				displayName: 'Group ID',
				name: 'groupId',
				type: 'string',
				default: '',
				description: 'Only the reservations of this group',
			},
			{
				displayName: 'Only With Debt',
				name: 'owing',
				type: 'boolean',
				default: false,
				description: 'Whether to return only reservations that still owe money',
			},
			roomTypeOption,
			{
				displayName: 'Search',
				name: 'q',
				type: 'string',
				default: '',
				description: 'The beginning of a booking number, or a guest name',
			},
			{
				displayName: 'Source',
				name: 'source',
				type: 'options',
				options: [...SOURCES, { name: 'Website', value: 'website' }],
				default: 'website',
			},
			{
				displayName: 'States',
				name: 'stayStates',
				type: 'multiOptions',
				options: [
					{ name: 'Awaiting Payment', value: 'awaiting_payment' },
					{ name: 'Cancelled', value: 'cancelled' },
					{ name: 'Completed', value: 'completed' },
					{ name: 'In House', value: 'in_house' },
					{ name: 'Needs Attention', value: 'attention' },
					{ name: 'No-Show', value: 'no_show' },
					{ name: 'Upcoming', value: 'upcoming' },
				],
				default: [],
			},
			{
				displayName: 'To',
				name: 'to',
				type: 'string',
				default: '',
				placeholder: '2026-10-17',
				description: 'The day after the last one, as YYYY-MM-DD, or a time with an offset',
			},
			unitOption,
		],
	},

	// Create
	...roomChoiceFields(R, ['create']),
	...stayFields(R, ['create']),
	{
		displayName: 'Guest Is',
		name: 'guestIs',
		type: 'options',
		options: [
			{
				name: 'By Name and Contact',
				value: 'details',
				description:
					'A profile with the same name and contact is used, otherwise a new one is made',
			},
			{ name: 'Existing Profile', value: 'profile' },
		],
		default: 'details',
		displayOptions: show(R, ['create']),
	},
	guestField(R, ['create'], { guestIs: ['profile'] }),
	{
		displayName: 'First Name',
		name: 'firstName',
		type: 'string',
		default: '',
		required: true,
		displayOptions: show(R, ['create'], { guestIs: ['details'] }),
	},
	{
		displayName: 'Last Name',
		name: 'lastName',
		type: 'string',
		default: '',
		required: true,
		displayOptions: show(R, ['create'], { guestIs: ['details'] }),
	},
	{
		displayName: 'Email',
		name: 'email',
		type: 'string',
		placeholder: 'name@email.com',
		default: '',
		displayOptions: show(R, ['create'], { guestIs: ['details'] }),
		description: 'An email or a phone is needed',
	},
	{
		displayName: 'Phone',
		name: 'phone',
		type: 'string',
		default: '',
		placeholder: '+359888123456',
		displayOptions: show(R, ['create'], { guestIs: ['details'] }),
		description: 'An email or a phone is needed',
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show(R, ['create']),
		options: [
			{
				displayName: 'Arrival Time',
				name: 'checkInTime',
				type: 'string',
				default: '',
				placeholder: '15:30',
			},
			childAgesField,
			{
				displayName: 'Departure Time',
				name: 'checkOutTime',
				type: 'string',
				default: '',
				placeholder: '10:00',
			},
			{
				displayName: 'External Reference',
				name: 'externalReference',
				type: 'string',
				default: '',
				description: 'Your own ID of the booking. The PMS refuses the same one twice for a source.',
			},
			{
				displayName: 'Group ID',
				name: 'groupId',
				type: 'string',
				default: '',
				description: 'Put the booking into this group',
			},
			{
				displayName: 'Manual Price',
				name: 'manualPrice',
				type: 'number',
				typeOptions: { minValue: 0, numberPrecision: 2 },
				default: 0,
				description:
					'Your own price for the stay instead of the rate plan. Needs a separate right in the PMS.',
			},
			{
				displayName: 'Notes',
				name: 'notes',
				type: 'string',
				typeOptions: { rows: 3 },
				default: '',
				description: 'Seen by staff only',
			},
			{
				displayName: 'Quote ID',
				name: 'quoteId',
				type: 'string',
				default: '',
				description:
					'From Quote > Booking. The price of the quote is taken, if it is not older than 15 minutes.',
			},
			ratePlanOption,
			{
				displayName: 'Record a Past Stay',
				name: 'recordPastStay',
				type: 'boolean',
				default: false,
				description: 'Whether an arrival before today is meant. Needs a separate right in the PMS.',
			},
			{ displayName: 'Source', name: 'source', type: 'options', options: SOURCES, default: 'api' },
		],
	},

	// Create Many
	{
		displayName: 'Reservations (JSON)',
		name: 'reservationsJson',
		type: 'json',
		typeOptions: { rows: 8 },
		default:
			'[\n  {\n    "roomTypeId": "",\n    "checkIn": "2026-10-10",\n    "checkOut": "2026-10-12",\n    "adults": 2,\n    "guest": { "firstName": "", "lastName": "", "email": "" }\n  }\n]',
		required: true,
		displayOptions: show(R, ['createMany']),
		description: 'A list of 1 to 20 bookings. If one is refused, none is made.',
	},
	{
		displayName: 'Group Name',
		name: 'groupName',
		type: 'string',
		default: '',
		displayOptions: show(R, ['createMany']),
		description: 'Fill in to put them all into a new group with this name',
	},

	// Update
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show(R, ['update']),
		description:
			'New nights are priced at the rates of today. To see prices first, use Reservation Change.',
		options: [
			{
				displayName: 'Adults',
				name: 'adults',
				type: 'number',
				typeOptions: { minValue: 1 },
				default: 2,
			},
			dayField('Check-In', 'checkIn', 'The new arrival day'),
			dayField('Check-Out', 'checkOut', CHECK_OUT_HINT),
			childAgesField,
			{ displayName: 'External Reference', name: 'externalReference', type: 'string', default: '' },
			{
				displayName: 'Notes',
				name: 'notes',
				type: 'string',
				typeOptions: { rows: 3 },
				default: '',
				description: 'Replaces all staff notes. To add a line use Append Note.',
			},
			unitOption,
		],
	},

	// Services
	locator({
		displayName: 'Service',
		name: 'serviceId',
		search: 'searchServices',
		displayOptions: show(R, ['addService', 'removeService']),
		description: 'The service',
	}),
	{
		displayName: 'Options',
		name: 'serviceOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show(R, ['addService']),
		description: 'With no options the service covers the whole stay and everyone',
		options: [
			{
				displayName: 'Adults',
				name: 'adults',
				type: 'number',
				typeOptions: { minValue: 0 },
				default: 1,
			},
			childAgesField,
			{
				displayName: 'Dates',
				name: 'dates',
				type: 'string',
				default: '',
				placeholder: '2026-10-10, 2026-10-11',
				description: 'Only on these days, separated by commas',
			},
			{
				displayName: 'Quantity',
				name: 'qty',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 99 },
				default: 1,
			},
		],
	},

	// Cancel, No-Show
	{
		displayName: 'Penalty',
		name: 'penalty',
		type: 'options',
		options: [
			{
				name: 'As the Terms Say',
				value: 'policy',
				description: 'The PMS charges what the booking terms say, or nothing',
			},
			{
				name: 'None',
				value: 'none',
				description: 'Free of charge. Where the terms charge, a reason is required.',
			},
			{ name: 'Own Amount', value: 'amount', description: 'Needs a separate right in the PMS' },
		],
		default: 'policy',
		displayOptions: show(R, ['cancel', 'noShow']),
	},
	{
		displayName: 'Penalty Amount',
		name: 'penaltyAmount',
		type: 'number',
		typeOptions: { minValue: 0, numberPrecision: 2 },
		default: 0,
		required: true,
		displayOptions: show(R, ['cancel', 'noShow'], { penalty: ['amount'] }),
		description: 'In the currency of the booking',
	},
	{
		displayName: 'Options',
		name: 'endOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show(R, ['cancel', 'noShow']),
		options: [reasonOption],
	},

	// Check In, Check Out
	{
		displayName: 'Options',
		name: 'deskOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show(R, ['checkIn', 'checkOut']),
		options: [
			{
				displayName: 'Allow Do-Not-Rent Guest',
				name: 'acknowledgeFlag',
				type: 'boolean',
				default: false,
				description: 'Whether to go on although the guest is flagged',
			},
			{
				displayName: 'Allow Incomplete Registration',
				name: 'acknowledgeIncompleteRegistration',
				type: 'boolean',
				default: false,
				description:
					'Whether to go on although a document, a birth date or a nationality is missing',
			},
			{
				displayName: 'Allow Unpaid Balance',
				name: 'allowUnsettledBalance',
				type: 'boolean',
				default: false,
				description: 'Whether to check out although money is owed. The debt stays on the booking.',
			},
			reasonOption,
		],
	},

	// Append Note
	{
		displayName: 'Note',
		name: 'text',
		type: 'string',
		typeOptions: { rows: 3 },
		default: '',
		required: true,
		displayOptions: show(R, ['appendNote']),
		description: 'Seen by staff only. At most 1000 characters. Needs a newer PMS version.',
	},
];

const reservationPath = (call: Call, rest = ''): string =>
	`/reservations/${call.id('reservationId', 'Reservation')}${rest}`;

/** Exactly one of the two goes to the PMS: the one chosen in Book By. */
export function roomChoice(call: Call): IDataObject {
	return call.value('bookBy') === 'unit'
		? { unitId: call.id('unitId', 'Room') }
		: { roomTypeId: call.id('roomTypeId', 'Room Type') };
}

export function stay(call: Call): IDataObject {
	return {
		checkIn: toDay(call.value<unknown>('checkIn'), 'Check-In'),
		checkOut: toDay(call.value<unknown>('checkOut'), 'Check-Out'),
		adults: call.value<number>('adults'),
	};
}

/** `childAges` is sent only when the field was added: on a change, empty means "no children". */
export function agesIn(group: IDataObject): IDataObject {
	return 'childAges' in group ? { childAges: toAges(group.childAges) } : {};
}

const ending =
	(action: 'cancel' | 'no-show') =>
	async (call: Call): Promise<IDataObject> => {
		const penalty = call.value('penalty');
		return await call.send('POST', reservationPath(call, `/${action}`), {
			key: 'auto',
			body: {
				propertyId: call.propertyId(),
				penalty: penalty === 'amount' ? { amount: call.value<number>('penaltyAmount') } : penalty,
				reason: call.group('endOptions').reason,
			},
		});
	};

const deskMove =
	(action: 'check-in' | 'check-out') =>
	async (call: Call): Promise<IDataObject> =>
		await call.send('POST', reservationPath(call, `/${action}`), {
			key: 'auto',
			body: { propertyId: call.propertyId(), ...call.group('deskOptions') },
		});

export const reservationHandlers: Handlers = {
	getAll: async (call) => {
		const view = call.value('view');
		const { owing, ...filters } = call.group('filters');
		return await call.pages('/reservations', {
			...filters,
			propertyId: call.propertyId(),
			view: view === 'filters' ? undefined : view,
			balance: owing ? 'owing' : undefined,
			from: toDayOrMoment(filters.from, 'From'),
			to: toDayOrMoment(filters.to, 'To'),
		});
	},
	get: async (call) =>
		await call.send('GET', reservationPath(call), { qs: { propertyId: call.propertyId() } }),
	getByNumber: async (call) =>
		await call.send('GET', `/reservations/by-number/${toBookingNumber(call.value('number'))}`, {
			qs: { propertyId: call.propertyId() },
		}),
	getGuests: async (call) =>
		await call.list(reservationPath(call, '/guests'), { propertyId: call.propertyId() }),
	getHistory: async (call) =>
		await call.list(reservationPath(call, '/history'), { propertyId: call.propertyId() }),
	create: async (call) => {
		const more = call.group('additionalFields');
		return await call.send('POST', '/reservations', {
			key: 'required',
			body: {
				...more,
				...agesIn(more),
				propertyId: call.propertyId(),
				...roomChoice(call),
				...stay(call),
				guest:
					call.value('guestIs') === 'profile'
						? { guestId: call.id('guestId', 'Guest') }
						: {
								firstName: call.value('firstName'),
								lastName: call.value('lastName'),
								email: call.value('email') || undefined,
								phone: call.value('phone') || undefined,
							},
			},
		});
	},
	createMany: async (call) => {
		const name = call.value('groupName').trim();
		const answer = await call.send('POST', '/reservations/batch', {
			key: 'required',
			body: {
				propertyId: call.propertyId(),
				items: toJson<IDataObject[]>(
					call.value<unknown>('reservationsJson'),
					'Reservations (JSON)',
					(list) =>
						Array.isArray(list) &&
						list.length >= 1 &&
						list.length <= 20 &&
						list.every(isPlainObject),
				),
				group: name ? { name } : undefined,
			},
		});
		return answer.items as IDataObject[];
	},
	update: async (call) => {
		const fields = call.group('updateFields');
		if (Object.keys(fields).length === 0) throw new Error('Add at least one field to change');
		return await call.send('PATCH', reservationPath(call), {
			key: 'auto',
			body: {
				...fields,
				...agesIn(fields),
				// an emptied Notes field clears the notes
				...(fields.notes === '' ? { notes: null } : {}),
				checkIn: toOptionalDay(fields.checkIn, 'Check-In'),
				checkOut: toOptionalDay(fields.checkOut, 'Check-Out'),
				propertyId: call.propertyId(),
			},
		});
	},
	addService: async (call) => {
		const more = call.group('serviceOptions');
		const dates = toDays(more.dates, 'Dates');
		return await call.send('POST', reservationPath(call, '/services'), {
			key: 'auto',
			body: {
				...more,
				...agesIn(more),
				dates: dates.length > 0 ? dates : undefined,
				propertyId: call.propertyId(),
				serviceId: call.id('serviceId', 'Service'),
			},
		});
	},
	removeService: async (call) =>
		await call.send(
			'DELETE',
			reservationPath(call, `/services/${call.id('serviceId', 'Service')}`),
			{
				qs: { propertyId: call.propertyId() },
			},
		),
	cancel: ending('cancel'),
	noShow: ending('no-show'),
	checkIn: deskMove('check-in'),
	checkOut: deskMove('check-out'),
	appendNote: async (call) =>
		await call.sendNewer(
			noteRequest(call.id('reservationId', 'Reservation'), call.propertyId(), call.value('text')),
			'required',
		),
};
