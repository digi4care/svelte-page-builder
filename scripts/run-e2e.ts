import { GenericContainer } from 'testcontainers';

const builder = GenericContainer.fromDockerfile(process.cwd(), 'Dockerfile.e2e');
console.log('Building E2E container image (cached by Docker)...');
const image = await builder.build('svelte-page-builder-e2e', { deleteOnExit: false });

const container = await image
	.withCommand(['tail', '-f', '/dev/null'])
	.withWorkingDir('/app')
	.withStartupTimeout(300_000)
	.start();

console.log(`Container started: ${container.getId()}`);

let exitCode = 1;
try {
	const result = await container.exec(['bun', 'run', 'test:e2e:playwright'], {
		workingDir: '/app',
		env: { CI: '1' }
	});
	process.stdout.write(result.stdout);
	process.stderr.write(result.stderr);
	exitCode = result.exitCode;
} finally {
	await container.stop({ remove: true, removeVolumes: true });
}

console.log(`E2E exit code: ${exitCode}`);
process.exit(exitCode);
