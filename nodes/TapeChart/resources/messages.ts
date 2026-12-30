import type { INodeProperties } from 'n8n-workflow';

import type { Call, Handlers } from '../shared/call';
import { locator, reservationField, show } from '../shared/fields';
import { notificationRequest, templateRequest, type Recipient } from '../shared/newer';
import { toId, toOptionalId } from '../shared/values';

export const messageProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['message'] } },
		options: [
			{
				name: 'Send Template',
				value: 'sendTemplate',
				description:
					'Send a message template of the PMS to the guest of a reservation. Needs a newer PMS version.',
				action: 'Send a template to a guest',
			},
		],
		default: 'sendTemplate',
	},
	reservationField('message', ['sendTemplate']),
	locator({
		displayName: 'Template',
		name: 'templateId',
		search: 'searchTemplates',
		displayOptions: show('message', ['sendTemplate']),
		description: 'The template. Marketing templates cannot be sent this way.',
	}),
	{
		displayName: 'Send a Copy',
		name: 'sendCopy',
		type: 'boolean',
		default: false,
		displayOptions: show('message', ['sendTemplate']),
		description: 'Whether the hotel gets a copy of the message',
	},
];

export const messageHandlers: Handlers = {
	sendTemplate: async (call) =>
		await call.sendNewer(
			templateRequest(
				call.id('reservationId', 'Reservation'),
				call.propertyId(),
				call.id('templateId', 'Template'),
				call.value<boolean>('sendCopy'),
			),
			'required',
		),
};

export const staffProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['staff'] } },
		options: [
			{
				name: 'Notify',
				value: 'notify',
				description: 'Show a notification to the staff inside the PMS. Needs a newer PMS version.',
				action: 'Notify the staff',
			},
		],
		default: 'notify',
	},
	{
		displayName: 'Send To',
		name: 'recipient',
		type: 'options',
		options: [
			{ name: 'Everyone', value: 'everyone', description: 'Everyone who works in the property' },
			{ name: 'Person', value: 'person', description: 'One person' },
			{ name: 'Role', value: 'role', description: 'Everyone with this role in the property' },
		],
		default: 'role',
		required: true,
		displayOptions: show('staff', ['notify']),
		description: 'Who gets the notification',
	},
	{
		displayName: 'Role ID',
		name: 'recipientRoleId',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'front_desk',
		displayOptions: show('staff', ['notify'], { recipient: ['role'] }),
	},
	{
		displayName: 'Person ID',
		name: 'recipientUserId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: show('staff', ['notify'], { recipient: ['person'] }),
	},
	{
		displayName: 'Title',
		name: 'title',
		type: 'string',
		default: '',
		required: true,
		displayOptions: show('staff', ['notify']),
		description: 'At most 80 characters',
	},
	{
		displayName: 'Text',
		name: 'text',
		type: 'string',
		typeOptions: { rows: 3 },
		default: '',
		required: true,
		displayOptions: show('staff', ['notify']),
		description: 'Plain text, at most 300 characters',
	},
	{
		displayName: 'Reservation ID',
		name: 'aboutReservationId',
		type: 'string',
		default: '',
		displayOptions: show('staff', ['notify']),
		description: 'Fill in to make the notification open this reservation',
	},
];

function recipientOf(call: Call): Recipient {
	switch (call.value('recipient')) {
		case 'everyone':
			return { kind: 'everyone' };
		case 'person':
			return { kind: 'person', userId: toId(call.value('recipientUserId'), 'Person ID') };
		default: {
			const roleId = call.value('recipientRoleId').trim();
			if (roleId === '') throw new Error('Role ID is empty. Choose who gets the notification');
			return { kind: 'role', roleId };
		}
	}
}

export const staffHandlers: Handlers = {
	notify: async (call) =>
		await call.sendNewer(
			notificationRequest(
				call.propertyId(),
				recipientOf(call),
				call.value('title'),
				call.value('text'),
				toOptionalId(call.value('aboutReservationId'), 'Reservation ID'),
			),
			'auto',
		),
};
