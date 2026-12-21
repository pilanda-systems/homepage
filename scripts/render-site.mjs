#!/usr/bin/env node
// Renders pilanda-homepage into static files for hosting/Dockerfile.
//
//   node scripts/render-site.mjs <pilanda-homepage checkout> <output-dir>
//
// Works on a DISPOSABLE checkout: routes and public files that the repo's own
// scripts/public-site-policy.ts does not list are deleted before the build, so
// a page that is not released cannot end up in the bundle. Then the app is
// built, every public page is rendered once and the result goes to <output-dir>.
// Any check that fails stops the run and the live site stays as it is.

import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const [appArg, outArg] = process.argv.slice(2);
if (!appArg || !outArg) throw new Error("usage: render-site.mjs <app-checkout> <output-dir>");
const app = resolve(appArg);
const out = resolve(outArg);
const inApp = (...parts) => join(app, ...parts);

const PAGES = {
  "/": "index.html",
  "/anfrage": "anfrage.html",
  "/impressum": "impressum.html",
  "/datenschutz": "datenschutz.html",
  "/agb": "agb.html",
  "/einkaufsbedingungen": "einkaufsbedingungen.html",
};
const LEGAL_PAGES = ["impressum.html", "datenschutz.html", "agb.html", "einkaufsbedingungen.html"];
const SITEMAP = "https://pilanda.systems/ https://pilanda.systems/anfrage";

// Must never reach the public output, whatever happens upstream.
const FORBIDDEN_FILE = /^\/(downloads|stempel|logo)\/|visitenkarte|briefpapier|corporate-design|praesentation|faq-wissen|fehler-\d|\/(avv|sla)\b/i;
const FORBIDDEN_TEXT = /lovable|gptengineer|gpt-eng|supabase|sb_secret_/i;
// Headings of the AVV template in pilanda-contracts.ts: customer contracts stay private.
const CONTRACT_MARKER = /Technische und organisatorische Maßnahmen|Anlage 3 · Unterauftragsverarbeiter/;

function policyList(name) {
  const policy = readFileSync(inApp("scripts/public-site-policy.ts"), "utf8");
  // Ends at "] as const": file names such as sitemap[.]xml.ts contain brackets.
  const block = policy.match(new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\] as const`));
  if (!block) throw new Error(`public-site-policy.ts: ${name} is gone, adapt this script`);
  return [...block[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

function keepOnly(dir, kept) {
  for (const path of kept) if (!existsSync(inApp(path))) throw new Error(`${path}: listed in the policy but missing`);
  for (const name of readdirSync(inApp(dir))) {
    if (!kept.includes(`${dir}/${name}`)) rmSync(inApp(dir, name), { recursive: true });
  }
}

function prune() {
  keepOnly("src/routes", policyList("publicRouteFiles"));
  keepOnly("public", policyList("publicStaticFiles"));
  rmSync(inApp("src/routeTree.gen.ts"), { force: true });
  rmSync(inApp(".env"), { force: true });
}

function build() {
  const result = spawnSync("bun", ["run", "build"], {
    cwd: app,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, NITRO_PRESET: "node-server", NODE_ENV: "production" },
  });
  if (result.status !== 0) throw new Error("build failed");
}

async function render() {
  const port = "3997";
  const base = `http://127.0.0.1:${port}`;
  const server = spawn("node", [".output/server/index.mjs"], {
    cwd: app,
    stdio: "ignore",
    env: { ...process.env, PORT: port, HOST: "127.0.0.1", NODE_ENV: "production" },
  });
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        await fetch(`${base}/robots.txt`);
        break;
      } catch (error) {
        if (attempt > 80) throw error;
        await new Promise((done) => setTimeout(done, 250));
      }
    }
    const pages = {};
    for (const [path, file] of Object.entries(PAGES)) {
      const response = await fetch(base + path);
      if (response.status !== 200) throw new Error(`${path} answered ${response.status}`);
      pages[file] = await response.text();
    }
    const sitemap = await fetch(`${base}/sitemap.xml`);
    if (sitemap.status !== 200) throw new Error(`/sitemap.xml answered ${sitemap.status}`);
    pages["sitemap.xml"] = await sitemap.text();
    const listed = [...pages["sitemap.xml"].matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort().join(" ");
    if (listed !== SITEMAP) throw new Error(`sitemap lists ${listed || "nothing"}, adapt this script`);
    const missing = await fetch(`${base}/diese-seite-gibt-es-nicht`);
    if (missing.status !== 404) throw new Error(`unknown page answered ${missing.status}`);
    pages["404.html"] = await missing.text();
    return pages;
  } finally {
    server.kill();
  }
}

function filesBelow(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesBelow(path) : [path];
  });
}

function publish(pages) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(inApp(".output/public"), out, { recursive: true });
  for (const [file, html] of Object.entries(pages)) {
    mkdirSync(dirname(join(out, file)), { recursive: true });
    writeFileSync(join(out, file), html);
  }
  for (const file of filesBelow(out)) {
    const served = file.slice(out.length).replaceAll("\\", "/");
    if (FORBIDDEN_FILE.test(served)) throw new Error(`forbidden file in output: ${served}`);
    if (!/\.(html|js|css|txt|xml)$/.test(file)) continue;
    const text = readFileSync(file, "utf8");
    if (FORBIDDEN_TEXT.test(text)) throw new Error(`vendor or secret marker in ${served}`);
    if (CONTRACT_MARKER.test(text)) throw new Error(`contract template text in ${served}`);
  }
  for (const file of LEGAL_PAGES) {
    if (/entwurf/i.test(pages[file])) throw new Error(`${file} is marked as a draft`);
  }
}

prune();
build();
publish(await render());
console.log(`site written to ${out}`);
