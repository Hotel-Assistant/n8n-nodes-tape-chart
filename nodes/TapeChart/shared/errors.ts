import type { IDataObject, INode, JsonObject } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

/** The parts of an RFC 9457 answer the PMS gives that a person or a workflow can use. */
export interface Problem {
	status: number;
	slug: string;
	detail: string;
	reason?: string;
	requestId?: string;
	errors?: Array<{ path: string; message: string }>;
	candidates?: string[];
	objects?: IDataObject[];
}

const SENTENCES: Record<string, string> = {
	unauthorized: 'The PMS does not accept this connection code',
	account_disabled: 'This connection is paused or its owner is no longer active',
	forbidden: 'This connection is not allowed to do that',
	not_found: 'Not found, or it belongs to another property',
	validation_failed: 'The PMS refused the values sent',
	conflict: 'The PMS refused this',
	idempotency_mismatch: 'This idempotency key was already used for a different request',
	rate_limited: 'Too many requests for this connection',
	method_not_allowed: 'This PMS version does not have this operation',
	not_configured: 'The API of this PMS is switched off or not set up',
	server_error: 'The PMS had an internal error',
};

const ADVICE: Record<string, string> = {
	unauthorized: 'Check the PMS address and paste a current connection code into the credential.',
	forbidden: 'In the PMS, open the connection and allow this action for this property.',
	idempotency_mismatch:
		'The key belongs to one exact request. Use a new key for a different request, or the original values for a retry.',
	not_configured: 'Ask whoever looks after the PMS to switch on the REST API.',
};

/** What to do about a refusal, where the workflow or the hotel can do something. */
const REASON_ADVICE: Record<string, string> = {
	send_limit_reached:
		'The PMS takes 60 notifications an hour and 200 guest messages a day from one connection. Put several things into one notification, or send the rest later.',
	already_sent_today:
		'The guest already has this message today, from a workflow, a rule or a colleague. If that is fine, set On Error to Continue.',
	guest_unreachable:
		'The guest has no usable email or phone for this template. Correct the contact in the PMS, or use a template of the other kind.',
	guest_contact_unconfirmed:
		'The email or phone of this guest was changed by a connection, not by a person. Somebody has to correct it in the PMS or write to the guest from there once.',
	messages_test_only:
		'The property is in the test mode for messages. Nothing goes to guests until it is switched off in the PMS.',
	notes_full: 'The notes of one reservation hold 4000 characters. Shorten them in the PMS.',
};

const asRecord = (value: unknown): IDataObject =>
	typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as IDataObject)
		: {};

const text = (value: unknown): string | undefined =>
	typeof value === 'string' && value !== '' ? value : undefined;

export function readProblem(status: number, body: unknown, headers: IDataObject = {}): Problem {
	let parsed = body;
	if (typeof body === 'string') {
		try {
			parsed = JSON.parse(body);
		} catch {
			parsed = {};
		}
	}
	const raw = asRecord(parsed);
	return {
		status,
		slug: text(raw.slug) ?? '',
		detail: text(raw.detail) ?? '',
		reason: text(raw.reason),
		requestId: text(raw.requestId) ?? text(headers['x-request-id']),
		errors: Array.isArray(raw.errors) ? (raw.errors as Problem['errors']) : undefined,
		candidates: Array.isArray(raw.candidates) ? (raw.candidates as string[]) : undefined,
		objects: Array.isArray(raw.objects) ? (raw.objects as IDataObject[]) : undefined,
	};
}

/** What the workflow gets on the item when the node is set to continue on errors. */
export function problemJson(problem: Problem): IDataObject {
	return JSON.parse(JSON.stringify(problem)) as IDataObject;
}

export interface ProblemContext {
	itemIndex?: number;
	/** Said when the operation exists only on a newer PMS and the address was not found. */
	needsNewerPms?: boolean;
	/** Present on a write whose outcome may be unknown. */
	idempotencyKey?: string;
	write?: boolean;
}

export function problemError(
	node: INode,
	problem: Problem,
	context: ProblemContext = {},
): NodeApiError {
	const { status, slug } = problem;
	const lines: string[] = [];
	let message = SENTENCES[slug] ?? `The PMS answered with status ${status}`;

	if (status >= 300 && status < 400) {
		message = 'The PMS address redirects somewhere else';
		lines.push(
			'The connection code is never sent along a redirect. Put the final address into the credential.',
		);
	} else if (slug === '' && status === 404) {
		message = 'There is no Tape Chart API at this address';
	}
	if (problem.detail) message += `: ${problem.detail}`;

	if (problem.reason) lines.push(`Reason: ${problem.reason}`);
	for (const error of problem.errors ?? [])
		lines.push(`${error.path || 'request'}: ${error.message}`);
	if (problem.candidates?.length) lines.push(`Candidates: ${problem.candidates.join(', ')}`);
	if (ADVICE[slug]) lines.push(ADVICE[slug]);
	const advice = REASON_ADVICE[problem.reason ?? ''];
	if (advice) lines.push(advice);
	if (context.needsNewerPms && (status === 404 || status === 405)) {
		lines.push(
			'This operation needs a newer PMS version. If the PMS is up to date, check the IDs.',
		);
	}
	if (context.write && status >= 500 && slug !== 'not_configured') {
		lines.push(uncertain(context.idempotencyKey));
	}
	if (problem.requestId) lines.push(`Request ID: ${problem.requestId}`);

	const error = new NodeApiError(node, problemJson(problem) as JsonObject, {
		message,
		description: lines.join('\n'),
		httpCode: String(status),
		itemIndex: context.itemIndex,
	});
	error.context.problem = problemJson(problem);
	return error;
}

export function uncertain(key?: string): string {
	return key
		? `It is not known whether the change was made. Repeat it with the same idempotency key: ${key}`
		: 'It is not known whether the change was made. Read the record before repeating it.';
}

/** The problem of an error this node threw, when it came from the PMS. */
export function problemOf(error: unknown): Problem | undefined {
	return (error as { context?: { problem?: Problem } } | undefined)?.context?.problem;
}
