import { spawn, type ChildProcess } from 'node:child_process';
import { describe, expect, it } from 'vite-plus/test';

const ROOT = process.cwd();
const SSR_DIR = `${ROOT}/examples/ssr`;

async function waitForReady(url: string, timeoutMs = 30_000): Promise<Response> {
	const start = Date.now();
	let lastError: unknown;
	while (Date.now() - start < timeoutMs) {
		try {
			const response = await fetch(url);
			if (response.ok) return response;
		} catch (error) {
			lastError = error;
		}
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
	throw new Error(`server did not become ready at ${url}: ${String(lastError)}`);
}

function startDevServer(cwd: string, port: number): { child: ChildProcess; output: () => string } {
	let output = '';
	const child = spawn('vp', ['dev', '--port', String(port), '--bypass-lock'], {
		cwd,
		detached: true,
		stdio: ['ignore', 'pipe', 'pipe']
	});
	child.stdout?.on('data', (chunk: Buffer) => {
		output += chunk.toString();
	});
	child.stderr?.on('data', (chunk: Buffer) => {
		output += chunk.toString();
	});
	return { child, output: () => output };
}

async function stopDevServer(child: ChildProcess): Promise<void> {
	if (child.pid == null) return;
	try {
		process.kill(-child.pid, 'SIGTERM');
	} catch {
		child.kill('SIGTERM');
	}
	await new Promise((resolve) => setTimeout(resolve, 1_000));
	try {
		process.kill(-child.pid, 'SIGKILL');
	} catch {
		// already exited
	}
	child.unref();
}

describe('startup regression', () => {
	it('root playground starts and serves its expected page', async () => {
		const port = 4391;
		const { child, output } = startDevServer(ROOT, port);
		try {
			const response = await waitForReady(`http://localhost:${port}/`);
			const html = await response.text();
			expect(html).toContain('Svelte Page Builder playground');
		} catch (error) {
			throw new Error(`${String(error)}\n--- server output ---\n${output()}`, { cause: error });
		} finally {
			await stopDevServer(child);
		}
	}, 60_000);

	it('SSR example starts and serves its expected page', async () => {
		const port = 4392;
		const { child, output } = startDevServer(SSR_DIR, port);
		try {
			const response = await waitForReady(`http://localhost:${port}/`);
			const html = await response.text();
			expect(html).toContain('SSR landing');
		} catch (error) {
			throw new Error(`${String(error)}\n--- server output ---\n${output()}`, { cause: error });
		} finally {
			await stopDevServer(child);
		}
	}, 60_000);
});
