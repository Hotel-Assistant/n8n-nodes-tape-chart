import type { IDataObject, IHookFunctions, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

import { webhookUrlProblem } from '../shared/address';
import { problemOf } from '../shared/errors';
import { apiRequest, apiRequestList } from '../shared/transport';
import { toOptionalId } from '../shared/values';

/** What the node remembers. The PMS shows the secret once, so losing it means subscribing again. */
interface Remembered extends IDataObject {
	webhookId?: string;
	webhookSecret?: string;
	url?: string;
	propertyId?: string;
	events?: string[];
	ignoreOwn?: boolean;
}

interface Wanted {
	url: string;
	propertyId?: string;
	events: string[];
	ignoreOwn: boolean;
}

const remembered = (context: IHookFunctions): Remembered =>
	context.getWorkflowStaticData('node') as Remembered;

function forget(context: IHookFunctions): void {
	const data = remembered(context);
	for (const name of Object.keys(data)) delete data[name];
}

function wanted(context: IHookFunctions): Wanted {
	const property = context.getNodeParameter('propertyId', '', { extractValue: true });
	let propertyId: string | undefined;
	try {
		propertyId = toOptionalId(property, 'Property');
	} catch (error) {
		throw new NodeOperationError(context.getNode(), error as Error);
	}
	return {
		url: context.getNodeWebhookUrl('default') ?? '',
		propertyId,
		events: [...new Set(context.getNodeParameter('events', []) as string[])].sort(),
		ignoreOwn: context.getNodeParameter('ignoreOwn', true) as boolean,
	};
}

const sameEvents = (a: unknown, b: string[]): boolean =>
	Array.isArray(a) && [...(a as string[])].sort().join() === b.join();

async function subscriptions(context: IHookFunctions, propertyId?: string): Promise<IDataObject[]> {
	return await apiRequestList(context, { method: 'GET', path: '/webhooks', qs: { propertyId } });
}

async function remove(context: IHookFunctions, id: string, propertyId?: string): Promise<void> {
	try {
		await apiRequest(context, {
			method: 'DELETE',
			path: `/webhooks/${encodeURIComponent(id)}`,
			qs: { propertyId },
		});
	} catch (error) {
		// already gone is what was asked for
		if (problemOf(error)?.slug === 'not_found') return;
		throw new NodeApiError(context.getNode(), error as JsonObject);
	}
}

export async function subscriptionIsCurrent(context: IHookFunctions): Promise<boolean> {
	const have = remembered(context);
	const want = wanted(context);
	if (
		!have.webhookId ||
		!have.webhookSecret ||
		have.url !== want.url ||
		(have.propertyId ?? '') !== (want.propertyId ?? '') ||
		have.ignoreOwn !== want.ignoreOwn ||
		!sameEvents(have.events, want.events)
	) {
		return false;
	}
	const there = (await subscriptions(context, want.propertyId)).find(
		(subscription) => subscription.id === have.webhookId,
	);
	return (
		there !== undefined &&
		there.enabled === true &&
		there.url === want.url &&
		sameEvents(there.events, want.events) &&
		// a PMS without this setting does not list it
		(there.ignoreOwn ?? false) === want.ignoreOwn
	);
}

const pathOf = (address: unknown): string => {
	try {
		return new URL(String(address)).pathname;
	} catch {
		return '';
	}
};

export async function subscribe(context: IHookFunctions): Promise<boolean> {
	const node = context.getNode();
	const want = wanted(context);

	if (want.events.length === 0) {
		throw new NodeOperationError(node, 'Choose at least one event');
	}
	const problem = webhookUrlProblem(want.url);
	if (problem) {
		throw new NodeOperationError(node, `The PMS cannot reach this n8n: ${problem}`, {
			description: `The address is ${want.url}. The PMS sends events only to a public https address on port 443. Whoever runs n8n sets it with WEBHOOK_URL.`,
		});
	}

	// Our own leftovers: the same address, or the one we remember after n8n moved to another host
	const have = remembered(context);
	for (const old of await subscriptions(context, want.propertyId)) {
		const moved = old.id === have.webhookId && pathOf(old.url) === pathOf(want.url);
		if (old.url === want.url || moved) await remove(context, String(old.id), want.propertyId);
	}
	forget(context);

	let made: IDataObject;
	try {
		// No idempotency key: a repeated answer comes without the secret
		made = await apiRequest(context, {
			method: 'POST',
			path: '/webhooks',
			body: {
				propertyId: want.propertyId,
				url: want.url,
				events: want.events,
				description: `n8n: ${context.getWorkflow().name ?? 'workflow'}`.slice(0, 200),
				ignoreOwn: want.ignoreOwn ? true : undefined,
			},
		});
	} catch (error) {
		const refused = problemOf(error);
		const aboutIgnoreOwn =
			refused?.slug === 'validation_failed' &&
			JSON.stringify([refused.detail, refused.errors]).includes('ignoreOwn');
		if (!refused || !aboutIgnoreOwn) throw new NodeApiError(node, error as JsonObject);
		const said = [refused.detail, ...(refused.errors ?? []).map(({ message }) => message)];
		throw new NodeOperationError(node, 'The PMS cannot skip the changes made by this connection', {
			description: `The PMS says: ${said.filter(Boolean).join('; ')}. On an older PMS, update it. Or turn off "Skip Changes Made by This Connection": then a workflow that changes reservations and listens for changes can start itself again and again, so check \`data.actor\` in the workflow.`,
		});
	}

	const id = String(made.id ?? '');
	if (typeof made.secret !== 'string' || made.secret === '') {
		if (id) await remove(context, id, want.propertyId);
		throw new NodeOperationError(node, 'The PMS did not give the secret of the webhook', {
			description: 'Without it events cannot be verified. Publish the workflow again.',
		});
	}

	Object.assign(remembered(context), {
		webhookId: id,
		webhookSecret: made.secret,
		url: want.url,
		propertyId: want.propertyId ?? '',
		events: want.events,
		ignoreOwn: want.ignoreOwn,
	});
	return true;
}

export async function unsubscribe(context: IHookFunctions): Promise<boolean> {
	const have = remembered(context);
	if (have.webhookId) await remove(context, have.webhookId, have.propertyId || undefined);
	forget(context);
	return true;
}
