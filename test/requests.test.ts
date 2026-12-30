import type { IDataObject } from 'n8n-workflow';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TapeChartApi } from '../credentials/TapeChartApi.credentials';
import { listSearch } from '../nodes/TapeChart/methods/lists';
import { CREDENTIALS, ID, loader, problem, run, type FakePms } from './harness';
import { parametersOf } from './samples';

const payment = (more: IDataObject = {}) =>
	parametersOf('folio:recordPayment', {
		reservationId: ID.reservation,
		amount: 50,
		currency: 'EUR',
		...more,
	});
const cancel = parametersOf('reservation:cancel', { reservationId: ID.reservation });
const list = (more: IDataObject) => parametersOf('reservation:getAll', more);
const ok: FakePms = () => ({ body: { id: ID.other } });
const keys = (sent: Array<{ headers: IDataObject }>) =>
	sent.map(({ headers }) => headers['Idempotency-Key']);

describe('the idempotency key', () => {
	it('comes from the event, the node and the item', async () => {
		const { sent } = await run([payment(), payment()], ok, { eventId: ID.event });
		expect(keys(sent)).toEqual([`${ID.event}-${ID.node}-0`, `${ID.event}-${ID.node}-1`]);
	});

	it('is the same when the event arrives twice', async () => {
		const first = await run([payment()], ok, { eventId: ID.event, executionId: '1' });
		const second = await run([payment()], ok, { eventId: ID.event, executionId: '2' });
		expect(keys(first.sent)).toEqual(keys(second.sent));
	});

	it('differs between the passes of a loop', async () => {
		const { sent } = await run([payment()], ok, { eventId: ID.event, run: 2 });
		expect(keys(sent)).toEqual([`${ID.event}-${ID.node}-0-r2`]);
	});

	it.each([
		['a payment', payment()],
		[
			'a block',
			parametersOf('block:create', {
				unitId: ID.other,
				from: '2030-05-10',
				to: '2030-05-11',
				reason: 'x',
			}),
		],
		['a guest', parametersOf('guest:create', { firstName: 'Test' })],
		[
			'a message',
			parametersOf('message:sendTemplate', { reservationId: ID.reservation, templateId: ID.other }),
		],
		[
			'a note',
			parametersOf('reservation:appendNote', { reservationId: ID.reservation, text: 'x' }),
		],
		[
			'a notification',
			parametersOf('staff:notify', { recipient: 'everyone', title: 'x', text: 'x' }),
		],
	])('is required for %s when no event started the workflow', async (_name, parameters) => {
		const { sent, error } = await run([parameters], ok);
		expect(error?.message).toBe('Idempotency Key is required here');
		expect(sent).toEqual([]);
	});

	it('typed by a person wins', async () => {
		const { sent } = await run([payment({ idempotencyKey: ' order-7 ' })], ok, {
			eventId: ID.event,
		});
		expect(keys(sent)).toEqual(['order-7']);
	});

	it('typed the same for two items stops before the second is lost', async () => {
		const same = payment({ idempotencyKey: 'order-7' });
		const { sent, error } = await run([same, same], ok);
		expect(error?.message).toBe('Items 0 and 1 have the same Idempotency Key');
		expect(sent).toHaveLength(1);
	});

	it('falls back to the execution where a repeat does no harm', async () => {
		const { sent } = await run([cancel], ok, { executionId: '77' });
		expect(keys(sent)).toEqual([`77-${ID.node}-0`]);
	});

	it('is not made up for a guest event, whose keys the PMS keeps for good', async () => {
		const { sent } = await run(
			[parametersOf('guest:recordEvent', { guestId: ID.other, eventName: 'review_left' })],
			ok,
		);
		expect(keys(sent)).toEqual([undefined]);
	});
});

describe('a notification to the staff', () => {
	const notify = (more: IDataObject) =>
		parametersOf('staff:notify', { title: 'Late', text: 'Room 12', ...more });

	it('reaches everyone only when that was chosen', async () => {
		const forgotten = await run([notify({})], ok, { eventId: ID.event });
		expect(forgotten.error?.message).toContain('Role ID is empty');
		expect(forgotten.sent).toEqual([]);

		const { sent } = await run([notify({ recipient: 'everyone' })], ok, {
			eventId: ID.event,
		});
		expect(sent[0].body).toEqual({
			to: { everyone: true },
			title: 'Late',
			text: 'Room 12',
		});
	});

	it.each([
		[{ title: 'x'.repeat(81) }, 'Title is 81 characters long, the PMS takes at most 80'],
		[{ text: 'x'.repeat(301) }, 'Text is 301 characters long, the PMS takes at most 300'],
		[{ text: ' ' }, 'Text is empty'],
	])('is not cut or sent empty', async (more, message) => {
		const { sent, error } = await run([notify({ recipient: 'everyone', ...more })], ok, {
			eventId: ID.event,
		});
		expect(error?.message).toContain(message);
		expect(sent).toEqual([]);
	});
});

