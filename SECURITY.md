# Security Policy

## Supported versions

`svelte-page-builder` is currently at version `0.0.1` and does not yet have a formal version-support policy. Security reports are reviewed on a best-effort basis by the maintainer.

## Reporting a vulnerability

Please **do not open a public issue** to report a suspected security vulnerability, and do not post exploit details or proof-of-concept code in public discussions.

1. **Use GitHub private vulnerability reporting if it is available.** On the repository's [Security tab](https://github.com/digi4care/svelte-page-builder/security), check **Advisories** for a **Report a vulnerability** button. If it is enabled, submit your report there.
2. **If private vulnerability reporting is not enabled**, open a minimal issue on the [issue tracker](https://github.com/digi4care/svelte-page-builder/issues) asking the maintainers for a private channel — **without describing the vulnerability or including reproduction details**.

There is currently no dedicated security email address or guaranteed response-time SLA. Please allow the maintainer reasonable time to investigate and coordinate a fix before disclosing details publicly.

### What to include

- A clear description of the issue and its potential impact.
- The affected package version or Git commit, and the entry point involved (`svelte-page-builder` editor vs. `svelte-page-builder/runtime`).
- Steps to reproduce, ideally with a minimal Svelte/SvelteKit example.
- Any relevant configuration, such as custom components, custom fields, or HTML/URL values passed into blocks.

## Context for reporters

`svelte-page-builder` is a stateless Svelte 5 page builder:

- The package manages a document tree and renders registered components. The host application owns persistence, authentication, authorization, file-upload transport, and versioning.
- Areas worth reporting include the editor and renderer, server-side rendering (`/runtime`), custom components/fields, document validation, and vulnerable dependencies.
- If an issue depends on a host application's backend or upload endpoint, it may belong with that application — but report it if you are unsure, and the maintainer can help triage whether the package played a role.
