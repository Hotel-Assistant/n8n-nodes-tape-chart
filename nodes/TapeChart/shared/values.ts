/** Turning what people and expressions put into fields into what the API takes. Pure, so it is tested alone. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** IDs become part of the address, so anything that is not an ID is refused before it is sent. */
export function toId(value: unknown, label: string): string {
	const id = typeof value === 'string' ? value.trim() : '';
	if (id === '') throw new Error(`${label} is empty. Choose one, or give its ID`);
	if (!UUID.test(id)) throw new Error(`${label} is not an ID: "${id.slice(0, 60)}"`);
	return id;
}

export function toOptionalId(value: unknown, label: string): string | undefined {
	return value === undefined || value === null || value === '' ? undefined : toId(value, label);
}

const asText = (value: unknown): string => {
	if (typeof value === 'string') return value.trim();
	if (value instanceof Date) return value.toISOString();
	const dateTime = value as { toISO?: () => string | null } | null | undefined;
	return typeof dateTime?.toISO === 'function' ? (dateTime.toISO() ?? '') : '';
};

/** The calendar day as written. No time zone is applied: a hotel night is a date, not a moment. */
export function toDay(value: unknown, label: string): string {
	const text = asText(value);
	const day = /^(\d{4}-\d{2}-\d{2})(?:$|[T ])/.exec(text)?.[1];
	if (!day) throw new Error(`${label} must be a date written as YYYY-MM-DD`);
	return day;
}

export function toOptionalDay(value: unknown, label: string): string | undefined {
	return value === undefined || value === null || value === '' ? undefined : toDay(value, label);
}

/** A day, or a moment with its offset. A moment without one could mean two different hours. */
export function toDayOrMoment(value: unknown, label: string): string | undefined {
	const text = asText(value);
	if (text === '') return undefined;
	if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
	if (/^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})$/.test(text)) return text;
	throw new Error(
		`${label} must be a date (YYYY-MM-DD) or a time with an offset (2026-10-10T08:00:00+02:00)`,
	);
}

/** `6, 9`, `[6, 9]` or a single number. Empty means no children. */
export function toAges(value: unknown): number[] {
	const parts = Array.isArray(value)
		? value
		: String(value ?? '')
				.replace(/^\[|\]$/g, '')
				.split(',')
				.map((part) => part.trim())
				.filter((part) => part !== '');
	return parts.map((part) => {
		const age = typeof part === 'number' ? part : Number(part);
		if (part === '' || part === null || !Number.isInteger(age) || age < 0 || age > 17) {
			throw new Error('Child Ages must be whole numbers from 0 to 17, separated by commas');
		}
		return age;
	});
}

export function toDays(value: unknown, label: string): string[] {
	const parts = Array.isArray(value) ? value : String(value ?? '').split(',');
	return parts.filter((part) => part !== '').map((part) => toDay(part, label));
}

/** Staff and guests write a booking number with dashes, spaces or a `#`. */
export function toBookingNumber(value: unknown): string {
	const digits = String(value ?? '').replace(/[\s#-]/g, '');
	if (!/^\d{1,20}$/.test(digits)) throw new Error('Booking Number must contain digits only');
	return digits;
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

export function toJson<T>(value: unknown, label: string, isRight: (parsed: unknown) => boolean): T {
	const parsed = typeof value === 'string' ? parseJson(value) : value;
	if (parsed === undefined) throw new Error(`${label} is not valid JSON`);
	if (!isRight(parsed)) throw new Error(`${label} does not have the expected shape`);
	return parsed as T;
}

export const isPlainObject = (value: unknown): boolean =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** Refused here rather than cut: half a sentence to the staff is worse than an error. */
export function toText(value: unknown, label: string, max: number): string {
	const text = String(value ?? '').trim();
	if (text === '') throw new Error(`${label} is empty`);
	if (text.length > max) {
		throw new Error(`${label} is ${text.length} characters long, the PMS takes at most ${max}`);
	}
	return text;
}
