// Every operation of the PMS API is either in the node or left out on purpose, with a reason.
//
//   npm run check:api                      checks the two lists in test/ against each other
//   npm run check:api -- openapi.json      also compares them with a document fetched from a PMS
//                                          (GET /api/v1/openapi.json with a connection code)
import { readFileSync } from 'node:fs';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const here = (name) => new URL(`../test/${name}`, import.meta.url);

const known = read(here('api-operations.json'));
const { covered, usedInside, out, needsNewerPms } = read(here('api-coverage.json'));
const problems = [];

const said = [covered, usedInside, out].flatMap((group) => Object.keys(group));
for (const id of new Set(said)) {
	if (said.filter((other) => other === id).length > 1) problems.push(`${id} is listed twice`);
	if (!known.some((operation) => operation.id === id)) problems.push(`${id} is not in the API`);
}
for (const { id } of known) {
	if (!said.includes(id)) problems.push(`${id} is neither in the node nor left out with a reason`);
}

const document = process.argv[2];
if (document) {
	const line = ({ id, method, path }) => `${id} ${method} ${path}`;
	const live = Object.entries(read(document).paths).flatMap(([path, methods]) =>
		Object.entries(methods)
			.filter(([, operation]) => operation.operationId)
			.map(([method, operation]) => ({
				id: operation.operationId,
				method: method.toUpperCase(),
				path,
			})),
	);
	const knownLines = known.map(line);
	const liveLines = live.map(line);
	const newer = Object.values(needsNewerPms).map(({ method, path }) => `${method} ${path}`);
	for (const operation of live) {
		if (knownLines.includes(line(operation))) continue;
		problems.push(
			newer.includes(`${operation.method} ${operation.path}`)
				? `the PMS now has ${line(operation)}: move it from needsNewerPms to covered`
				: `the PMS has ${line(operation)}, the list does not`,
		);
	}
	for (const text of knownLines) {
		if (!liveLines.includes(text)) problems.push(`the list has ${text}, the PMS does not`);
	}
}

if (problems.length > 0) {
	console.error(problems.join('\n'));
	process.exit(1);
}
console.log(
	`${known.length} API operations: ${Object.keys(covered).length} in the node, ${Object.keys(usedInside).length} used inside, ${Object.keys(out).length} left out. ${Object.keys(needsNewerPms).length} more need a newer PMS.`,
);
