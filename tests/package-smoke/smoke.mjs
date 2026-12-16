import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const directory = mkdtempSync(join(tmpdir(), 'svelte-page-builder-pack-'));
try {
	execFileSync('bun', ['pm', 'pack', '--ignore-scripts', '--destination', directory], {
		encoding: 'utf8'
	});
	const archiveName = readdirSync(directory).find((file) => file.endsWith('.tgz'));
	if (!archiveName) throw new Error('Package archive was not created.');
	const archive = join(directory, archiveName);
	const files = execFileSync('tar', ['-tf', archive], { encoding: 'utf8' });
	for (const required of [
		'package/dist/index.js',
		'package/dist/index.d.ts',
		'package/dist/runtime/index.js',
		'package/dist/styles.css'
	]) {
		if (!files.includes(required)) throw new Error(`Package missing ${required}`);
	}
	console.log('Package smoke passed.');
} finally {
	rmSync(directory, { recursive: true, force: true });
}
