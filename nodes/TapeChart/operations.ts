import type { INodeProperties } from 'n8n-workflow';

import { changeHandlers, changeProperties } from './resources/change';
import { folioHandlers, folioProperties } from './resources/folio';
import { guestHandlers, guestProperties } from './resources/guest';
import {
	messageHandlers,
	messageProperties,
	staffHandlers,
	staffProperties,
} from './resources/messages';
import { propertyHandlers, propertyProperties } from './resources/property';
import { quoteHandlers, quoteProperties } from './resources/quote';
import { reservationHandlers, reservationProperties } from './resources/reservation';
import {
	availabilityHandlers,
	availabilityProperties,
	blockHandlers,
	blockProperties,
} from './resources/rooms';
import type { Handlers } from './shared/call';
import { propertyField, show } from './shared/fields';
import { idempotencyField } from './shared/idempotency';

export const handlers: Record<string, Handlers> = {
	availability: availabilityHandlers,
	block: blockHandlers,
	folio: folioHandlers,
	guest: guestHandlers,
	message: messageHandlers,
	property: propertyHandlers,
	quote: quoteHandlers,
	reservation: reservationHandlers,
	reservationChange: changeHandlers,
	staff: staffHandlers,
};

const resourceField: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	options: [
		{ name: 'Availability', value: 'availability' },
		{ name: 'Block', value: 'block' },
		{ name: 'Folio', value: 'folio' },
		{ name: 'Guest', value: 'guest' },
		{ name: 'Message', value: 'message' },
		{ name: 'Property', value: 'property' },
		{ name: 'Quote', value: 'quote' },
		{ name: 'Reservation', value: 'reservation' },
		{ name: 'Reservation Change', value: 'reservationChange' },
		{ name: 'Staff', value: 'staff' },
	],
	default: 'reservation',
};

/** Guest profiles belong to the whole organization; everything else happens in one property. */
const propertyFields: INodeProperties[] = [
	propertyField({
		show: {
			resource: [
				'availability',
				'block',
				'folio',
				'message',
				'quote',
				'reservation',
				'reservationChange',
				'staff',
			],
		},
	}),
	propertyField(show('guest', ['recordEvent'])),
	propertyField(show('property', ['getRoomTypes', 'getServices', 'getSetup', 'getUnits'])),
];

const keyFields: INodeProperties[] = [
	idempotencyField('reservation', ['appendNote', 'create', 'createMany'], 'required'),
	idempotencyField(
		'reservation',
		['addService', 'cancel', 'checkIn', 'checkOut', 'noShow', 'update'],
		'auto',
	),
	idempotencyField('folio', ['recordPayment'], 'required'),
	idempotencyField('block', ['create'], 'required'),
	idempotencyField('guest', ['create'], 'required'),
	idempotencyField('guest', ['update'], 'auto'),
	idempotencyField('guest', ['recordEvent'], 'event'),
	idempotencyField('message', ['sendTemplate'], 'required'),
	idempotencyField('staff', ['notify'], 'required'),
];

const operationFields = [
	reservationProperties,
	quoteProperties,
	changeProperties,
	folioProperties,
	availabilityProperties,
	blockProperties,
	guestProperties,
	propertyProperties,
	messageProperties,
	staffProperties,
];

// Resource, operation, property, then what the operation asks, then the key
export const properties: INodeProperties[] = [
	resourceField,
	...operationFields.flatMap((fields) => fields.filter((field) => field.name === 'operation')),
	...propertyFields,
	...operationFields.flatMap((fields) => fields.filter((field) => field.name !== 'operation')),
	...keyFields,
];
