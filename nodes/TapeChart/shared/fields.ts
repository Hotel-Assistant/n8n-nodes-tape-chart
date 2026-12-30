import type { INodeProperties } from 'n8n-workflow';

type Show = { resource: string[]; operation: string[] } & Record<string, Array<string | boolean>>;

export const show = (
	resource: string,
	operation: string[],
	more: Record<string, Array<string | boolean>> = {},
): { show: Show } => ({ show: { resource: [resource], operation, ...more } });

interface LocatorOptions {
	displayName: string;
	name: string;
	search: string;
	description: string;
	required?: boolean;
	displayOptions?: INodeProperties['displayOptions'];
}

export function locator(options: LocatorOptions): INodeProperties {
	return {
		displayName: options.displayName,
		name: options.name,
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: options.required ?? true,
		displayOptions: options.displayOptions,
		description: options.description,
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: { searchListMethod: options.search, searchable: true },
			},
			{
				displayName: 'By ID',
				name: 'id',
				type: 'string',
				placeholder: '3f2b8c1e-5d47-4a90-9b6e-7c1d2e3f4a5b',
			},
		],
	};
}

export const propertyField = (
	displayOptions?: INodeProperties['displayOptions'],
): INodeProperties =>
	locator({
		displayName: 'Property',
		name: 'propertyId',
		search: 'searchProperties',
		required: false,
		displayOptions,
		description: 'The hotel. Leave empty when the connection reaches only one.',
	});

export const reservationField = (resource: string, operation: string[]): INodeProperties =>
	locator({
		displayName: 'Reservation',
		name: 'reservationId',
		search: 'searchReservations',
		displayOptions: show(resource, operation),
		description: 'The reservation. Search by booking number or guest name.',
	});

export const guestField = (
	resource: string,
	operation: string[],
	more?: Record<string, Array<string | boolean>>,
): INodeProperties =>
	locator({
		displayName: 'Guest',
		name: 'guestId',
		search: 'searchGuests',
		displayOptions: show(resource, operation, more),
		description: 'The guest profile. Type a name to search.',
	});

export const roomTypeField = (
	resource: string,
	operation: string[],
	more?: Record<string, Array<string | boolean>>,
): INodeProperties =>
	locator({
		displayName: 'Room Type',
		name: 'roomTypeId',
		search: 'searchRoomTypes',
		displayOptions: show(resource, operation, more),
		description: 'The room type',
	});

export const unitField = (
	resource: string,
	operation: string[],
	more?: Record<string, Array<string | boolean>>,
): INodeProperties =>
	locator({
		displayName: 'Room',
		name: 'unitId',
		search: 'searchUnits',
		displayOptions: show(resource, operation, more),
		description: 'The room',
	});

export const dayField = (
	displayName: string,
	name: string,
	description: string,
	displayOptions?: INodeProperties['displayOptions'],
): INodeProperties => ({
	displayName,
	name,
	type: 'dateTime',
	typeOptions: { dateOnly: true },
	default: '',
	required: displayOptions !== undefined,
	displayOptions,
	description,
});

export const CHECK_OUT_HINT = 'The departure day. Two nights from the 10th end on the 12th.';

/** Stay, room and party: the same questions for a booking and for its price. */
export const stayFields = (resource: string, operation: string[]): INodeProperties[] => [
	dayField('Check-In', 'checkIn', 'The arrival day', show(resource, operation)),
	dayField('Check-Out', 'checkOut', CHECK_OUT_HINT, show(resource, operation)),
	{
		displayName: 'Adults',
		name: 'adults',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 100 },
		default: 2,
		required: true,
		displayOptions: show(resource, operation),
		description: 'How many adults stay',
	},
];

export const roomChoiceFields = (resource: string, operation: string[]): INodeProperties[] => [
	{
		displayName: 'Book By',
		name: 'bookBy',
		type: 'options',
		options: [
			{ name: 'Room', value: 'unit', description: 'One exact room' },
			{ name: 'Room Type', value: 'roomType', description: 'The first free room of the type' },
		],
		default: 'roomType',
		displayOptions: show(resource, operation),
		description: 'Whether the PMS picks the room or you do',
	},
	roomTypeField(resource, operation, { bookBy: ['roomType'] }),
	unitField(resource, operation, { bookBy: ['unit'] }),
];

export const childAgesField: INodeProperties = {
	displayName: 'Child Ages',
	name: 'childAges',
	type: 'string',
	default: '',
	placeholder: '6, 9',
	description: 'One age per child, separated by commas',
};

export const ratePlanOption: INodeProperties = {
	displayName: 'Rate Plan Name or ID',
	name: 'ratePlanId',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getRatePlans', loadOptionsDependsOn: ['propertyId.value'] },
	default: '',
	description:
		'Left out, the first plan of the front desk is used. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
};

export const roomTypeOption: INodeProperties = {
	displayName: 'Room Type Name or ID',
	name: 'roomTypeId',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getRoomTypes', loadOptionsDependsOn: ['propertyId.value'] },
	default: '',
	description:
		'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
};

export const unitOption: INodeProperties = {
	displayName: 'Room Name or ID',
	name: 'unitId',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getUnits', loadOptionsDependsOn: ['propertyId.value'] },
	default: '',
	description:
		'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
};

export const reasonOption: INodeProperties = {
	displayName: 'Reason',
	name: 'reason',
	type: 'string',
	default: '',
	description: 'Why, in words that stay in the history of the booking. At most 500 characters.',
};

export const returnAllFields = (resource: string, operation: string[]): INodeProperties[] => [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		displayOptions: show(resource, operation),
		description: 'Whether to return all results or only up to a given limit',
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		displayOptions: show(resource, operation, { returnAll: [false] }),
		description: 'Max number of results to return',
	},
];

export const SOURCES = [
	{ name: 'Airbnb', value: 'airbnb' },
	{ name: 'API', value: 'api' },
	{ name: 'Booking.com', value: 'booking_com' },
	{ name: 'Direct', value: 'direct' },
	{ name: 'Email', value: 'email' },
	{ name: 'Import', value: 'import' },
	{ name: 'Other', value: 'other' },
	{ name: 'Phone', value: 'phone' },
	{ name: 'Walk-In', value: 'walk_in' },
];
