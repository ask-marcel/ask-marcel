#!/usr/bin/env bun
/*
 * The smoke test of a mail, on Windows, Linux and Mac, for the zip of the system and for the zip for Bun. The sync tool converts the
 * bodies of mails in a program of its own, which the package starts as itself (package/sync-tool.ts). When that start is wrong, the copy
 * has mails with no text, so here two invented mails go the whole way through the packed program into the copy.
 *
 * Nothing calls Microsoft 365 and nobody signs in. This script is Microsoft: the packed program gets a proxy that leads each address to
 * a server of this script, a certificate that openssl makes for this run, and a token that this script invents. The home folder is new.
 * GitHub has openssl on each system. On another computer with no openssl, the steps with a mail are not tried, and the output says so.
 *
 * Usage: bun --no-install scripts/smoke-mail.ts <zip> [<zip> ...]
 *
 * Exit codes: 0 every step gave what it must give, 1 a step did not.
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { bunCommand } from '../src/domain/bun-start.ts';
import type { Mail } from './smoke-mail-server.ts';
import { HOST, LINE, FIRST, mailOf, answerTo, proxyTo, inventedToken } from './smoke-mail-server.ts';
import { NO_BODY_PROGRAM } from './package/sync-tool.ts';

const isWindows = process.platform === 'win32';
const windows = process.env['SystemRoot'] ?? String.raw`C:\Windows`;
const made = mkdtempSync(path.join(tmpdir(), 'ask-marcel mail é (1) '));
const root = realpathSync.native(made);
const LIMIT_MS = 180_000;
const results: boolean[] = [];
const report = (name: string, ok: boolean, output: string): void => {
  results.push(ok);
  console.log(`\n== ${name}: ${ok ? 'ok' : 'FAILED'}\n${output.slice(0, 4000)}`);
};

// A certificate for the address of Microsoft, which only the programs of this run trust. It has a folder of its own with a plain name: Bun
// on Windows cannot open the file of NODE_EXTRA_CA_CERTS when its path has a letter such as é.
const madePlain = mkdtempSync(path.join(tmpdir(), 'ask-marcel-certificate-'));
const plain = realpathSync.native(madePlain);
const OPENSSL = Bun.which('openssl') ?? (isWindows ? String.raw`C:\Program Files\Git\usr\bin\openssl.exe` : '');
const [key, certificate, settings] = ['key.pem', 'certificate.pem', 'openssl.cnf'].map((name) => path.join(plain, name)) as [string, string, string];
writeFileSync(
  settings,
  `[req]\ndistinguished_name = name\nx509_extensions = more\nprompt = no\n[name]\nCN = ${HOST}\n[more]\nsubjectAltName = DNS:${HOST}\nbasicConstraints = critical, CA:TRUE\n`
);
const hasCertificate = (): boolean => {
  if (!existsSync(OPENSSL)) return false;
  const words = ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-config', settings, '-keyout', key, '-out', certificate];
  return Bun.spawnSync([OPENSSL, ...words], { stdout: 'ignore', stderr: 'inherit' }).exitCode === 0;
};

type Unzipped = { readonly name: string; readonly start: ReadonlyArray<string>; readonly folder: string; readonly env: Readonly<Record<string, string>> };
const unzip = (zip: string): Unzipped => {
  const name = path.basename(zip, '.zip');
  const folder = path.join(root, name);
  const [home, skills] = [path.join(folder, 'home'), path.join(folder, 'my skills')];
  for (const one of [home, skills]) mkdirSync(one, { recursive: true });
  const words = isWindows ? [path.join(windows, 'System32', 'tar.exe'), '-x', '-f', zip] : ['/usr/bin/unzip', '-q', zip];
  const done = Bun.spawnSync(words, { cwd: skills, stdout: 'pipe', stderr: 'pipe' });
  if (done.exitCode !== 0) throw new Error(`cannot unzip ${zip}: ${done.stderr.toString()}`);
  const bin = path.join(skills, 'ask-marcel', 'bin');
  const { exe } = JSON.parse(readFileSync(path.join(skills, 'ask-marcel', 'VERSION.json'), 'utf8')) as { readonly exe: string | null };
  const start = exe === null ? bunCommand(process.execPath, (file) => path.join(bin, file)) : [path.join(skills, 'ask-marcel', exe)];
  const env: Readonly<Record<string, string>> = isWindows
    ? { PATH: `${path.join(windows, 'System32')};${windows}`, SystemRoot: windows, USERPROFILE: home, HOME: home, TEMP: home, TMP: home, LOCALAPPDATA: path.join(home, 'local') }
    : { PATH: '/usr/bin:/bin', HOME: home, TMPDIR: home };
  return { name, start, folder, env: { ...env, ASKMARCEL_UPDATE_CHECK: 'off', ASKMARCEL_TOKEN_COMMAND: 'no-such-program' } };
};

const nothingAfter = async (limitMs: number): Promise<undefined> => {
  await Bun.sleep(limitMs);
  return undefined;
};
const within = async <T>(work: Promise<T>, limitMs: number): Promise<T | undefined> => Promise.race([work, nothingAfter(limitMs)]);

// The program for the bodies alone: it says that it is ready, and ends when nobody asks it any more.
const tryChild = async ({ name, start, folder, env }: Unzipped): Promise<void> => {
  const child = Bun.spawn([...start, '--sync-body-child'], { cwd: folder, env, stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', windowsHide: true });
  const reader = child.stdout.getReader();
  const first = await within(reader.read(), LIMIT_MS);
  const line = new TextDecoder().decode(first?.value).trim();
  await child.stdin.end();
  const code = await within(child.exited, 10_000);
  child.kill('SIGKILL');
  report(`${name}: the program for the bodies of mails is ready, and ends with its input`, line === '{"ready":true}' && code === 0, `${line}\nexit ${String(code)}`);
};

// A run that is killed takes the program with it, also in the middle of a mail that takes hours.
const PARENT = String.raw`
const start = JSON.parse(process.env.START);
const child = Bun.spawn(start, { stdin: 'pipe', stdout: 'pipe', stderr: 'ignore', windowsHide: true });
const say = (value) => { child.stdin.write(JSON.stringify(value) + '\n'); child.stdin.flush(); };
const depth = 40;
const content = '<table><tr><td>'.repeat(depth) + 'x' + '</td></tr></table>'.repeat(depth);
let text = '';
for await (const part of child.stdout) {
  text += new TextDecoder().decode(part);
  for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n')) {
    const line = JSON.parse(text.slice(0, at));
    text = text.slice(at + 1);
    if (line.ready) say({ command: 'convert-mail-to-markdown', params: { messageId: 'm-1' }, methods: ['get'] });
    if (line.ask) { say({ ok: true, value: { id: 'm-1', subject: 'Deep', body: { contentType: 'html', content } } }); console.log(child.pid); }
    if (line.done) console.log('done');
  }
}`;
const isThere = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const tryKilledRun = async ({ name, start, folder, env }: Unzipped): Promise<void> => {
  const more = { START: JSON.stringify([...start, '--sync-body-child']) };
  const parent = Bun.spawn([process.execPath, '-e', PARENT], { cwd: folder, env: { ...env, ...more }, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', windowsHide: true });
  const reader = parent.stdout.getReader();
  const first = await within(reader.read(), LIMIT_MS);
  const pid = Number.parseInt(new TextDecoder().decode(first?.value), 10);
  await Bun.sleep(3000);
  const isWorking = Number.isSafeInteger(pid) && isThere(pid) && parent.exitCode === null;
  parent.kill('SIGKILL');
  await parent.exited;
  let waited = 0;
  for (; isWorking && isThere(pid) && waited < 15_000; waited += 250) await Bun.sleep(250);
  const isGone = isWorking && !isThere(pid);
  if (isWorking && !isGone) process.kill(pid, 'SIGKILL');
  report(`${name}: the program for the bodies ends when its run is killed in a mail`, isGone, `process ${pid}, at work: ${isWorking}, gone after ${waited} ms`);
};

const textsIn = (folder: string): string =>
  existsSync(folder)
    ? readdirSync(folder, { recursive: true, encoding: 'utf8' })
        .filter((file) => file.endsWith('.md'))
        .map((file) => readFileSync(path.join(folder, file), 'utf8'))
        .join('\n')
    : '';

// The first copy of a mailbox, and then the small update of a plan with its time limit, which brings one more mail.
const tryMails = async ({ name, start, folder, env }: Unzipped, microsoft: { mails: ReadonlyArray<Mail> }, proxy: number): Promise<void> => {
  microsoft.mails = FIRST;
  const store = path.join(folder, 'my store');
  const more = { HTTPS_PROXY: `http://127.0.0.1:${proxy}`, NODE_EXTRA_CA_CERTS: certificate, ASKMARCEL_TOKEN_BASIC: inventedToken() };
  const sync = async (...words: ReadonlyArray<string>): Promise<{ readonly code: number | undefined; readonly output: string }> => {
    const run = Bun.spawn([...start, 'tool', 'ask-marcel-office-sync', ...words, '--out', store], {
      cwd: folder,
      env: { ...env, ...more },
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
      windowsHide: true,
    });
    const output = Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text()]);
    const code = await within(run.exited, LIMIT_MS);
    run.kill('SIGKILL');
    const texts = await output;
    return { code, output: texts.join('\n') };
  };
  const copied = await sync('--mailbox', '--since-days', '30', '--yes');
  const first = textsIn(path.join(store, 'Mailbox'));
  report(
    `${name}: two mails come with their text`,
    copied.code === 0 && first.includes(LINE) && /\| *pump *\| *valve *\|/.test(first),
    `exit ${String(copied.code)}\n${copied.output}\n${first}`
  );
  // Without that program, the sync tool converts small mails itself and only says so.
  report(`${name}: the program for the bodies converted them`, copied.code === 0 && !copied.output.includes(NO_BODY_PROGRAM), copied.output);
  microsoft.mails = [...FIRST, mailOf('m-3', 'A new one', '<p>The valve comes on Friday.</p>')];
  const updated = await sync('update', '--keep-runs', '30', '--only', 'mailbox,calendar,chats,todo', '--time-limit', '8');
  const second = textsIn(path.join(store, 'Mailbox'));
  report(
    `${name}: the small update knows its time limit, and brings a new mail`,
    updated.code === 0 && second.includes('The valve comes on Friday.'),
    `exit ${String(updated.code)}\n${updated.output}`
  );
};

const zips = process.argv.slice(2).map((zip) => path.resolve(zip));
if (zips.length === 0) throw new Error('give the path of a zip');
const microsoft: { mails: ReadonlyArray<Mail> } = { mails: FIRST };
const isMicrosoft = hasCertificate();
if (!isMicrosoft) report('openssl makes the certificate of this run (without it, no mail is tried)', process.env['GITHUB_ACTIONS'] !== 'true', `not made with "${OPENSSL}"`);
const asked: string[] = [];
const server = isMicrosoft
  ? Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      tls: { key: Bun.file(key), cert: Bun.file(certificate) },
      fetch: (request) => {
        const answer = answerTo(request, microsoft.mails);
        asked.push(`${answer.status} ${request.method} ${request.url}`);
        return answer;
      },
    })
  : undefined;
const proxy = server?.port === undefined ? undefined : proxyTo(server.port);
for (const zip of zips) {
  const unzipped = unzip(zip);
  await tryChild(unzipped);
  await tryKilledRun(unzipped);
  if (proxy !== undefined) await tryMails(unzipped, microsoft, proxy);
}
const passed = results.every(Boolean);
if (!passed) console.log(`\nwhat the programs asked of this script:\n${asked.join('\n')}`);
rmSync(plain, { recursive: true, force: true });
// Windows can hold a program for a moment after its end.
for (let tries = 0; tries < 20 && existsSync(root); tries += 1) {
  try {
    rmSync(root, { recursive: true, force: true });
  } catch {
    await Bun.sleep(500);
  }
}
console.log(`\nsmoke of a mail: ${passed ? 'ok' : 'FAILED'} (${results.length} steps on ${process.platform} ${process.arch}, Bun ${Bun.version})`);
process.exit(passed ? 0 : 1);
