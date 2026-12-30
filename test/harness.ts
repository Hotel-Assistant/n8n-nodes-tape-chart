import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	INode,
	INodeExecutionData,
	INodeProperties,
	INodeTypeDescription,
	IWebhookFunctions,
} from 'n8n-workflow';
import { NodeHelpers } from 'n8n-workflow';

import { TapeChartApi } from '../credentials/TapeChartApi.credentials';
import { TapeChart } from '../nodes/TapeChart/TapeChart.node';
import { TapeChartTrigger } from '../nodes/TapeChart/TapeChartTrigger.node';

// Everything here is made up.
export const ID = {
	property: '11111111-1111-4111-8111-111111111111',
	reservation: '22222222-2222-4222-8222-222222222222',
	other: '33333333-3333-4333-8333-333333333333',
	event: '44444444-4444-4444-8444-444444444444',
	node: '55555555-5555-4555-8555-555555555555',
};
export const CREDENTIALS = { baseUrl: 'https://pms.example.com', apiKey: 'not-a-real-code' };

export interface Sent {
	method: string;
	path: string;
	qs: IDataObject;
	body?: IDataObject;
	headers: IDataObject;
	options: IHttpRequestOptions;
}
export interface Answer {
	statusCode?: number;
	headers?: IDataObject;
	body?: unknown;
}
export type FakePms = (sent: Sent, count: number) => Answer | Error;

export const problem = (status: number, slug: string, more: IDataObject = {}): Answer => ({
	statusCode: status,
	body: { type: 'x', title: slug, status, slug, requestId: 'req-1', ...more },
});

/** n8n does not send an empty object at all. */
const bodyOf = (body: unknown): IDataObject | undefined => {
	if (typeof body === 'string') return JSON.parse(body) as IDataObject;
	if (!body || Object.keys(body).length === 0) return undefined;
	return JSON.parse(JSON.stringify(body)) as IDataObject;
};

/** What n8n does around a request: the credential signs it, then it goes out. */
function http(pms: FakePms, sent: Sent[], credentials: IDataObject) {
	return async (_type: string, options: IHttpRequestOptions) => {
		const signed = await new TapeChartApi().authenticate(credentials as never, { ...options });
		const url = new URL(signed.url);
		const request: Sent = {
			method: String(signed.method),
			path: url.pathname.replace('/api/v1', ''),
			qs: (signed.qs ?? {}) as IDataObject,
			body: bodyOf(signed.body),
			headers: (signed.headers ?? {}) as IDataObject,
			options: signed,
		};
		sent.push(request);
		const answer = pms(request, sent.length);
		if (answer instanceof Error) throw answer;
		return { statusCode: 200, headers: {}, body: {}, ...answer };
	};
}

const byId = (value: unknown): unknown =>
	typeof value === 'object' && value !== null && '__rl' in value
		? (value as IDataObject).value
		: value;

/** Parameters as n8n resolves them: defaults filled in, hidden fields absent. */
function resolved(description: INodeTypeDescription, values: IDataObject): IDataObject {
	const properties = description.properties as INodeProperties[];
	const locators = Object.fromEntries(
		Object.entries(values).map(([name, value]) => {
			const isLocator = properties.some((p) => p.name === name && p.type === 'resourceLocator');
			return [name, isLocator ? { __rl: true, mode: 'id', value } : value];
		}),
	);
	return NodeHelpers.getNodeParameters(
		properties,
		locators as never,
		true,
		false,
		{ typeVersion: 1 },
		description,
	) as IDataObject;
}

function reader(parameters: IDataObject) {
	return (name: string, fallback?: unknown, extract?: { extractValue?: boolean }) => {
		if (!(name in parameters)) {
			if (fallback === undefined) throw new Error(`n8n: could not get parameter "${name}"`);
			return fallback;
		}
		return extract?.extractValue ? byId(parameters[name]) : parameters[name];
	};
}

const node = (type: string, name: string): INode => ({
	id: ID.node,
	name,
	type: `n8n-nodes-tape-chart.${type}`,
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
});

export interface RunOptions {
	eventId?: string;
	run?: number;
	continueOnFail?: boolean;
	executionId?: string;
	credentials?: IDataObject;
}

