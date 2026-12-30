import { createHmac, timingSafeEqual } from 'crypto';

const TOLERANCE_SECONDS = 300;
const SECRET_PREFIX = 'whsec_';

type Headers = Record<string, string | string[] | undefined>;

const header = (headers: Headers, name: string): string => {
	const value = headers[name];
	return typeof value === 'string' ? value : '';
};

/**
 * Standard Webhooks (https://www.standardwebhooks.com): HMAC-SHA256 over `<id>.<timestamp>.<raw body>`.
 * The header may list several signatures; one that matches is enough.
 */
export function isSignatureValid(
	secret: string,
	headers: Headers,
	rawBody: Buffer,
	nowSeconds: number = Date.now() / 1000,
): boolean {
	const id = header(headers, 'webhook-id');
	const timestamp = header(headers, 'webhook-timestamp');
	const given = header(headers, 'webhook-signature');
	if (!id || !/^\d+$/.test(timestamp) || !given) return false;
	if (Math.abs(nowSeconds - Number(timestamp)) > TOLERANCE_SECONDS) return false;

	if (!secret.startsWith(SECRET_PREFIX)) return false;
	const key = Buffer.from(secret.slice(SECRET_PREFIX.length), 'base64');
	if (key.length === 0) return false;

	const expected = createHmac('sha256', key).update(`${id}.${timestamp}.`).update(rawBody).digest();
	return given.split(' ').some((entry) => {
		const comma = entry.indexOf(',');
		if (entry.slice(0, comma) !== 'v1') return false;
		const candidate = Buffer.from(entry.slice(comma + 1), 'base64');
		return candidate.length === expected.length && timingSafeEqual(candidate, expected);
	});
}
