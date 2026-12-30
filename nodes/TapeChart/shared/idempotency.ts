import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

export const TRIGGER_TYPE = 'tapeChartTrigger';
const MAX_KEY = 128;

/**
 * required  whatever the PMS refuses without a key, and everything that makes a new record: without an
 *           event ID the person says what "twice" means
 * auto      falls back to the execution, which is enough for Retry On Fail
 * event     sent only when an event ID or a typed key exists (the PMS keeps these keys forever, and
 *           execution numbers start over on a new n8n)
 */
export type KeyMode = 'required' | 'auto' | 'event';

function evaluate(context: IExecuteFunctions, expression: string, itemIndex: number): unknown {
	try {
		// n8n puts the leading = itself; a second one would become part of the value
		return context.evaluateExpression(expression, itemIndex);
	} catch {
		// the trigger is in the workflow but did not start this execution
		return undefined;
	}
}

/** The ID of the PMS event this execution started from, found through the trigger node, not the item. */
export function eventIdOf(context: IExecuteFunctions, itemIndex: number): string | undefined {
	for (const parent of context.getParentNodes(context.getNode().name)) {
		if (parent.type.split('.').pop() !== TRIGGER_TYPE) continue;
		const name = JSON.stringify(parent.name);
		const id = evaluate(context, `{{ $(${name}).first().json.id }}`, itemIndex);
		if (typeof id === 'string' && id !== '') return id;
	}
	return undefined;
}

export function idempotencyKey(
	context: IExecuteFunctions,
	mode: KeyMode,
	itemIndex: number,
	used: Map<string, number>,
): string | undefined {
	const node = context.getNode();
	const typed = String(context.getNodeParameter('idempotencyKey', itemIndex, '') ?? '').trim();
	let key: string | undefined = typed || undefined;

	if (!key) {
		const start =
			eventIdOf(context, itemIndex) ?? (mode === 'auto' ? context.getExecutionId() : undefined);
		if (start) {
			// inside a loop the same item number comes back on every pass
			const run = Number(evaluate(context, '{{ $runIndex }}', itemIndex)) || 0;
			key = `${start}-${node.id}-${itemIndex}${run > 0 ? `-r${run}` : ''}`;
		}
	}
	if (!key) {
		if (mode !== 'required') return undefined;
		throw new NodeOperationError(node, 'Idempotency Key is required here', {
			itemIndex,
			description:
				'This workflow was not started by the Tape Chart Trigger, so there is no event to recognise a repeat by. Fill in Idempotency Key with something that is the same when the same work is repeated, for example the number of the order or the row. For scheduled work the number of the execution will do: ={{ $execution.id }}-{{ $itemIndex }}',
		});
	}
	if (key.length > MAX_KEY) {
		throw new NodeOperationError(node, `Idempotency Key is longer than ${MAX_KEY} characters`, {
			itemIndex,
		});
	}
	const earlier = used.get(key);
	if (earlier !== undefined) {
		throw new NodeOperationError(
			node,
			`Items ${earlier} and ${itemIndex} have the same Idempotency Key`,
			{
				itemIndex,
				description:
					'The PMS would treat the second one as a repeat of the first and do nothing. Make the key different for every item.',
			},
		);
	}
	used.set(key, itemIndex);
	return key;
}

export function idempotencyField(
	resource: string,
	operation: string[],
	mode: KeyMode,
): INodeProperties {
	return {
		displayName: 'Idempotency Key',
		name: 'idempotencyKey',
		type: 'string',
		default: '',
		placeholder: 'order-1024',
		displayOptions: { show: { resource: [resource], operation } },
		description:
			mode === 'required'
				? 'The PMS does the same key only once in 24 hours. Leave empty after a Tape Chart Trigger: the event, this node and the item number are used. In any other workflow it is required.'
				: 'The PMS does the same key only once. Leave empty to let the node choose it.',
	};
}