/** Runs the action node, one entry of `items` per input item. */
export async function run(items: IDataObject[], pms: FakePms, options: RunOptions = {}) {
	const tapeChart = new TapeChart();
	const sent: Sent[] = [];
	const parameters = items.map((item) => resolved(tapeChart.description, item));
	const credentials = options.credentials ?? CREDENTIALS;
	const context = {
		getInputData: () => items.map((json) => ({ json })),
		getNode: () => node('tapeChart', 'Tape Chart'),
		getNodeParameter: (name: string, i: number, fallback?: unknown, extract?: object) =>
			reader(parameters[i])(name, fallback, extract),
		getCredentials: async () => credentials,
		getExecutionId: () => options.executionId ?? '77',
		continueOnFail: () => options.continueOnFail ?? false,
		getParentNodes: () => [
			{ name: 'Morning', type: 'n8n-nodes-base.scheduleTrigger', typeVersion: 1 },
			{ name: 'When "it" happens', type: 'n8n-nodes-tape-chart.tapeChartTrigger', typeVersion: 1 },
		],
		evaluateExpression: (expression: string) => {
			// n8n adds the leading = and would keep a second one as text
			if (expression === '{{ $runIndex }}') return options.run ?? 0;
			if (expression !== '{{ $("When \\"it\\" happens").first().json.id }}') {
				throw new Error(`unexpected expression ${expression}`);
			}
			if (!options.eventId) throw new Error('Node has not been executed');
			return options.eventId;
		},
		helpers: {},
	} as unknown as IExecuteFunctions;
	(context.helpers as unknown as IDataObject).httpRequestWithAuthentication = http(
		pms,
		sent,
		credentials,
	) as never;
	let output: INodeExecutionData[] = [];
	let error: (Error & { description?: string; context?: IDataObject }) | undefined;
	try {
		[output] = await tapeChart.execute.call(context);
	} catch (thrown) {
		error = thrown as Error;
	}
	return { output, sent, error };
}

/** The trigger node with its memory, across publish and unpublish. */
export function trigger(
	values: IDataObject,
	pms: FakePms,
	url = 'https://n8n.example.com/webhook/abc/webhook',
) {
	const tapeChartTrigger = new TapeChartTrigger();
	const sent: Sent[] = [];
	const memory: IDataObject = {};
	const state = { url, parameters: resolved(tapeChartTrigger.description, values) };
	const shared = {
		getNode: () => node('tapeChartTrigger', 'Tape Chart Trigger'),
		getCredentials: async () => CREDENTIALS,
		getWorkflowStaticData: () => memory,
		getWorkflow: () => ({ name: 'Late cancellations' }),
		getNodeParameter: (name: string, fallback?: unknown, extract?: object) =>
			reader(state.parameters)(name, fallback, extract),
		getNodeWebhookUrl: () => state.url,
		helpers: {
			httpRequestWithAuthentication: http(pms, sent, CREDENTIALS),
			returnJsonArray: (json: IDataObject) => [{ json }],
		},
	};
	const hook = shared as unknown as IHookFunctions;
	const methods = tapeChartTrigger.webhookMethods.default;
	return {
		memory,
		sent,
		set: (more: IDataObject) => {
			state.parameters = resolved(tapeChartTrigger.description, { ...values, ...more });
		},
		move: (to: string) => {
			state.url = to;
		},
		checkExists: async () => await methods.checkExists.call(hook),
		create: async () => await methods.create.call(hook),
		delete: async () => await methods.delete.call(hook),
		/** What n8n does when a workflow is published. */
		publish: async () => {
			if (!(await methods.checkExists.call(hook))) await methods.create.call(hook);
		},
		deliver: async (headers: IDataObject, rawBody: string | undefined) => {
			const answered: { status?: number } = {};
			const response = {
				status(code: number) {
					answered.status = code;
					return this;
				},
				json: () => undefined,
			};
			const result = await tapeChartTrigger.webhook.call({
				...shared,
				getHeaderData: () => headers,
				getRequestObject: () => ({
					rawBody: rawBody === undefined ? undefined : Buffer.from(rawBody),
				}),
				getResponseObject: () => response,
			} as unknown as IWebhookFunctions);
			return { status: answered.status ?? 200, result };
		},
	};
}

export function loader(pms: FakePms, propertyId = '') {
	const sent: Sent[] = [];
	const context = {
		getNode: () => node('tapeChart', 'Tape Chart'),
		getCredentials: async () => CREDENTIALS,
		getCurrentNodeParameter: () => propertyId,
		helpers: { httpRequestWithAuthentication: http(pms, sent, CREDENTIALS) },
	} as unknown as ILoadOptionsFunctions;
	return { context, sent };
}
