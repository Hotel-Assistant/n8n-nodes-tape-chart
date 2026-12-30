import { describe, expect, it } from 'vitest';

import { handlers, properties } from '../nodes/TapeChart/operations';
import coverage from './api-coverage.json';
import operations from './api-operations.json';
import { ID, run, type FakePms } from './harness';
import { parametersOf, samples } from './samples';

const pms: FakePms = () => ({ body: { id: ID.other, items: [], next: null } });

const pattern = (path: string) => new RegExp(`^${path.replace(/\{\w+\}/g, '[^/]+')}$`);

describe('the operations of the node', () => {
	const inNode = Object.entries(handlers).flatMap(([resource, group]) =>
		Object.keys(group).map((operation) => `${resource}:${operation}`),
	);

	it('are the ones a person can choose', () => {
		const offered = properties
			.filter((field) => field.name === 'operation')
			.flatMap((field) =>
				(field.options ?? []).map(
					(option) =>
						`${field.displayOptions?.show?.resource?.[0]}:${(option as { value: string }).value}`,
				),
			);
		expect(offered.sort()).toEqual([...inNode].sort());
	});

	it('are the ones on the coverage list, each with an example', () => {
		const listed = [...Object.values(coverage.covered), ...Object.keys(coverage.needsNewerPms)];
		expect(listed.sort()).toEqual([...inNode].sort());
		expect([...new Set(samples.map(([key]) => key))].sort()).toEqual([...inNode].sort());
	});

	it('leave no API operation unexplained', () => {
		const said = [coverage.covered, coverage.usedInside, coverage.out].flatMap((group) =>
			Object.keys(group),
		);
		// sorted and compared whole: nothing missing, nothing invented, nothing twice
		expect(said.sort()).toEqual(operations.map(({ id }) => id).sort());
	});

	it.each(samples)('%s asks the address it stands for', async (key, parameters) => {
		const id = Object.entries(coverage.covered).find(([, value]) => value === key)?.[0];
		const expected =
			operations.find((operation) => operation.id === id) ??
			(coverage.needsNewerPms as Record<string, { method: string; path: string }>)[key];
		const { sent, error } = await run([parametersOf(key, parameters)], pms, { eventId: ID.event });
		expect(error).toBeUndefined();
		expect(sent).toHaveLength(1);
		expect(sent[0].method).toBe(expected.method);
		expect(sent[0].path).toMatch(pattern(expected.path));
		// the property goes in one place only
		if ('propertyId' in parameters) {
			const inAddress = ['GET', 'DELETE'].includes(sent[0].method);
			expect(sent[0].qs.propertyId).toBe(inAddress ? ID.property : undefined);
			expect(sent[0].body?.propertyId).toBe(inAddress ? undefined : ID.property);
		}
	});
});