describe('a write with nothing to say', () => {
	it.each([
		['reservationChange:discard', { changeId: ID.other }],
		['reservation:checkIn', {}],
	])('%s still sends a body, which the PMS asks for', async (key, more) => {
		const { sent, error } = await run(
			[parametersOf(key, { reservationId: ID.reservation, ...more })],
			ok,
		);
		expect(error).toBeUndefined();
		expect(sent[0].body).toEqual({});
		expect(sent[0].headers['Content-Type']).toBe('application/json');
	});
});

describe('long lists', () => {
	const pages: FakePms = ({ qs }) => {
		const start = Number(qs.cursor ?? 0);
		const size = Math.min(Number(qs.limit), 450 - start);
		return {
			body: {
				items: Array.from({ length: size }, (_, i) => ({ n: start + i })),
				next: start + size < 450 ? String(start + size) : null,
			},
		};
	};

	it('are read to the end', async () => {
		const { output, sent } = await run([list({ returnAll: true })], pages);
		expect(output.map(({ json }) => json.n)).toEqual(Array.from({ length: 450 }, (_, i) => i));
		expect(sent.map(({ qs }) => [qs.limit, qs.cursor])).toEqual([
			[200, undefined],
			[200, '200'],
			[200, '400'],
		]);
	});

	it('stop at the limit', async () => {
		const { output, sent } = await run([list({ limit: 210 })], pages);
		expect(output).toHaveLength(210);
		expect(sent.map(({ qs }) => qs.limit)).toEqual([200, 10]);
	});

	it('that repeat a page are an error, not an endless loop', async () => {
		const { error } = await run([list({ returnAll: true })], () => ({
			body: { items: [{}], next: 'a' },
		}));
		expect(error?.message).toBe('The PMS repeated a page of the list');
	});

	it('of guests are read by 50', async () => {
		const { sent } = await run(
			[parametersOf('guest:getAll', { q: 'Test', returnAll: true })],
			pages,
		);
		expect(sent[0].qs.limit).toBe(50);
	});
});

describe('refusals', () => {
	const conflict = problem(409, 'conflict', {
		detail: 'the folio is closed',
		reason: 'folio_closed',
	});

	it('say what, why and the request ID', async () => {
		const { error } = await run([payment()], () => conflict, { eventId: ID.event });
		expect(error?.message).toBe('The PMS refused this: the folio is closed');
		expect(error?.description).toBe('Reason: folio_closed\nRequest ID: req-1');
	});

	it('name the wrong field', async () => {
		const { error } = await run([cancel], () =>
			problem(400, 'validation_failed', { errors: [{ path: 'penalty', message: 'required' }] }),
		);
		expect(error?.description).toContain('penalty: required');
	});

	it('become data when the node continues on errors, and the other items go on', async () => {
		const { output } = await run(
			[cancel, cancel],
			(_sent, count) => (count === 1 ? conflict : { body: { id: 'x' } }),
			{
				continueOnFail: true,
			},
		);
		expect(output[0]).toMatchObject({
			json: {
				error: 'The PMS refused this: the folio is closed',
				reason: 'folio_closed',
				status: 409,
				requestId: 'req-1',
			},
			pairedItem: { item: 0 },
		});
		expect(output[1]).toMatchObject({ json: { id: 'x' }, pairedItem: { item: 1 } });
	});

	it('say that a newer PMS is needed', async () => {
		const note = parametersOf('reservation:appendNote', {
			reservationId: ID.reservation,
			text: 'x',
		});
		const { error } = await run([note], () => problem(404, 'not_found'), {
			eventId: ID.event,
		});
		expect(error?.description).toContain('needs a newer PMS version');
	});

	it.each([
		['send_limit_reached', '60 notifications an hour'],
		['already_sent_today', 'On Error to Continue'],
		['guest_unreachable', 'no usable email or phone'],
		['guest_contact_unconfirmed', 'changed by a connection'],
		['messages_test_only', 'test mode'],
		['notes_full', '4000 characters'],
	])('say what to do about %s', async (reason, advice) => {
		const template = parametersOf('message:sendTemplate', {
			reservationId: ID.reservation,
			templateId: ID.other,
		});
		const { error, sent } = await run([template], () => problem(409, 'conflict', { reason }), {
			eventId: ID.event,
		});
		expect(sent).toHaveLength(1);
		expect(error?.description).toContain(advice);
	});

	it('say that the outcome is unknown and give the key to repeat with', async () => {
		for (const answer of [problem(504, 'server_error'), new Error('socket hang up')]) {
			const { error, sent } = await run([payment()], () => answer, { eventId: ID.event });
			expect(sent).toHaveLength(1);
			expect(error?.description).toContain(`same idempotency key: ${ID.event}-${ID.node}-0`);
		}
	});

	it('keep saying so when n8n knows the network error by its code', async () => {
		const reset = Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' });
		const { output } = await run([payment()], () => reset, {
			eventId: ID.event,
			continueOnFail: true,
		});
		expect(output[0].json.error).toBe(
			'The PMS did not answer, so it is not known whether the change was made: read ECONNRESET',
		);
	});

	it.each(['..', 'abc', '../guests'])(
		'stop %s from becoming part of the address',
		async (reservationId) => {
			const { sent, error } = await run([parametersOf('reservation:get', { reservationId })], ok);
			expect(error?.message).toContain('Reservation is not an ID');
			expect(sent).toEqual([]);
		},
	);
});

