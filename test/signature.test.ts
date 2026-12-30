import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { isSignatureValid } from '../nodes/TapeChart/shared/signature';

// The example the API document of the PMS gives to everyone who writes a receiver
const SECRET = 'whsec_test';
const NOW = 1_700_000_000;
const BODY = Buffer.from('{"a":1}');
const HEADERS = {
	'webhook-id': '4be2c1a0-7d3e-4f59-8a6b-2c9d0e1f3a57',
	'webhook-timestamp': String(NOW),
	'webhook-signature': 'v1,69BaZxZNulc2c4nYS5rF4ZhqJhh6LpaEDimtCPbEiuY=',
};
const valid = (headers: object = {}, body = BODY, now = NOW, secret = SECRET) =>
	isSignatureValid(secret, { ...HEADERS, ...headers }, body, now);

describe('the signature', () => {
	it('of the published example is right', () => expect(valid()).toBe(true));
	it('is wrong for a changed body', () => expect(valid({}, Buffer.from('{"a":2}'))).toBe(false));
	it('is wrong for the same JSON written differently', () =>
		expect(valid({}, Buffer.from('{"a": 1}'))).toBe(false));
	it('is wrong for another event ID', () => expect(valid({ 'webhook-id': 'x' })).toBe(false));
	it('is wrong with another secret', () => expect(valid({}, BODY, NOW, 'whsec_other')).toBe(false));
	it('is good for 300 seconds either way, not longer', () => {
		expect(valid({}, BODY, NOW + 300)).toBe(true);
		expect(valid({}, BODY, NOW - 300)).toBe(true);
		expect(valid({}, BODY, NOW + 301)).toBe(false);
		expect(valid({}, BODY, NOW - 301)).toBe(false);
	});
	it('may stand among several', () => {
		const good = HEADERS['webhook-signature'];
		const other = `v1,${Buffer.alloc(32).toString('base64')}`;
		expect(valid({ 'webhook-signature': `${other} ${good}` })).toBe(true);
		expect(valid({ 'webhook-signature': `${good} ${other}` })).toBe(true);
		expect(valid({ 'webhook-signature': `${other} ${other}` })).toBe(false);
	});
	it.each([
		['no header', undefined],
		['an empty header', ''],
		['another version', HEADERS['webhook-signature'].replace('v1', 'v2')],
		['no version', HEADERS['webhook-signature'].slice(3)],
		['rubbish', 'v1,%%%'],
	])('is refused with %s', (_name, signature) =>
		expect(valid({ 'webhook-signature': signature })).toBe(false),
	);
	it('is never right without a secret', () => {
		// an empty key would make a signature anyone can compute
		const forged = createHmac('sha256', '')
			.update(`${HEADERS['webhook-id']}.${NOW}.`)
			.update(BODY)
			.digest('base64');
		for (const secret of ['', 'whsec_']) {
			expect(valid({ 'webhook-signature': `v1,${forged}` }, BODY, NOW, secret)).toBe(false);
		}
	});
});
