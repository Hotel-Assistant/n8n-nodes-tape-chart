// Looks through every file git knows (or would add) for things that must never be in a public repository.
// A line that is fine on purpose carries nothing special: the patterns below only match real shapes.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const patterns = {
	'connection code': /pmsk_[A-Za-z0-9]{12}_[A-Za-z0-9_-]{20,}/,
	'webhook secret': /whsec_[0-9a-f]{32,}/i,
	'npm token': /npm_[A-Za-z0-9]{30,}|_authToken\s*=\s*[^\s$"']/,
	'GitHub token': /gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}/,
	'Supabase key or project': /sb_(secret|publishable)_[A-Za-z0-9_-]{10,}|[a-z]{20}\.supabase\.co/,
	'signed token': /eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\./,
	'private key': /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
	'AWS key': /AKIA[0-9A-Z]{16}/,
	'n8n export leftovers': /"(instanceId|webhookId|pinData|templateCredsSetupCompleted)"\s*:/,
	'path on a personal computer': /\/(Users|home)\/[a-z][\w.-]*\//,
	'personal email': /[\w.+-]+@(gmail|yahoo|outlook|hotmail|icloud|abv|proton|protonmail)\.\w+/i,
};
const forbiddenFiles = /(^|\/)(\.env(\..*)?|\.npmrc|.*\.pem|.*\.key|database\.sqlite)$/;

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
	encoding: 'utf8',
})
	.split('\0')
	.filter((file) => file && file !== 'package-lock.json');

const found = [];
for (const file of files) {
	if (forbiddenFiles.test(file)) found.push(`${file}: this kind of file must not be here`);
	const lines = readFileSync(file, 'utf8').split('\n');
	lines.forEach((line, index) => {
		for (const [name, pattern] of Object.entries(patterns)) {
			if (pattern.test(line)) found.push(`${file}:${index + 1}: ${name}`);
		}
	});
}

if (found.length > 0) {
	console.error(found.join('\n'));
	process.exit(1);
}
console.log(`${files.length} files, nothing found`);