describe('too many requests', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());
	const busy = (seconds: string) => ({
		...problem(429, 'rate_limited'),
		headers: { 'retry-after': seconds },
	});

	it('wait as long as the PMS says and repeat with the same key', async () => {
		const running = run([cancel], (_sent, count) => (count === 1 ? busy('7') : { body: {} }));
		await vi.advanceTimersByTimeAsync(6_900);
		await vi.advanceTimersByTimeAsync(200);
		const { sent, error } = await running;
		expect(error).toBeUndefined();
		expect(sent).toHaveLength(2);
		expect(keys(sent)[0]).toBe(keys(sent)[1]);
	});

	it('are an error when the wait is long or never ends', async () => {
		const long = await run([cancel], () => busy('600'));
		expect(long.sent).toHaveLength(1);
		expect(long.error?.message).toContain('Too many requests');

		const endless = run([cancel], () => busy('1'));
		await vi.advanceTimersByTimeAsync(10_000);
		expect((await endless).sent).toHaveLength(4);
	});
});

describe('the connection code', () => {
	const sign = async (baseUrl: string, options: object) =>
		await new TapeChartApi().authenticate({ ...CREDENTIALS, baseUrl }, options as never);

	it('goes to the PMS, and never along a redirect', async () => {
		const signed = await sign('https://pms.example.com/api/v1/', {
			url: 'https://pms.example.com/api/v1/me',
		});
		expect(signed).toMatchObject({
			headers: { Authorization: 'Bearer not-a-real-code' },
			disableFollowRedirect: true,
		});
		const { error, sent } = await run([cancel], () => ({
			statusCode: 308,
			headers: { location: 'https://elsewhere.example.com' },
		}));
		expect(sent).toHaveLength(1);
		expect(error?.message).toBe('The PMS address redirects somewhere else');
	});

	it.each([
		{ url: 'https://elsewhere.example.com/api/v1/me' },
		{ url: 'http://pms.example.com/api/v1/me' },
		{ url: 'https://pms.example.com:8443/api/v1/me' },
		{ url: 'https://pms.example.com.evil.example/' },
		{ url: '/api/v1/me', baseURL: 'https://elsewhere.example.com' },
		{ uri: 'https://elsewhere.example.com/api/v1/me' },
	])('does not go to %o', async (options) => {
		await expect(sign('https://pms.example.com', options)).rejects.toThrow('was not sent');
	});

	it('needs https, except on this computer', async () => {
		for (const good of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://[::1]:3000']) {
			await expect(sign(good, { url: `${good}/api/v1/me` })).resolves.toBeTruthy();
		}
		for (const bad of [
			'http://pms.example.com',
			'http://192.168.1.5',
			'http://localhost.example.com',
			'ftp://x',
			'',
			'pms.example.com',
		]) {
			await expect(sign(bad, { url: `${bad}/api/v1/me` })).rejects.toThrow('PMS address');
		}
	});
});

describe('the dropdowns', () => {
	it('search rooms of the chosen property here', async () => {
		const { context, sent } = loader(
			() => ({
				body: {
					items: [
						{ id: 'a', number: '101' },
						{ id: 'b', number: '202' },
					],
				},
			}),
			ID.property,
		);
		expect(await listSearch.searchUnits.call(context, '20')).toEqual({
			results: [{ name: '202', value: 'b' }],
		});
		expect(sent[0].qs).toEqual({ propertyId: ID.property });
	});

	it('search reservations in the PMS, page by page', async () => {
		const { context, sent } = loader(() => ({
			body: {
				items: [
					{
						id: 'a',
						number: '123456789',
						guest: { id: 'g' },
						checkIn: '2030-05-10',
						checkOut: '2030-05-12',
					},
				],
				next: 'p2',
			},
		}));
		expect(await listSearch.searchReservations.call(context, '123', 'p1')).toEqual({
			results: [{ name: '123456789 · Guest · 2030-05-10 – 2030-05-12', value: 'a' }],
			paginationToken: 'p2',
		});
		expect(sent[0].qs).toEqual({ q: '123', limit: 50, cursor: 'p1' });
	});

	it('offer only templates that may be sent', async () => {
		const template = { name: 'Welcome', locale: 'en', kind: 'transactional', baseTemplateId: null };
		const { context } = loader(() => ({
			body: {
				items: [
					{ id: 'a', ...template },
					{ id: 'b', ...template, kind: 'marketing' },
					{ id: 'c', ...template, baseTemplateId: 'a' },
				],
			},
		}));
		expect(
			(await listSearch.searchTemplates.call(context)).results.map(({ value }) => value),
		).toEqual(['a']);
	});
});
