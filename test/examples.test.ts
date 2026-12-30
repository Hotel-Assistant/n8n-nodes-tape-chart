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
