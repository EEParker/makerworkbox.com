# Cloudflare deployment

## Runtime

1. Build the dashboard, CAD tools, Label Planner and Cut Optimizer as static assets. Keep JavaScript, model data, fonts and WASM outside the Worker bundle.
2. Run the Cullenect model in a browser worker using the generator suite's pinned OpenSCAD WASM runtime. Keep label settings, the library and ordinary exports on the device.
3. Serve the suite at https://makerworkbox.com/ without sign-in. Limit same-origin 3MF uploads to 10 per minute per IP at each Cloudflare location. Each link permits up to eight downloads before expiry. The archive check restricts filenames and compression methods but does not authenticate model contents.
4. Use one SQLite-backed Durable Object per transfer. Store 512 KiB chunks, limit projects to 96 MiB and verify the ZIP index without extracting its contents. Check the expiry on each request. An alarm removes the data after five minutes. A download already in progress gets up to two more minutes to finish.

## Deployment

1. Follow the [build and verification steps](../../README.md). Run `npx cf auth whoami` to confirm the deployment account.
2. Run `npx cf deploy --prebuilt` after `npm run check`. Confirm the apex is the only domain. Keep workers.dev and preview URLs disabled.
3. Check the dashboard, generators and a slicer transfer over HTTPS. Keep transfer URLs out of separate access logs. Worker logs, traces and Logpush are disabled.

## Capacity and verification

The build test checks [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) against the assembled files and checks the SQLite binding and domain and rate limit settings. The local integration tests cover browser-only exports, upload validation, anonymous access, chunk reconstruction and expiry.

Running the Worker first makes every asset request count against the account's daily request budget. The [Durable Objects free allowance](https://developers.cloudflare.com/durable-objects/platform/pricing/) also limits requests, duration, storage and database operations. The service does not require R2 or a paid Workers plan. Local checks cannot establish production CPU usage or traffic. If the Worker quota runs out, the app may be unavailable until the quota resets.
