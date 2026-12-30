import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { listSearch, loadOptions } from './methods/lists';
import { handlers, properties } from './operations';
import { Call } from './shared/call';
import { problemOf } from './shared/errors';
import { CREDENTIAL } from './shared/transport';

/**
 * Programmatic, not declarative: the idempotency key comes from the event that started the workflow,
 * a 429 is waited out, and the errors of the PMS are turned into sentences.
 */
export class TapeChart implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Tape Chart',
		name: 'tapeChart',
		icon: { light: 'file:tapeChart.svg', dark: 'file:tapeChart.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{ $parameter["operation"] + ": " + $parameter["resource"] }}',
		description: 'Work with reservations, rooms, guests and folios in the Tape Chart hotel PMS',
		defaults: { name: 'Tape Chart' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: CREDENTIAL, required: true }],
		properties,
	};

	methods = { listSearch, loadOptions };

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const output: INodeExecutionData[] = [];
		const usedKeys = new Map<string, number>();

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const handler = handlers[resource]?.[operation];
				if (!handler) {
					throw new NodeOperationError(
						this.getNode(),
						`The operation "${operation}" of "${resource}" is not supported`,
					);
				}
				const answer = await handler(new Call(this, i, usedKeys));
				for (const json of Array.isArray(answer) ? answer : [answer]) {
					output.push({ json, pairedItem: { item: i } });
				}
			} catch (error) {
				if (this.continueOnFail()) {
					output.push({
						json: { error: (error as Error).message, ...problemOf(error) },
						pairedItem: { item: i },
					});
					continue;
				}
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject);
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [output];
	}
}
