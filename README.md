# Frontend deployment on a separate host

This stack builds the React source in `src/` with Node 22 and serves the
compiled files through Caddy. Deploy it on the frontend host after starting the
standalone backend on the AI server. Deploy frontend and backend revisions built for the same API contract.

From the repository root of this frontend repository on its host:

```bash
cp .env.example .env
chmod 600 .env
```

Edit `.env`. Set `FRONTEND_SITE` to the dashboard hostname, `BACKEND_UPSTREAM`
to the backend's HTTPS URL, and `VI_GATEWAY_KEY` to the same random value as the
backend. The gateway key is used inside Caddy and kept out of the frontend bundle.

```bash
docker compose up -d --build
docker compose logs --tail=50 frontend
```

Open the dashboard HTTPS URL and sign in. Create a project, upload a photo, and
open Inspection programs and Results and review to check the hosted routes.
Browser API calls use the dashboard's origin. Caddy sends allowed requests over
HTTPS to the AI server, preserving the same-origin session across the two deployments.

This deployment targets a static frontend with a server-side reverse proxy. A
static-only host must support an equivalent server-side rewrite that can keep the
gateway key private. Use the backend's exact proxy policy for allowed routes.

## Using Vision Studio

Choose **Teach from one photo** for a single reference photo. Capture or upload one
good assembly and Vision Studio will mark candidate parts and show their crops.
Assign a class to each part or group, remove unwanted boxes, and draw any missing
boxes. **Train model** prepares the reviewed labels and fine-tunes YOLO11 Nano. When
training finishes, capture or upload a new photo to see detected classes, counts,
and a pass or fail decision against the reference.

1. Open the dashboard and choose **Sign up**. Enter a workspace name, email and a
   password of at least 15 characters. You land on **Projects**.
2. Select **New project**. Name it, optionally pick a template (Safety gear,
   Manufacturing, Bottling, ...) and list the classes to find. Each class gets a
   color and a number key for labeling.
3. Work through the project steps in the top bar.
   - **Set up** defines what the model will detect and saves the production line,
     station, part number, revision, camera, lighting, capture batch and shift.
   - **Photos** accepts up to 200 photos, skips duplicates and flags blurry images.
     Select photos from another capture session and choose **Reserve for testing**
     to use them for final evaluation.
   - **Label** lets you choose a class (keys 1-9), drag a box around each object, press Enter
     for the next photo, or E for "Nothing here". Changes save automatically.
     Label reserved photos by hand. After a first model exists, the model can suggest
     boxes on the other photos. Review suggestions before starting training.
   - **Train** defaults to YOLO11 Nano for new projects. In **Technical settings**,
     you can switch to RT-DETR R18. Choose a preset and press
     **Start training**. YOLO also offers expert controls for augmentation,
     loss weights and optimization. The trainer reports which split supplied the
     detection score and how many images were in each split.
   - **Test** lets you upload a photo or use a live camera. Choose **Find and count** or
     **Pass / fail check** against a good training photo, and adjust confidence.
   - **Use** lets you download the selected model or create an inspection program
     that uses that exact version. In the program editor, set the zones and expected
     counts, test a draft, and publish it for operators.
4. **Inspect** (top menu) checks parts with any trained model from a photo or camera.
   **Workspace** lists team members and lets you switch workspaces or sign out.

Camera access requires HTTPS or localhost.

## Code map for developers

| Area | Where to change it |
| --- | --- |
| Sign in / sign up | `src/auth/AuthScreen.tsx`, session in `src/context/SessionContext.tsx` |
| Top bar, routing, account menu | `src/App.tsx`, routes in `src/ui/common.tsx` (`/`, `/inspect`, `/team`, `/projects/<org>/<project>/<step>`) |
| Projects dashboard | `src/pages/Dashboard.tsx` |
| Project state and autosave | `src/pages/project/useProject.ts` |
| Steps | `src/pages/steps/{Upload,Label,Train,Test,Use}Step.tsx` |
| Model testing and camera | `src/pages/ModelTester.tsx`, `src/pages/Inspect.tsx` |
| Workspace and team | `src/pages/Team.tsx`, current workspace in `src/context/WorkspaceContext.tsx` |
| Theme colours, radii and shadows | `src/tokens.css` |
| Shared page names, sidebar groups, step labels, statuses and roles | `src/ui/labels.ts` |
| Icons | `src/ui/Icon.tsx` (add one `name: 'path'` line) |
| Labelled building blocks (section titles, stat tiles, status pills, fields, tooltips) | `src/ui/kit.tsx`, `src/ui/kit.css` |
| Page header with icon and breadcrumbs | `src/ui/PageHeader.tsx` (`<PageHeader page="results" />`) |
| Base styles and shared components | `src/theme.css`, `src/studio.css`, `src/workspace.css` |

The API controller validates requests and the workspace session. Training use cases
check reviewed labels and lock a specific dataset revision through the repository.
The worker trains from that snapshot, records which split it evaluated and exports
the checkpoint. Inspection programs use the checkpoint's class list and store a
published revision with the model, thresholds and zone rules. Operators use that
published revision, and reviewed inspection photos can feed the next dataset revision.

## Browser smoke test

Check out `viweb-frontend`, `viweb-ai`, and `viweb-db` side by side. With Node 22 and
Docker Compose available, run these from `viweb-frontend`.

```bash
npm ci
npm exec -- playwright install chromium
npm run test:e2e
```

The test builds both gateways and the business API, applies the sibling database
migrations and uses deterministic HTTP inference. It exercises sign-in, photo
uploads, training requests, operator inspections, review and workspace isolation
through the production Caddyfiles over loopback HTTP. The test project and its
volumes are removed on exit. It uses loopback ports 3100 (frontend) and 8100
(backend gateway), which can be changed with `VIWEB_SMOKE_WEB_PORT` and
`VIWEB_SMOKE_API_PORT`. A local Chromium executable can be selected with
`PLAYWRIGHT_CHROMIUM_EXECUTABLE`.

The frontend CI browser job tests the default `main` refs of the API and database.
Use **Run workflow** with `api_ref` and `db_ref` to test coordinated changes before
they merge. For private sibling repositories, set the frontend repository's
`VIWEB_CI_READ_TOKEN` secret to a token with read-only Contents access to those two
repositories. The job runs for branches in this repository. Fork pull requests run
the regular frontend build.
