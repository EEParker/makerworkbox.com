# Private Cloudflare deployment plan

## Runtime

1. Build the dashboard, CAD tools, Label Planner and Cut Optimizer as static assets. Keep JavaScript, model data, fonts and WASM outside the Worker bundle.
2. Run the Cullenect model in a browser worker using the generator suite's pinned OpenSCAD WASM runtime. Keep label settings, the library and ordinary exports on the device.
3. Require authentication for assets and uploads. Allow a desktop slicer to retrieve a single project by its temporary URL without a browser session.
4. Use one SQLite-backed Durable Object per transfer. Store 512 KiB chunks, limit projects to 96 MiB and verify the ZIP index without extracting its contents. Check the expiry on each request. An alarm removes the data after five minutes. A download already in progress gets up to two more minutes to finish.

## Before switching sites

- Back up the existing library with **Back up library**. Use **Restore library** on the new site in each browser that needs those labels. Restore replaces the local library. Bed settings are separate.
- Export Cut Optimizer projects before changing origins. Browser storage belongs to the site and browser profile.
- Keep the current site available for rollback. Test an HF label, a Gridfinity label and a stacked plate in the target slicer before retiring it.

## Private deployment

1. Run the [root setup and verification steps](../../README.md). Use Node.js 24 and the repository's pinned cf CLI.
2. Run `npx cf auth whoami` and confirm the target account. For interactive use, sign in with `npx cf auth login` if needed. Use keyring storage.
3. Create a separate, untracked secrets file outside the checkout containing only `WORKSHOP_PASSWORD` with a unique random printable ASCII password of at least 20 characters. Use a different password from local testing. The username is `maker`.
4. After authorizing deployment, use `npx cf deploy --prebuilt --secrets-file <path>` with the output verified by `npm run check`. Confirm the Worker has no public routes, preview URLs or workers.dev address. Never deploy dist directly. An assets-only deployment omits the access check.
5. When a private hostname is approved, configure its HTTPS route separately. Check that anonymous requests to the homepage, WASM and upload endpoint are denied. Confirm the desktop slicer can reach the temporary URL without a browser login. An additional Access policy or private network must accommodate the desktop client.
6. The Worker configuration disables logs, invocation logs, traces and Workers Logpush. Exclude transfer paths from any separate zone, proxy or account access logs before adding a route. Anyone with the exact URL can fetch that project until expiry. Use local downloads for sensitive models.

## Capacity and verification

The build test checks [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) against the assembled files and checks the SQLite binding and private routing settings. The local integration tests cover browser-only exports, upload validation, anonymous access, chunk reconstruction and expiry.

Running the Worker first makes every asset request count against the account's daily request budget. The [Durable Objects free allowance](https://developers.cloudflare.com/durable-objects/platform/pricing/) also limits requests, duration, storage and database operations. The service does not require R2 or a paid Workers plan. Local checks cannot establish production CPU usage or traffic. If the Worker quota runs out, the private app may be unavailable until the quota resets.
