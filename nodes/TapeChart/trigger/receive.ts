import type { IDataObject, IWebhookFunctions, IWebhookResponseData } from 'n8n-workflow';

import { isSignatureValid } from '../shared/signature';
import { apiRequest } from '../shared/transport';

/** The PMS waits 10 seconds for an answer, and this is only an extra. */
const FETCH_TIMEOUT_MS = 7_000;

function refuse(context: IWebhookFunctions, status: number, message: string): IWebhookResponseData {
	context.getResponseObject().status(status).json({ message });
	return { noWebhookResponse: true };
}

async function rawBodyOf(context: IWebhookFunctions): Promise<Buffer | undefined> {
	const request = context.getRequestObject();
	// n8n reads the body lazily; `rawBody` is there after this
	if (request.rawBody === undefined && typeof request.readRawBody === 'function') {
		await request.readRawBody();
	}
	return request.rawBody;
}

export async function receive(
	context: IWebhookFunctions,
	remembered: IDataObject,
): Promise<IWebhookResponseData> {
	const secret = typeof remembered.webhookSecret === 'string' ? remembered.webhookSecret : '';
	const rawBody = await rawBodyOf(context);
	if (!rawBody || !isSignatureValid(secret, context.getHeaderData(), rawBody)) {
		return refuse(context, 401, 'The signature is missing or wrong');
	}

	let event: IDataObject;
	try {
		event = JSON.parse(rawBody.toString('utf8')) as IDataObject;
	} catch {
		return refuse(context, 400, 'The body is not JSON');
	}

	// The test event of the PMS, or a type of a newer one: answered, but nothing was asked to happen
	const events = context.getNodeParameter('events', []) as string[];
	if (!events.includes(String(event.type))) return { webhookResponse: 'Ignored' };

	if (context.getNodeParameter('fetchFull', false) === true) {
		const { reservationId } = (event.data ?? {}) as IDataObject;
		if (typeof reservationId === 'string') {
			try {
				event.reservation = await apiRequest(context, {
					method: 'GET',
					path: `/reservations/${encodeURIComponent(reservationId)}`,
					qs: { propertyId: event.propertyId },
					timeout: FETCH_TIMEOUT_MS,
				});
			} catch (error) {
				// the event itself is good; losing it over an extra read would be worse
				event.reservation = null;
				event.reservationError = (error as Error).message;
			}
		}
	}

	return { workflowData: [context.helpers.returnJsonArray(event)] };
}
