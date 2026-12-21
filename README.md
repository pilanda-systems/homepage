# Pilanda Systems — website operations

Hosting for pilanda.systems. The site itself lives in the private repository
`pilanda-systems/pilanda-homepage`. Its workflow `.github/workflows/deploy.yml`
deploys every push to its `main` branch: it checks out this repository for the
files below, renders the site and rolls it out to Azure.

**Language rule:** code, comments and documentation in English; every string a
visitor reads is German.

```
hosting/                        Nginx image that serves the rendered site
hosting/well-known/             security.txt with its policy and acknowledgments
hosting/signature/              the logo mail signatures load by URL
scripts/render-site.mjs         builds pilanda-homepage and renders it to static files
contact-mail/                   former inquiry mailer, no longer used by the site
.github/workflows/security-txt.yml  checks security.txt every Monday
.github/workflows/contact-mail.yml  builds and scans the mail service
```

**How a deploy runs.** In pilanda-homepage, on every push to `main`:

1. Its tests run, and `scripts/export-public-site.ts` checks that public code
   imports nothing that is not released. Both stop the deploy on failure.
2. `scripts/render-site.mjs` from this repository deletes every route and public
   file that `scripts/public-site-policy.ts` there does not list, builds the
   app and renders `/`, `/anfrage`, the four legal pages, `sitemap.xml` and the
   404 page into `site/`. It stops if the sitemap lists more than `/` and
   `/anfrage`, if contract template text, Lovable or Supabase shows up, or if a
   legal page is marked as a draft.
3. The image from `hosting/Dockerfile` is scanned with Trivy and pushed to the
   private registry `pilandahomepage`. The container app `homepage` is updated.

A change in this repository, for example to `hosting/nginx.conf`, goes live
with the next deploy. To deploy it right away, run the workflow "Deploy" in
pilanda-homepage by hand.

**Hosting.** The site runs as the container app `homepage` on Azure Container
Apps in Germany West Central. One replica always runs, so visitors never wait
for a cold start. Nginx keeps no access log and the environment has no log
destination, which the privacy notice relies on. The deploy signs in with the
federated identity `id-homepage-deploy`, without a stored secret. It may push to
the registry and update this one app, nothing else.

**Security contact.** `/.well-known/security.txt` (RFC 9116) names
security@pilanda.systems. Its `Expires` date must be renewed before it passes:
`security-txt.yml` checks every Monday and fails 30 days ahead. Set a new date
at most a year ahead, change the `Stand` of the policy if its text changes, and
merge. A credit for a reporter goes into `security-acknowledgments.txt`.

**Render locally.** Use a throwaway clone, the script deletes files in it:

```bash
git clone <pilanda-homepage> /tmp/site-src
(cd /tmp/site-src && bun install --frozen-lockfile --ignore-scripts)
node scripts/render-site.mjs /tmp/site-src site
```

**The mail service.** The site no longer has a form: contact opens the
visitor's email app. `contact-mail/` still runs as the container app
`contact-mail` in `rg-pilanda-homepage` and can be shut down.

The former Lovable pipeline (`scripts/build-site.mjs`, `sync-web.yml`, the
committed `site/`) is in the history, last at `81858be`.
