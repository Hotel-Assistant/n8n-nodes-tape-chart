import type { IDataObject } from 'n8n-workflow';
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { ID, problem, trigger, type FakePms } from './harness';

const URL_ = 'https://n8n.example.com/webhook/abc/webhook';
const SECRET = `whsec_${'ab'.repeat(32)}`;
const PARAMETERS = {
	propertyId: ID.property,
	events: ['reservation.cancelled', 'payment.recorded'],
};

interface Options {
	knowsIgnoreOwn?: boolean;
	givesSecret?: boolean;
}

/** A PMS that keeps subscriptions the way the real one does: one per URL, the secret shown once. */
function fakePms({ knowsIgnoreOwn = true, givesSecret = true }: Options = {}) {
	const rows: IDataObject[] = [];
	let made = 0;
	const pms: FakePms = ({ method, path, body }) => {
		if (path === '/webhooks' && method === 'GET') return { body: { items: rows, next: null } };
		if (path === '/webhooks' && method === 'POST') {
			if ('ignoreOwn' in body! && !knowsIgnoreOwn) {
				return problem(400, 'validation_failed', {
					errors: [{ path: 'ignoreOwn', message: 'unknown field' }],
				});
			}
			if (rows.some((row) => row.url === body!.url)) return problem(409, 'conflict');
			const row: IDataObject = {
				id: `hook-${++made}`,
				url: body!.url,
				events: [...(body!.events as string[])].reverse(),
				description: body!.description,
				enabled: true,
				...(knowsIgnoreOwn ? { ignoreOwn: body!.ignoreOwn ?? false } : {}),
			};
			rows.push(row);
			return {
				statusCode: 201,
				body: { ...row, ...(givesSecret ? { secret: SECRET } : { secretRedacted: true }) },
			};
		}
		if (method === 'DELETE') {
			const at = rows.findIndex((row) => path === `/webhooks/${row.id}`);
			if (at < 0) return problem(404, 'not_found');
			rows.splice(at, 1);
			return { body: { deleted: true } };
		}
		return { body: { id: ID.reservation, number: '123456789' } };
	};
	return { pms, rows };
}

describe('publishing and unpublishing', () => {
	it('subscribes once, remembers the secret and cleans up', async () => {
		const { pms, rows } = fakePms();
		const node = trigger(PARAMETERS, pms);
		await node.publish();
		expect(rows).toHaveLength(1);
		expect(node.memory).toMatchObject({ webhookId: 'hook-1', webhookSecret: SECRET });
		const post = node.sent.find((sent) => sent.method === 'POST')!;
		expect(post.body).toEqual({
			propertyId: ID.property,
			url: URL_,
			events: ['payment.recorded', 'reservation.cancelled'],
			description: 'n8n: Late cancellations',
			ignoreOwn: true,
		});
		// a repeated answer would come without the secret
		expect(post.headers).not.toHaveProperty('Idempotency-Key');

		await node.publish();
		expect(rows.map((row) => row.id)).toEqual(['hook-1']);

		await node.delete();
		expect(rows).toEqual([]);
		expect(node.memory).toEqual({});
	});

	it('subscribes again when the secret was lost', async () => {
		const { pms, rows } = fakePms();
		const node = trigger(PARAMETERS, pms);
		await node.publish();
		delete node.memory.webhookSecret;
		expect(await node.checkExists()).toBe(false);
		await node.create();
		expect(rows.map((row) => row.id)).toEqual(['hook-2']);
		expect(node.memory.webhookSecret).toBe(SECRET);
	});

	it('subscribes again when the PMS switched it off, forgot it, or the settings changed', async () => {
		const { pms, rows } = fakePms();
		const node = trigger(PARAMETERS, pms);
		await node.publish();
		expect(await node.checkExists()).toBe(true);

		rows[0].enabled = false;
		expect(await node.checkExists()).toBe(false);
		rows[0].enabled = true;

		node.set({ ignoreOwn: false });
		expect(await node.checkExists()).toBe(false);
		node.set({ events: ['reservation.cancelled'] });
		expect(await node.checkExists()).toBe(false);
		node.set({ propertyId: ID.other });
		expect(await node.checkExists()).toBe(false);
		node.set({});
		expect(await node.checkExists()).toBe(true);

		rows.length = 0;
		expect(await node.checkExists()).toBe(false);
	});

	it('takes its subscription along when n8n moves to another host, and leaves others alone', async () => {
		const { pms, rows } = fakePms();
		const node = trigger(PARAMETERS, pms);
		await node.publish();
		rows.push({
			id: 'someone-else',
			url: 'https://other.example.com/webhook/abc/webhook',
			enabled: true,
		});
		node.move('https://new.example.com/webhook/abc/webhook');
		await node.publish();
		expect(rows.map((row) => row.id)).toEqual(['someone-else', 'hook-2']);
	});

	it('does not touch the published subscription while listening for a test', async () => {
		const { pms, rows } = fakePms();
		const node = trigger(PARAMETERS, pms);
		await node.publish();
		node.move('https://n8n.example.com/webhook-test/abc/webhook');
		await node.create();
		expect(rows.map((row) => row.id)).toEqual(['hook-1', 'hook-2']);
	});

	it('says what to do when the PMS cannot skip own changes', async () => {
		const { pms, rows } = fakePms({ knowsIgnoreOwn: false });
		const node = trigger(PARAMETERS, pms);
		await expect(node.publish()).rejects.toThrow('cannot skip the changes made by this connection');
		expect(rows).toEqual([]);

		node.set({ ignoreOwn: false });
		await node.publish();
		expect(rows).toHaveLength(1);
		expect(node.sent.at(-1)!.body).not.toHaveProperty('ignoreOwn');
		expect(await node.checkExists()).toBe(true);
	});

	it('repeats the reason of a PMS that knows the setting and refuses it', async () => {
		const node = trigger(PARAMETERS, ({ method }) =>
			method === 'GET'
				? { body: { items: [], next: null } }
				: problem(400, 'validation_failed', {
						detail: 'ignoreOwn needs a subscription that belongs to a connection',
					}),
		);
		await expect(node.publish()).rejects.toMatchObject({
			description: expect.stringContaining('belongs to a connection'),
		});
	});

	it('leaves nothing behind when no secret came', async () => {
		const { pms, rows } = fakePms({ givesSecret: false });
		const node = trigger(PARAMETERS, pms);
		await expect(node.publish()).rejects.toThrow('did not give the secret');
		expect(rows).toEqual([]);
		expect(node.memory).toEqual({});
	});

	it('unpublishes when the subscription is already gone, and shows any other refusal', async () => {
		const { pms, rows } = fakePms();
		const node = trigger(PARAMETERS, pms);
		await node.publish();
		rows.length = 0;
		await expect(node.delete()).resolves.toBe(true);

		const refusing = trigger(PARAMETERS, () => problem(403, 'forbidden'));
		refusing.memory.webhookId = 'hook-1';
		await expect(refusing.delete()).rejects.toThrow('not allowed');
		expect(refusing.memory.webhookId).toBe('hook-1');
	});

	it.each([
		'http://n8n.example.com/webhook/x',
		'https://localhost/webhook/x',
		'https://n8n.example.com:5678/webhook/x',
		'https://192.168.1.20/webhook/x',
		'https://n8n.local/webhook/x',
	])('says that %s cannot be reached, without asking the PMS', async (url) => {
		const node = trigger(PARAMETERS, fakePms().pms, url);
		await expect(node.create()).rejects.toThrow('cannot reach this n8n');
		expect(node.sent).toEqual([]);
	});
});

