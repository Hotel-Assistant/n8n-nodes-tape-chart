import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

import { listSearch } from './methods/lists';
import { propertyField } from './shared/fields';
import { CREDENTIAL } from './shared/transport';
import { receive } from './trigger/receive';
import { subscribe, subscriptionIsCurrent, unsubscribe } from './trigger/subscription';

export class TapeChartTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Tape Chart Trigger',
		name: 'tapeChartTrigger',
		icon: { light: 'file:tapeChart.svg', dark: 'file:tapeChart.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{ $parameter["events"].join(", ") }}',
		description: 'Starts the workflow when something happens in the Tape Chart hotel PMS',
		defaults: { name: 'Tape Chart Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: CREDENTIAL, required: true }],
		webhooks: [
			{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' },
		],
		properties: [
			{
				displayName:
					'The PMS sends events only to a public https address. If n8n runs on your own computer or network, use a Schedule Trigger with Reservation > Get Many instead.',
				name: 'publicNotice',
				type: 'notice',
				default: '',
			},
			propertyField(),
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				options: [
					{
						name: 'Block Archived',
						value: 'block.archived',
						description: 'A room is back in service',
					},
					{
						name: 'Block Created',
						value: 'block.created',
						description: 'A room was taken out of service',
					},
					{
						name: 'Payment Recorded',
						value: 'payment.recorded',
						description: 'Money was received or returned',
					},
					{ name: 'Reservation Cancelled', value: 'reservation.cancelled' },
					{ name: 'Reservation Checked In', value: 'reservation.checked_in' },
					{ name: 'Reservation Checked Out', value: 'reservation.checked_out' },
					{ name: 'Reservation Created', value: 'reservation.created' },
					{ name: 'Reservation No-Show', value: 'reservation.no_show' },
					{
						name: 'Reservation Updated',
						value: 'reservation.updated',
						description:
							'Dates, room, party, guest, price, services or status changed. What exactly is in data.changed.',
					},
				],
				default: [],
				description: 'What to listen for. One trigger can listen for several.',
			},
			{
				displayName: 'Skip Changes Made by This Connection',
				name: 'ignoreOwn',
				type: 'boolean',
				default: true,
				description:
					'Whether to skip events caused by this same connection, so a workflow cannot start itself. Needs a newer PMS version; on an older one turn it off.',
			},
			{
				displayName: 'Fetch Full Reservation',
				name: 'fetchFull',
				type: 'boolean',
				default: false,
				description:
					'Whether to add the whole reservation to the event. Guest names then stay in the execution history of n8n.',
			},
		],
	};

	methods = { listSearch };

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				return await subscriptionIsCurrent(this);
			},
			async create(this: IHookFunctions): Promise<boolean> {
				return await subscribe(this);
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				return await unsubscribe(this);
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		return await receive(this, this.getWorkflowStaticData('node') as IDataObject);
	}
}
