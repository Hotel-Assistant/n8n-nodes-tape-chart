import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';

import { apiUrl } from './address';
import { problemError, readProblem, uncertain, type ProblemContext } from './errors';

export const CREDENTIAL = 'tapeChartApi';

export type ApiContext =
	| IExecuteFunctions
	| IHookFunctions
	| ILoadOptionsFunctions
	| IWebhookFunctions;

export interface ApiRequest {
	method: IHttpRequestMethods;
	path: string;
	qs?: IDataObject;
	body?: IDataObject;
	idempotencyKey?: string;
	itemIndex?: number;
	needsNewerPms?: boolean;
	timeout?: number;
}

interface FullResponse {
	statusCode: number;
	headers: IDataObject;
	body: unknown;
}

/** The PMS stops waiting for its own database at 55 seconds, so this never gives up first. */
const TIMEOUT_MS = 65_000;
const PAGE_SIZE = 200;
const MAX_ATTEMPTS = 4;
const LONGEST_WAIT_S = 60;

/** `undefined` and `''` mean "not said"; `null`, `false`, `0` and `[]` are values. */
export function withoutEmpty(values: IDataObject): IDataObject {
	return Object.fromEntries(
		Object.entries(values).filter(([, value]) => value !== undefined && value !== ''),
	) as IDataObject;
}

export async function apiRequest(context: ApiContext, request: ApiRequest): Promise<IDataObject> {
	const node = context.getNode();
	const { itemIndex, idempotencyKey } = request;
	const credentials = await context.getCredentials(CREDENTIAL);

	let url: string;
	try {
		url = apiUrl(credentials.baseUrl, request.path);
	} catch (error) {
		throw new NodeOperationError(node, error as Error, { itemIndex });
	}

	const options: IHttpRequestOptions = {
		method: request.method,
		url,
		qs: withoutEmpty(request.qs ?? {}),
		arrayFormat: 'repeat',
		headers: {
			Accept: 'application/json',
			...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
		},
		json: true,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
		disableFollowRedirect: true,
		timeout: request.timeout ?? TIMEOUT_MS,
	};
	if (request.body) {
		// as text: n8n leaves an empty object out of the request, and the PMS wants at least {}
		options.body = JSON.stringify(withoutEmpty(request.body));
		options.headers!['Content-Type'] = 'application/json';
	}

	const problemContext: ProblemContext = {
		itemIndex,
		idempotencyKey,
		needsNewerPms: request.needsNewerPms,
		write: request.method !== 'GET',
	};

	for (let attempt = 1; ; attempt++) {
		let response: FullResponse;
		try {
			response = (await context.helpers.httpRequestWithAuthentication.call(
				context,
				CREDENTIAL,
				options,
			)) as FullResponse;
		} catch (error) {
			const message = `The PMS did not answer${problemContext.write ? ', so it is not known whether the change was made' : ''}: ${(error as Error).message}`;
			const failure = new NodeApiError(node, error as JsonObject, {
				message,
				description: problemContext.write
					? uncertain(idempotencyKey)
					: 'Check the PMS address in the credential and that the PMS is reachable from n8n.',
				itemIndex,
			});
			// n8n puts its own words over ours when the error has a well-known code
			failure.message = message;
			throw failure;
		}

		const { statusCode, headers = {}, body } = response;
		if (statusCode >= 200 && statusCode < 300) {
			if (typeof body === 'object' && body !== null) return body as IDataObject;
			throw new NodeOperationError(node, 'The address answered, but not as a Tape Chart PMS', {
				description: 'Check the PMS address in the credential.',
				itemIndex,
			});
		}

		// 429 is refused before any work is done, so waiting and repeating is safe for writes too
		const wait = Number(headers['retry-after']);
		if (
			statusCode === 429 &&
			attempt < MAX_ATTEMPTS &&
			Number.isFinite(wait) &&
			wait >= 0 &&
			wait <= LONGEST_WAIT_S
		) {
			await sleep(Math.max(wait, 1) * 1000);
			continue;
		}
		throw problemError(node, readProblem(statusCode, body, headers), problemContext);
	}
}

const itemsOf = (answer: IDataObject): IDataObject[] =>
	Array.isArray(answer.items) ? (answer.items as IDataObject[]) : [];

/** Follows `next` until `limit` items are read, or to the end when `limit` is undefined. */
export async function apiRequestItems(
	context: ApiContext,
	request: ApiRequest,
	limit?: number,
	maxPageSize = PAGE_SIZE,
): Promise<IDataObject[]> {
	const items: IDataObject[] = [];
	const seen = new Set<string>();
	let cursor: string | undefined;
	do {
		const pageSize = Math.min(
			limit === undefined ? maxPageSize : limit - items.length,
			maxPageSize,
		);
		const answer = await apiRequest(context, {
			...request,
			qs: { ...request.qs, limit: pageSize, cursor },
		});
		items.push(...itemsOf(answer));
		cursor = typeof answer.next === 'string' && answer.next !== '' ? answer.next : undefined;
		if (cursor !== undefined && seen.has(cursor)) {
			throw new NodeOperationError(context.getNode(), 'The PMS repeated a page of the list', {
				description: 'Nothing was returned, because the list would be incomplete. Try again.',
				itemIndex: request.itemIndex,
			});
		}
		if (cursor !== undefined) seen.add(cursor);
	} while (cursor !== undefined && (limit === undefined || items.length < limit));
	return limit === undefined ? items : items.slice(0, limit);
}

/** Lists the PMS answers whole. They take no `limit` and no `cursor`. */
export async function apiRequestList(
	context: ApiContext,
	request: ApiRequest,
): Promise<IDataObject[]> {
	return itemsOf(await apiRequest(context, request));
}