describe('a delivery', () => {
	const event = {
		id: ID.event,
		type: 'reservation.cancelled',
		occurredAt: '2030-05-10T08:00:00+00:00',
		propertyId: ID.property,
		data: {
			reservationId: ID.reservation,
			number: '123456789',
			status: 'cancelled',
			stayState: 'cancelled',
			actor: { kind: 'connection', connectionId: ID.other },
			changed: ['status'],
			previousStatus: 'confirmed',
		},
		deliveryId: ID.other,
		attempt: 1,
	};
	const signed = (body: string, at = Math.floor(Date.now() / 1000)) => ({
		'webhook-id': ID.event,
		'webhook-timestamp': String(at),
		'webhook-signature': `v1,${createHmac('sha256', Buffer.from(SECRET.slice(6), 'base64'))
			.update(`${ID.event}.${at}.${body}`)
			.digest('base64')}`,
	});
	const body = JSON.stringify(event);
	const listening = async (more: IDataObject = {}, pms = fakePms().pms) => {
		const node = trigger({ ...PARAMETERS, ...more }, pms);
		node.memory.webhookSecret = SECRET;
		return node;
	};

	it('starts the workflow with the event and its ID', async () => {
		const node = await listening();
		const { status, result } = await node.deliver(signed(body), body);
		expect(status).toBe(200);
		expect(result.workflowData).toEqual([[{ json: event }]]);
		expect(node.sent).toEqual([]);
	});

	it.each([
		['a changed body', signed(body), body.replace('cancelled', 'confirmed')],
		['an old timestamp', signed(body, 1_700_000_000), body],
		['no signature', {}, body],
		['no body', signed(''), undefined],
	])('is answered with 401 and starts nothing: %s', async (_name, headers, raw) => {
		const { status, result } = await (await listening()).deliver(headers, raw);
		expect(status).toBe(401);
		expect(result.workflowData).toBeUndefined();
	});

	it('is refused when the secret was lost', async () => {
		const node = await listening();
		delete node.memory.webhookSecret;
		expect((await node.deliver(signed(body), body)).status).toBe(401);
	});

	it('of a type nobody asked for is answered and starts nothing', async () => {
		const test = JSON.stringify({ ...event, type: 'webhook.test', data: { test: true } });
		const { status, result } = await (await listening()).deliver(signed(test), test);
		expect(status).toBe(200);
		expect(result.workflowData).toBeUndefined();
	});

	it('brings the whole reservation only when asked, and survives a failed read', async () => {
		const full = await listening({ fetchFull: true });
		const got = await full.deliver(signed(body), body);
		expect(got.result.workflowData![0][0].json.reservation).toMatchObject({ id: ID.reservation });

		const failing = await listening({ fetchFull: true }, () => problem(403, 'forbidden'));
		const lost = await failing.deliver(signed(body), body);
		expect(lost.result.workflowData![0][0].json).toMatchObject({
			id: ID.event,
			reservation: null,
			reservationError: 'This connection is not allowed to do that',
		});
	});
});
