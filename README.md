# Rollcall

Private group albums for campus organizations. Next.js Pages Router, strict TypeScript, Tailwind and Supabase. The public landing and pricing pages run without credentials.

## Local setup

Use Node 24 and npm. From the directory containing package.json, run in PowerShell

```powershell
npm.cmd ci
Copy-Item .env.example .env.local
```

### Add profile pictures to an existing project

Use only `supabase/migrations/add_profile_avatars.sql` for this upgrade. Do not rerun `supabase/schema.sql` on an existing project. No additional keys are needed.

1. Confirm the target project and backup. Check that the avatars bucket and profiles.avatar_path column do not already exist. Review custom storage.objects policies for broad grants across buckets.
2. In SQL Editor run the complete migration once, including BEGIN and COMMIT. It adds a nullable field, index, private bucket and policies in one transaction. Existing accounts start with initials. If an existing object conflicts, investigate the conflict before retrying. Do not drop existing data.
3. Verify that avatars is private with a 5,000,000 byte limit and JPEG-only storage. The browser accepts JPG, PNG and WebP up to 5 MB and exports a square 512 px JPEG. Transparent pixels become white.
4. Run `npm.cmd run dev` with the existing Supabase settings for a migrated test project. At /profile choose the camera, select a photo, drag or adjust sliders, save and reload. Replace and remove the image. Check that old files disappear from Storage. Verify avatar visibility using two group members and an unrelated account.
5. Signed links issued by the app last five minutes. Previously issued URLs or downloaded copies may outlive membership. Storage and profile changes are separate requests. Interrupted operations can leave unlinked objects. Reconcile these through the Storage API after verifying they are no longer referenced. The client decodes and re-encodes images. Direct API requests can bypass client checks, so add trusted content validation for untrusted uploads.

### Configure a fresh Supabase project

1. Create a project at https://supabase.com/dashboard and choose its region. Before registering any users, open SQL Editor, create a query, paste the entire contents of supabase/schema.sql and run once as the project owner. This initial migration assumes a fresh project and installs the profile trigger for future signups. Then apply the profile picture migration above.
2. Under Storage, verify memories is private with a 52428800 byte limit. The project's global limit must also permit 50 MiB. Leave the bucket private.
3. In Authentication, enable email/password signups and email confirmation. Set minimum password length to at least eight. Under URL Configuration set Site URL to http://localhost:3000 and add http://localhost:3000/** to redirect URLs. Use the standard confirmation URL in the confirmation template so it preserves the destination. Configure transactional SMTP before external use.
4. From Connect or API settings copy the project URL and publishable key into .env.local. Only these two browser-visible settings are used.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

Never use a service-role or secret key. Restart after changing environment variables.

```powershell
npm.cmd run dev
```

Open http://localhost:3000. Stop dev with Ctrl+C before running the following checks and serving the production build.

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd start
```

## Vercel

1. Commit this directory as the repository root, including the lockfile, .env.example and migration. Exclude .env.local, node_modules and .next. Push to a private Git repository.
2. In Vercel choose Add New → Project, import that repository, select Next.js and Node 24.x, and set the root to the directory containing package.json. Use npm ci for install and npm run build for build. Leave output directory automatic.
3. Add both NEXT_PUBLIC variables for Production. Use a separate migrated Supabase project for previews. Deploy and copy the stable HTTPS origin.
4. In Supabase change Site URL to that origin and add the exact origin followed by /** to the redirect allowlist. Remove unused origins. Redeploy after any public environment changes.
5. Run the live checks below before inviting an organization.

## Live acceptance checks

- Open /dashboard signed out. Confirm login opens. Register an owner, verify email and create a group and album. Add photos and a short video. Check playback and downloads on a phone.
- In another browser open a copied private album URL as an unrelated user. Verify no group data appears. Open the QR invite and verify membership. Also test signup via invite with email confirmation in a fresh session.
- As a member upload, comment, react and delete your own content. Verify owner uploads are protected. As owner remove a member upload, rotate the invite and remove the member. Reload the other session and verify the old link and private files are inaccessible. A removed user can rejoin with a still-valid link, so rotate when removing access.
- Import a small nested ZIP and a folder. Check destination, preview paths, results and downloads. Try an invalid JPEG and an oversized file. Verify the reported failures.

## Source map

- pages/_app.tsx loads style.css. pages/[[...route]].tsx serves /, /pricing, /signup, /login, /invite/[inviteCode], /dashboard, /profile, /import, /groups/new, /groups/[groupId], its /settings and /albums/[albumId] paths.
- components/Public.tsx contains marketing and auth. Workspace.tsx handles profiles, groups, settings and album lists. Gallery.tsx handles private previews, lightbox, downloads and discussions. Upload.tsx handles batch uploads and migration.
- lib/db.ts contains the client and data helpers. lib/import.ts isolates ZIP and folder mapping and file checks.
- supabase/schema.sql initializes Postgres and Storage. test.ts runs redirect, ZIP and PostgreSQL tests using PGlite with mock auth and storage schemas. These tests do not run the hosted services or simulate browser interactions.
- package.json, package-lock.json, tsconfig.json, css.d.ts, next-env.d.ts, eslint.config.mjs and postcss.config.mjs provide build configuration.

## Data and security

Profiles reference Auth users. Groups have one owner who is the administrator. Group creation inserts the membership and invite atomically. Joining uses an opaque UUID code. Members can share invites and create albums. Owners alone rotate links, rename groups, remove others and delete albums. Owners cannot leave. Albums use the most recent photo as cover with video fallback.

Media, comments and reactions use composite foreign keys to prevent cross-group references. Each user has one reaction per item. Import jobs hold batch totals and final counts. SQL policies authorize reads and mutations independently of browser navigation. Private storage checks the group/user/media UUID path against accessible metadata. The server returns a shell for protected URLs. Private data loads after browser authentication. A previously downloaded copy cannot be revoked.

## Practical limits and next work

- Pricing is illustrative. No payments, plan quotas or separate delegated admins. Landing photography loads from images.unsplash.com. Replace with organization-owned images before launch if desired.
- ZIP input up to 512 MiB is read in browser memory. Prefer extracted folders on phones. Each distinct supported folder path becomes a new album named with slash separators, up to 160 characters. Root files use Imported photos. Reimports can duplicate content. No proprietary metadata is assumed. Unsupported entries are skipped. Keep the tab open. Progress is by file. No background retry.
- JPEG, PNG, WebP, MP4, MOV and WebM are supported up to 50 MiB per file. Playback depends on browser codecs. Album ZIP download is limited to 250 MiB of originals. Gallery previews fetch originals on demand. Add thumbnails, video transcoding, resumable uploads and pagination for larger deployments.
- Storage enforces MIME declarations and byte limits. Client signature checks can be bypassed. Before broad public release add trusted server-side decoding, malware scanning, quotas and rate limits. Use only trusted exports. Storage and SQL operations cannot commit together. Interrupted uploads, concurrent album deletions and failed requests can leave missing or orphaned objects. Add reconciliation and durable job recovery.
- Validate against a real SWSH export, test hosted Auth, RLS and Storage with two accounts, and establish backups and restore drills covering both database and media before relying on this as an archive.
