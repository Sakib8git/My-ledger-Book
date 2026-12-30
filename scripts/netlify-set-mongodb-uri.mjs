#!/usr/bin/env node
/**
 * Copies MONGODB_URI from .env.local to the linked Netlify site as a secret variable.
 *
 *   node scripts/netlify-set-mongodb-uri.mjs            (add or update)
 *   node scripts/netlify-set-mongodb-uri.mjs --dry-run  (check everything, send nothing)
 *   node scripts/netlify-set-mongodb-uri.mjs --not-secret
 *       Free Netlify plans can't store secrets (they need explicit scopes, a paid feature),
 *       so this stores a normal, production-only variable. Still server-side only.
 *
 * Uses the Netlify CLI login on this computer (run `npx netlify-cli login` first if needed)
 * and the site linked in .netlify/state.json. The value is never printed.
 */
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const env = readFileSync(join(root, '.env.local'), 'utf8');
const uri = env.match(/^MONGODB_URI=(.*)$/m)?.[1]?.trim();
if (!uri || /<[^>]+>/.test(uri) || !/^mongodb(\+srv)?:\/\//.test(uri)) {
  fail('MONGODB_URI in .env.local is missing or still has a placeholder. Run: npm run set-mongodb-password');
}

const statePath = join(root, '.netlify', 'state.json');
if (!existsSync(statePath)) fail('This folder is not linked to a Netlify site (.netlify/state.json is missing).');
const { siteId } = JSON.parse(readFileSync(statePath, 'utf8'));

const configPath = [
  process.env.APPDATA && join(process.env.APPDATA, 'netlify', 'Config', 'config.json'),
  join(homedir(), 'Library', 'Preferences', 'netlify', 'config.json'),
  join(homedir(), '.config', 'netlify', 'config.json'),
].find((p) => p && existsSync(p));
const config = configPath ? JSON.parse(readFileSync(configPath, 'utf8')) : {};
const token = process.env.NETLIFY_AUTH_TOKEN || config.users?.[config.userId]?.auth?.token;
if (!token) fail('Not logged in to Netlify on this computer. Run: npx netlify-cli login');

const api = async (method, path, body) => {
  const res = await fetch(`https://api.netlify.com/api/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, json: text ? JSON.parse(text) : null };
};

const site = await api('GET', `/sites/${siteId}`);
if (!site.ok) fail(`Could not read the Netlify site (HTTP ${site.status}).`);
const accountId = site.json.account_id;
console.log(`Netlify site: ${site.json.name} (${site.json.url})`);

const dryRun = process.argv.includes('--dry-run');
const envPath = `/accounts/${accountId}/env/MONGODB_URI?site_id=${siteId}`;
const describe = (v) =>
  `secret: ${v.is_secret === true}, contexts: ${(v.values ?? []).map((x) => x.context).join(', ') || 'none'}, scopes: ${(v.scopes ?? []).join(', ') || 'none'}`;

// Production context only: that is where the live API runs (secrets also refuse "all").
// Scopes are left to Netlify's default (choosing them needs a paid plan); it includes Functions.
const secret = !process.argv.includes('--not-secret');
const variable = {
  key: 'MONGODB_URI',
  is_secret: secret,
  values: [{ context: 'production', value: uri }],
};

// One variable per key: look it up first, then update it in place or create it once.
const existing = await api('GET', envPath);
if (existing.ok) console.log(`Existing MONGODB_URI found (${describe(existing.json)}).`);
else if (existing.status === 404) console.log('MONGODB_URI is not set on this site yet.');
else fail(`Could not check the existing variable (HTTP ${existing.status}).`);

if (dryRun) {
  console.log(`Dry run: would ${existing.ok ? 'update' : 'create'} MONGODB_URI as a production-only ${secret ? 'secret' : 'normal variable'}. .env.local value looks valid. Nothing was sent.`);
  process.exit(0);
}

const result = existing.ok ? await api('PUT', envPath, variable) : await api('POST', `/accounts/${accountId}/env?site_id=${siteId}`, [variable]);
if (!result.ok) fail(`Netlify refused the ${existing.ok ? 'update' : 'creation'} (HTTP ${result.status}): ${result.json?.message ?? 'unknown error'}`);

// Read it back (Netlify never returns secret values, only metadata).
const check = await api('GET', envPath);
if (!check.ok) fail(`Saved, but could not read the variable back (HTTP ${check.status}).`);
const contexts = (check.json.values ?? []).map((x) => x.context);
const scopes = check.json.scopes ?? [];
const verified = check.json.is_secret === secret && contexts.includes('production') && (scopes.length === 0 || scopes.includes('functions'));
console.log(`MONGODB_URI ${existing.ok ? 'updated' : 'created'}: ${describe(check.json)}.`);
if (!verified) fail('Netlify stored the variable, but not as requested for production functions. Check it in the Netlify UI.');
console.log(`Verified: Netlify accepted MONGODB_URI as a ${secret ? 'secret' : 'normal variable'} for the production context.`);
console.log('Next: redeploy production (npx netlify-cli deploy --build --prod) so the function picks it up.');
