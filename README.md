# CHIPS

[Project site](https://cianmanrun.github.io/chipchip/)

An independent proposal to fund potato chip deliveries to AI teams with creator fees. The public directory shows proposed destinations. It does not represent partnerships or confirmed deliveries.

Follow [@NotThoseChips](https://x.com/NotThoseChips) on X. The new contract address has yet to be announced. The manually funded first order has been paid to SP3ND. Recurring purchasing is not enabled. The packaging is a concept. Public office descriptions, credits and map tiles support the directory.

## Local preview

Run `python server.py --open` with Python 3.9+ or double-click `start.cmd` on Windows. The local server listens at http://127.0.0.1:8746/.

## Publication

Pushes to main publish via GitHub Actions with the Pages base path. To preview the static build use `python pages/build.py dist/chipchip --base /chipchip` with a fresh output directory, then `python -m http.server 8123 --bind 127.0.0.1 --directory dist` and visit http://127.0.0.1:8123/chipchip/.

Data comes from the public JSON files under `data`. The first render embeds the same state in `site/index.html`. The build checks that the two copies agree. Publish verified events only. Keep credentials outside this repository.

## First paint

The Pages build embeds the core stylesheet, route adapter and UI scripts in each document. The publishing workflow then runs `python pages/prerender.py dist --base /chipchip` with Playwright and Chrome to include the rendered content and navigation in the initial response. This step uses the built project files offline. If a route fails to render, publication stops. To test the same static fallback locally, install Playwright and Google Chrome and run the renderer against the fresh build directory, e.g. `python pages/prerender.py dist/chipchip --base /chipchip`, before serving it.

## Pre-launch order

Pages projects the reviewed public fields in `operations/pilot.json` into the order,
office, transaction and receipt views. Keep the underlying data templates empty.
No credentials, recipient contacts, internal checkout IDs or delivery tracking
details belong in this file. Verify the merchant status and payment signature
before advancing the shipment timeline. Use UTC timestamps from confirmed events.
The quote includes tax and delivery. A paid order is not confirmation of shipment.

The CA channel remains independent. When activating the worker, reconcile the
first deposit, swap and purchase together. An overlapping partial ledger fails
the build to prevent double counting. Keep the same treasury and check the queue
before publishing a new journal. The next proposed stop is not a shipping approval.
