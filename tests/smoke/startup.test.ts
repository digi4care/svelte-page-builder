import net from 'node:net';
import { existsSync } from 'node:fs';
import { spawn, type ChildProcess, execSync } from 'node:child_process';
import { describe, expect, it, vi } from 'vite-plus/test';

const ROOT = process.cwd();
const SSR_DIR = `${ROOT}/examples/ssr`;

type SsrDepsPresencePredicate = () => boolean;
type SsrDepsInstaller = () => void;

function ssrDepsPresent(): boolean {
	return (
		existsSync(`${SSR_DIR}/node_modules/svelte-page-builder`) &&
		existsSync(`${SSR_DIR}/node_modules/vite-plus`) &&
		existsSync(`${SSR_DIR}/node_modules/.bin/vp`)
	);
}

function installSsrDeps(): void {
	execSync('bun install --frozen-lockfile', { cwd: SSR_DIR, stdio: 'inherit' });
}

function ensureSsrDeps(
	present: SsrDepsPresencePredicate = ssrDepsPresent,
	install: SsrDepsInstaller = installSsrDeps
): void {
	if (present()) return;
	install();
}

async function getFreePort(): Promise<number> {
	const { promise, resolve, reject } = Promise.withResolvers<number>();
	const server = net.createServer();
	server.unref();
	server.on('error', reject);
	server.listen(0, '127.0.0.1', () => {
		const address = server.address();
		if (!address || typeof address === 'string') {
			server.close(() => reject(new Error('unable to allocate ephemeral port')));
			return;
		}
		const { port } = address;
		server.close((error) => {
			if (error) reject(error);
			else resolve(port);
		});
	});
	return promise;
}

async function waitForReady(
	url: string,
	timeoutMs = 30_000,
	fetchImpl: (input: string, init?: RequestInit) => Promise<Response> = fetch
): Promise<Response> {
	const start = Date.now();
	let lastError: unknown;
	while (Date.now() - start < timeoutMs) {
		const remaining = timeoutMs - (Date.now() - start);
		if (remaining <= 0) break;
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), Math.min(remaining, 5_000));
		try {
			const response = await fetchImpl(url, { signal: controller.signal });
			if (response.ok) {
				clearTimeout(timer);
				return response;
			}
			lastError = new Error(`HTTP ${response.status}`);
			void response.body?.cancel();
		} catch (error) {
			lastError = error;
		} finally {
			clearTimeout(timer);
		}
		// Genuine readiness polling delay; fake timers cannot advance server startup.
		const { promise, resolve } = Promise.withResolvers<void>();
		setTimeout(resolve, 200);
		await promise;
	}
	throw new Error(`server did not become ready at ${url}: ${String(lastError)}`);
}

function startDevServer(cwd: string, port: number): { child: ChildProcess; output: () => string } {
	let output = '';
	const child = spawn('vp', ['dev', '--port', String(port), '--strictPort', '--bypass-lock'], {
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
	child.on('error', (error) => {
		output += `\n[spawn error] ${error.stack ?? String(error)}\n`;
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
	// Genuine process teardown delay.
	const { promise, resolve } = Promise.withResolvers<void>();
	setTimeout(resolve, 1_000);
	await promise;
	try {
		process.kill(-child.pid, 'SIGKILL');
	} catch {
		// already exited
	}
	child.unref();
}

describe('startup regression', () => {
	it('SSR dependency guard skips install when required deps exist', () => {
		let installCount = 0;
		ensureSsrDeps(
			() => true,
			() => {
				installCount++;
			}
		);
		expect(installCount).toBe(0);
	});
	it('waitForReady reports repeated non-OK responses as HTTP status and cancels bodies', async () => {
		const cancel = vi.fn<() => void>();
		const fetchImpl = vi.fn<() => Promise<Response>>(
			async () => ({ ok: false, status: 503, body: { cancel } }) as unknown as Response
		);
		// Genuine readiness polling delay in waitForReady cannot be deterministically skipped.
		await expect(waitForReady('http://example.test/', 250, fetchImpl)).rejects.toThrow(/HTTP 503/);
		expect(cancel).toHaveBeenCalled();
	});

	it('SSR dependency guard invokes installer once when required deps are missing', () => {
		let installCount = 0;
		ensureSsrDeps(
			() => false,
			() => {
				installCount++;
			}
		);
		expect(installCount).toBe(1);
	});

	it('root playground starts and serves its expected page', async () => {
		const port = await getFreePort();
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
		ensureSsrDeps();
		const port = await getFreePort();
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
