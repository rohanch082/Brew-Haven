#!/usr/bin/env node
/**
 * Local embedded PostgreSQL helper for development.
 *
 *   node scripts/dev-db.mjs start   -> starts a detached daemon (keeps running)
 *   node scripts/dev-db.mjs serve   -> internal daemon process
 *   node scripts/dev-db.mjs stop    -> stops the daemon and PostgreSQL
 *   node scripts/dev-db.mjs status  -> prints whether PostgreSQL is running
 *
 * Production deployments should use a hosted PostgreSQL and only set DATABASE_URL.
 */
import EmbeddedPostgres from 'embedded-postgres';
import dotenv from 'dotenv';
import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env') });

const dataDir = path.join(root, '.pgdata');
const pgDir = path.join(dataDir, 'db');
const pidFile = path.join(dataDir, 'dev-db.pid');
const logFile = path.join(dataDir, 'dev-db.log');
const scriptFile = fileURLToPath(import.meta.url);

const dbUrl = new URL(process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5433/brew_haven?schema=public');
const port = Number(dbUrl.port || 5433);
const user = decodeURIComponent(dbUrl.username || 'postgres');
const password = decodeURIComponent(dbUrl.password || 'postgres');
const database = dbUrl.pathname.replace(/^\//, '') || 'brew_haven';

function portOpen() {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const done = (open) => {
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(700);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

function makePg() {
  return new EmbeddedPostgres({
    databaseDir: pgDir,
    user,
    password,
    port,
    persistent: true,
    autoRehydrateSymlinks: true,
    // Windows defaults to a local code page (e.g. WIN1252). Force UTF-8 so ₹ and
    // accented menu names are stored correctly.
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => {},
    onError: (msg) => {
      if (process.env.DEBUG_DB) console.error(String(msg));
    },
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function serve() {
  fs.mkdirSync(dataDir, { recursive: true });
  const pg = makePg();
  if (!fs.existsSync(path.join(pgDir, 'PG_VERSION'))) {
    console.log('Initialising PostgreSQL data directory...');
    await pg.initialise();
  }
  if (!(await portOpen())) {
    await pg.start();
  }
  try {
    await pg.createDatabase(database);
  } catch (error) {
    const text = String(error?.message || error);
    if (!/already exists|42P04/i.test(text)) console.warn('Database check:', text);
  }
  fs.writeFileSync(pidFile, String(process.pid));
  console.log(`PostgreSQL ready on 127.0.0.1:${port} (database: ${database})`);

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    try {
      await pg.stop();
    } catch {
      /* ignore */
    }
    try {
      fs.rmSync(pidFile, { force: true });
    } catch {
      /* ignore */
    }
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  setInterval(() => {}, 1 << 30);
}

async function start() {
  if (await portOpen()) {
    console.log(`PostgreSQL is already accepting connections on 127.0.0.1:${port}.`);
    return;
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const out = fs.openSync(logFile, 'a');
  const child = spawn(process.execPath, [scriptFile, 'serve'], {
    cwd: root,
    detached: true,
    stdio: ['ignore', out, out],
    windowsHide: true,
  });
  child.unref();

  for (let i = 0; i < 80; i += 1) {
    await sleep(500);
    if (await portOpen()) {
      console.log(`PostgreSQL started on 127.0.0.1:${port} (database: ${database}).`);
      return;
    }
    if (child.exitCode !== null) break;
  }
  const log = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').slice(-2000) : '';
  console.error('PostgreSQL did not start. Log:\n' + log);
  process.exit(1);
}

async function stop() {
  if (!fs.existsSync(pidFile)) {
    console.log('No local PostgreSQL daemon is recorded as running.');
    return;
  }
  const pid = Number(fs.readFileSync(pidFile, 'utf8').trim());
  if (Number.isFinite(pid) && pid > 0) {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(pid), '/t', '/f'], { stdio: 'ignore' });
    } else {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        /* already stopped */
      }
    }
  }
  fs.rmSync(pidFile, { force: true });
  for (let i = 0; i < 20; i += 1) {
    await sleep(250);
    if (!(await portOpen())) break;
  }
  console.log('Local PostgreSQL stopped.');
}

async function status() {
  const open = await portOpen();
  console.log(open ? `RUNNING on 127.0.0.1:${port} (database: ${database})` : 'STOPPED');
  process.exitCode = open ? 0 : 1;
}

const command = process.argv[2] || 'status';
const commands = { start, serve, stop, status };
await commands[command]();
