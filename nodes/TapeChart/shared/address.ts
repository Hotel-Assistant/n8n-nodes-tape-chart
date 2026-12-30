/** The PMS address rules. They live in one place because the credential and every request obey them. */

const API_PATH = '/api/v1';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function parseUrl(text: string): URL | null {
	try {
		return new URL(text);
	} catch {
		return null;
	}
}

export function isLocalHost(hostname: string): boolean {
	return LOCAL_HOSTS.has(hostname.toLowerCase());
}

/**
 * The PMS address as typed by a person, reduced to what requests are built on: no trailing slash,
 * no `/api/v1`. Throws a sentence a person can act on.
 */
export function pmsBaseUrl(typed: unknown): string {
	const url = parseUrl(typeof typed === 'string' ? typed.trim() : '');
	if (!url) {
		throw new Error(
			'The PMS address is not a valid URL. Write it in full, for example https://pms.example.com',
		);
	}
	if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalHost(url.hostname))) {
		throw new Error(
			'The PMS address must start with https://. Plain http is accepted for localhost only, because the connection code would travel unprotected',
		);
	}
	if (url.username || url.password) {
		throw new Error('The PMS address must not contain a user name or a password');
	}
	let path = url.pathname.replace(/\/+$/, '');
	if (path.endsWith(API_PATH)) path = path.slice(0, -API_PATH.length);
	return url.origin + path;
}

export function apiUrl(baseUrl: unknown, path: string): string {
	return `${pmsBaseUrl(baseUrl)}${API_PATH}${path}`;
}

/** True when `target` may receive the connection code: the same scheme, host and port as the PMS address. */
export function isSameOrigin(baseUrl: unknown, target: string): boolean {
	try {
		return new URL(target).origin === new URL(pmsBaseUrl(baseUrl)).origin;
	} catch {
		return false;
	}
}

/** Why the PMS would refuse this webhook address, or null when it looks deliverable. */
export function webhookUrlProblem(address: string): string | null {
	const url = parseUrl(address);
	if (!url) return 'it is not a valid URL';
	if (url.protocol !== 'https:') return 'it does not start with https://';
	if (url.port !== '') return 'it uses a port other than 443';
	const host = url.hostname.toLowerCase();
	const lastLabel = host.split('.').pop() ?? '';
	if (host.startsWith('[') || /^\d+$/.test(lastLabel))
		return 'it is an IP address, not a public name';
	if (!host.includes('.') || ['localhost', 'local', 'internal'].includes(lastLabel)) {
		return 'it is reachable only inside your network';
	}
	return null;
}
