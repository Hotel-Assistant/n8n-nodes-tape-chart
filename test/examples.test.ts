import type { INode, INodeProperties } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { handlers } from '../nodes/TapeChart/operations';
import { TapeChart } from '../nodes/TapeChart/TapeChart.node';
import { TapeChartTrigger } from '../nodes/TapeChart/TapeChartTrigger.node';

interface Exported {
	nodes: INode[];
	connections: Record<string, { main: Array<Array<{ node: string }>> }>;
}

const files = Object.entries(
	import.meta.glob<Exported>('../examples/*.json', { eager: true, import: 'default' }),
);

it('there are seven', () => expect(files).toHaveLength(7));

describe.each(files)('%s', (_file, workflow) => {
	it('carries nothing of the n8n it was made in', () => {
		expect(Object.keys(workflow).sort()).toEqual(['connections', 'name', 'nodes', 'settings']);
		for (const node of workflow.nodes) {
			expect(Object.keys(node).sort()).toEqual(
				['id', 'name', 'parameters', 'position', 'type', 'typeVersion'].sort(),
			);
		}
	});

	it('connects nodes that exist', () => {
		const names = workflow.nodes.map((node) => node.name);
		for (const [from, { main }] of Object.entries(workflow.connections)) {
			expect(names).toContain(from);
			for (const { node } of main.flat()) expect(names).toContain(node);
		}
	});

	it('notifies within the rules of the PMS', () => {
		const started = workflow.nodes.some(({ type }) => type.endsWith('.tapeChartTrigger'));
		for (const { parameters } of workflow.nodes) {
			if (parameters.resource !== 'staff') continue;
			expect(`${parameters.title} ${parameters.text}`).not.toMatch(/https?:\/\/|www\./i);
			// without the trigger there is no event to make the key from
			if (!started) expect(parameters.idempotencyKey).not.toBe('');
		}
	});

	// n8n's node fails for one of two events that arrive at the same moment, and that event is lost
	it('has no Remove Duplicates behind the trigger', () => {
		if (!workflow.nodes.some(({ type }) => type.endsWith('.tapeChartTrigger'))) return;
		expect(workflow.nodes.map(({ type }) => type)).not.toContain('n8n-nodes-base.removeDuplicates');
	});

	it('uses fields and operations our nodes have', () => {
		for (const { type, parameters } of workflow.nodes) {
			if (!type.startsWith('n8n-nodes-tape-chart.')) continue;
			const isTrigger = type.endsWith('Trigger');
			const { properties } = (isTrigger ? new TapeChartTrigger() : new TapeChart()).description;
			const names = properties.map((field: INodeProperties) => field.name);
			for (const name of Object.keys(parameters)) expect(names).toContain(name);
			if (!isTrigger) {
				expect(handlers[String(parameters.resource)]).toHaveProperty(String(parameters.operation));
			}
		}
	});
});

describe('the filter of example 6', () => {
	const [, workflow] = files.find(([file]) => file.includes('/06-'))!;
	const filter = JSON.stringify(workflow.nodes.find(({ name }) => name === 'Became Certain Now'));

	it('reads the status before the change where the PMS puts it', () => {
		expect(filter).toContain('$json.data.previousStatus');
		expect(filter).not.toContain('$json.previousStatus');
	});
});

// the PMS sends every amount without a sign: { kind: 'refund', amount: 40 }
it('example 3 knows a refund by its kind', () => {
	const [, workflow] = files.find(([file]) => file.includes('/03-'))!;
	const filter = JSON.stringify(workflow.nodes.find(({ name }) => name === 'Is a Refund'));
	expect(filter).toContain('$json.data.kind');
	expect(filter).not.toContain('$json.data.amount');
});
