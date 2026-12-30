#!/usr/bin/env node
/**
 * Puts the MongoDB Atlas database user's password into MONGODB_URI in .env.local.
 *
 *   node scripts/set-mongodb-password.mjs
 *
 * - The password is typed or pasted at a hidden prompt; it is never printed.
 * - Special characters (@ : / ? # % and so on) are percent-encoded, as MongoDB requires.
 * - The connection is tested before anything is saved; a password Atlas rejects is not saved.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';

const ENV_PATH = fileURLToPath(new URL('../.env.local', import.meta.url));
const LINE = /^MONGODB_URI=(mongodb(?:\+srv)?:\/\/)([^:@/]+):([^@]*)@(.*)$/m;

function readEnv() {
  const text = readFileSync(ENV_PATH, 'utf8');
  const match = text.match(LINE);
  if (!match) {
    console.error('MONGODB_URI in .env.local must look like mongodb+srv://<user>:<db_password>@<host>/ledger_book?...');
    process.exit(1);
  }
  const [, scheme, user, , rest] = match;
  const dbName = (text.match(/^MONGODB_DB_NAME=(.*)$/m)?.[1] ?? '').trim() || 'ledger_book';
  return { text, scheme, user, rest, dbName };
}

function promptHidden(question) {
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    // Piped input (e.g. from a password manager CLI): first line is the password.
    return new Promise((resolve) => {
      let data = '';
      stdin.setEncoding('utf8');
      stdin.on('data', (chunk) => (data += chunk));
      stdin.on('end', () => resolve(data.split(/\r?\n/)[0]));
    });
  }
  return new Promise((resolve) => {
    process.stdout.write(question);
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    let value = '';
    const finish = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off('data', onData);
      process.stdout.write('\n');
      resolve(value);
    };
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return finish();
        if (ch === '\u0003') {
          stdin.setRawMode(false);
          process.stdout.write('\nCancelled. Nothing was changed.\n');
          process.exit(130);
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value.length) {
            value = [...value].slice(0, -1).join('');
            process.stdout.write('\b \b');
          }
          continue;
        }
        if (ch < ' ') continue;
        value += ch;
        process.stdout.write('*');
      }
    };
    stdin.on('data', onData);
  });
}

/** Connects and checks that the user can work in the ledger database. Never logs the URI. */
async function testConnection(uri, dbName) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15_000, appName: 'ledger-book-setup' });
  try {
    await client.connect();
    const db = client.db(dbName);
    await db.command({ ping: 1 });
    await db.listCollections({}, { nameOnly: true }).toArray();
    const status = await client.db('admin').command({ connectionStatus: 1 });
    const roles = (status.authInfo?.authenticatedUserRoles ?? []).map((r) => `${r.role}@${r.db}`);
    return { ok: true, roles };
  } catch (error) {
    const text = `${error?.codeName ?? ''} ${error?.message ?? ''}`;
    if (/auth|bad auth|Authentication failed/i.test(text)) return { ok: false, kind: 'auth' };
    if (/ENOTFOUND|querySrv|ENODATA/i.test(text)) return { ok: false, kind: 'dns' };
    if (/Server selection timed out|ECONNREFUSED|ETIMEDOUT|ReplicaSetNoPrimary|whitelist|access list/i.test(text) || error?.name === 'MongoServerSelectionError') {
      return { ok: false, kind: 'network' };
    }
    return { ok: false, kind: 'other', name: error?.name ?? 'Error' };
  } finally {
    await client.close().catch(() => {});
  }
}

const env = readEnv();
console.log(`Ledger Book: set the password for MongoDB user "${env.user}" (database ${env.dbName}).`);
console.log('Paste or type the password, then press Enter. It stays hidden.\n');

const ATTEMPTS = process.stdin.isTTY ? 3 : 1; // piped input can only be read once
for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
  const password = await promptHidden('Password: ');
  if (!password) {
    console.log('No password entered. Nothing was changed.');
    process.exit(1);
  }
  const uri = `${env.scheme}${env.user}:${encodeURIComponent(password)}@${env.rest}`;
  process.stdout.write('Testing the connection to Atlas... ');
  const result = await testConnection(uri, env.dbName);

  if (result.ok || result.kind === 'network') {
    const current = readFileSync(ENV_PATH, 'utf8');
    writeFileSync(ENV_PATH, current.replace(LINE, `MONGODB_URI=${uri}`));
  }

  if (result.ok) {
    console.log('connected.');
    console.log(`Saved to .env.local. Roles: ${result.roles.join(', ') || 'unknown'}`);
    console.log('\nDone. You can close this window.');
    process.exit(0);
  }
  if (result.kind === 'auth') {
    console.log('Atlas rejected this password. Nothing was saved.');
    if (attempt < ATTEMPTS) console.log('Try again (check for a missing or extra character).\n');
    continue;
  }
  if (result.kind === 'network') {
    console.log('could not reach the cluster.');
    console.log('Saved the password anyway, but it is not verified yet: check Atlas → Network Access');
    console.log("allows this computer's IP address, then restart the app.");
    process.exit(2);
  }
  if (result.kind === 'dns') {
    console.log('the cluster address could not be found. Nothing was saved. Check the host in MONGODB_URI.');
    process.exit(3);
  }
  console.log(`failed (${result.name}). Nothing was saved.`);
  process.exit(4);
}
console.log(ATTEMPTS > 1 ? "Three attempts failed. Reset the password in Atlas → Database Access → Edit, then run this again." : "Nothing was saved.");
process.exit(1);
