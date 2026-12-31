[![EDU-SHARE — One library. Many campuses. Open the live project.](docs/campus.svg)](https://edushare.officialtips527.workers.dev/)

<p align="center">
  <strong><a href="https://edushare.officialtips527.workers.dev/">Open live project ↗</a></strong> &nbsp; · &nbsp;
  <a href="https://edushare.officialtips527.workers.dev/#register">Create an account</a> &nbsp; · &nbsp;
  <a href="https://edushare.officialtips527.workers.dev/#login">Sign in</a> &nbsp; · &nbsp;
  <a href="#run-on-cloudflare">Deploy your own</a>
</p>

<p align="center">
  <a href="https://github.com/rishav-84ya/EDU-SHARE-A-Targeted-Knowledge-Exchange-Platform/actions/workflows/checks.yml"><img src="https://github.com/rishav-84ya/EDU-SHARE-A-Targeted-Knowledge-Exchange-Platform/actions/workflows/checks.yml/badge.svg?branch=main" alt="EDU-SHARE automated checks"></a>
</p>

**EDU-SHARE** brings course materials from different campuses into one searchable library. A teacher can publish lecture notes once. Students can find them by subject or semester, preview the file and keep it on a personal reading list.

## Take a tour

[![Walkthrough of a teacher sharing binary search tree notes and a student finding and saving them](docs/tour.gif)](https://edushare.officialtips527.workers.dev/)

*Recorded locally with sample accounts and materials. Select the walkthrough to open the live library.*

| [Study as a student](https://edushare.officialtips527.workers.dev/#register) | [Share as a teacher](https://edushare.officialtips527.workers.dev/#register) |
| --- | --- |
| Filter by campus, department, course, subject or semester. | Add a department, course or subject for your campus. |
| Preview PDFs and text files, download notes and save favorites. | Publish up to five files together, totaling up to 10 MiB. |
| Follow a university to see new uploads on your dashboard. | Review uploads on your dashboard and remove your own files. |

Choose **Student** or **Teacher** when you register. If your college is missing, select **My college is not listed** and enter its name. Roles and affiliations are self-declared.

![Animated illustration of Campus exchange](docs/project-motion.svg)

## How the live site works

![Browser to Cloudflare Worker to SQLite-backed Durable Object](docs/flow.svg)

The [Worker](worker.js) serves the [web interface](public/) and forwards API requests to a Durable Object. Its SQLite database stores the academic catalog, user accounts, saved items and uploaded files. The [PHP alternative](router.php) uses MariaDB and shares the same [queries](queries.json) and [integration tests](tests/app.test.mjs).

[Check service health](https://edushare.officialtips527.workers.dev/health) · [View test runs](https://github.com/rishav-84ya/EDU-SHARE-A-Targeted-Knowledge-Exchange-Platform/actions) · [Report an issue](https://github.com/rishav-84ya/EDU-SHARE-A-Targeted-Knowledge-Exchange-Platform/issues)

## Run on Cloudflare

The Worker serves the interface and API together. Wrangler configures static assets and a SQLite-backed Durable Object named CAMPUS. The first API request initializes a demo university with courses and subjects. No database identifiers, account credentials or PHP server are required.

1. Use Node.js 24. From the repository root run the commands below.
2. Choose the Cloudflare account that owns the officialtips527 subdomain. Check that the edushare Worker is the intended target before deploying.
3. After deployment, check /health for version 2 and teacherRegistration. Open /api/state to verify database initialization. Register a teacher, publish a small PDF and use a separate student session to save and download it.

```sh
npm ci
npm test
npm run check
npx wrangler login
npm run deploy
```

For Git integration, connect this repository to the edushare Worker in Workers Builds. Use branch `main`, the repository root, Node 24, build command `npm ci && npm test && npm run check` and deploy command `npx wrangler deploy`. GitHub checks alone do not deploy.

For local development run `npm run dev`. Keep production secrets out of source control.

## Alternative PHP setup

Use PHP 8.4 with PDO MySQL and a fresh MariaDB database. Import `project.sql` once, then `seed.sql` once for sample academic records. Provide DB_USER and DB_PASSWORD through the server environment and set DB_DSN to a value such as `mysql:host=127.0.0.1;dbname=edu;charset=utf8mb4`.

```sh
php -d upload_max_filesize=10M -d post_max_size=12M -S 127.0.0.1:8080 -t public router.php
```

This server is for development. For hosting use HTTPS, a public-only document root and route application requests through router.php with PHP-FPM. Never serve the repository root.

## Data and upgrade notes

- Use a new database. Back up legacy records and uploads privately. The old account dump is excluded from this version. Treat credentials from earlier commits as exposed, reset affected passwords and review historical copies before inviting users.
- The two backends use separate stores. There is no automatic import or sync. Plan a private migration and validate record counts, file ownership and saved items before switching existing users.
- Edit schema.sql and seed.sql then run `node generate.mjs` to regenerate project.sql and sqlite.json. On an existing v2 MariaDB installation, apply the new CREATE TABLE IF NOT EXISTS catalog_owners statement from project.sql before updating PHP. The Worker automatically adds the ownership table without reseeding existing records.
- Both runtimes use queries.json and config.json. Old page links redirect to the new views. Use the new API for writes. Legacy PHP form handlers have been retired.
- One upload accepts up to five files totaling 10 MiB. PDF, plain text and Office documents receive basic format checks. Downloads require a session. Store only trusted documents until malware scanning is in place.
- This configuration is sized for a campus pilot. One Durable Object handles the catalog and file chunks. Before a wider rollout, configure abuse limits, test backup restoration, review staff permissions and load-test real file volumes.

## Verification

`npm test` starts a temporary local Worker and checks static files, access boundaries, registration, sign-in, uploads, favorites, notifications, downloads and ownership. The same suite accepts TEST_ORIGIN pointing to a disposable local PHP instance with seeded data. It creates test users and files. Never point it at real data.

`npm run check` bundles the Worker and checks its bindings without publishing.

---

<p align="center">
  <a href="https://github.com/rishav-84ya"><img src="https://raw.githubusercontent.com/rishav-84ya/rishav-84ya/main/art/rishav.png" width="54" height="54" alt="Rishav Chaurasiya pixel portrait"></a><br>
  <strong>Rishav Chaurasiya</strong><br>
  <a href="https://github.com/rishav-84ya">GitHub profile · @rishav-84ya</a> &nbsp; · &nbsp; <a href="https://github.com/rishav-84ya/EDU-SHARE-A-Targeted-Knowledge-Exchange-Platform">Repository</a> &nbsp; · &nbsp; <a href="https://github.com/rishav-84ya?tab=repositories">All projects</a>
</p>
