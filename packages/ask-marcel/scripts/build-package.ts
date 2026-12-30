#!/usr/bin/env bun
/*
 * Builds one zip of the skill for each platform into dist/ (git-ignored), each with its checksum file:
 *
 *   ask-marcel-<platform>.zip          one folder ask-marcel/: the skill text of
 *                                                          skills/ask-marcel/, CHANGELOG.md, VERSION.json, LICENSE,
 *                                                          THIRD-PARTY-NOTICES.txt (scripts/package/notices.ts),
 *                                                          and bin/ with the program, which also holds ask-marcel-office-sync and the
 *                                                          three office tools (`<program> tool <name> ...`)
 *   ask-marcel-<platform>.zip.sha256   the SHA-256 of the zip
 *
 *   ask-marcel-bun.zip                 the same for people who have Bun, one for Windows, Linux and Mac: bin/ holds no compiled
 *                                      program, but files that Bun runs and a person can read (scripts/package/bun-zip.ts)
 *
 * The platforms: win-x64 (bin/ask-marcel.exe), linux-x64 and macos-arm64 (bin/ask-marcel, with the mode 0755 in the
 * zip). The same commit and the same code go into each zip. `--platform <name>` builds one zip, for a local test.
 * VERSION.json names the platform, the program and the test that a public zip has (scripts/package/tested.ts). The build reads the signature block of
 * the Mac program and prints what it found (scripts/package/mac-signature.ts): no Mac is here to start it.
 *
 * The tools come from the local repositories next to the skills repository (or OFFICE_SYNC_REPO and OFFICE_CLI_REPO):
 * ask-marcel-office-sync, and ask-marcel-office-cli (auth, read, write). They are read, never changed.
 *
 * The Windows program is signed when ASK_MARCEL_SIGN_THUMBPRINT names a code-signing certificate of the Windows store
 * (scripts/package/sign.ts). A build with no certificate stops, unless --unsigned says that it is a local test. The
 * Linux and Mac programs have no signature: the release notes say so.
 *
 * The build refuses:
 *   - a tree of this repository with changes that no commit holds (unless --dirty),
 *   - a `release` in package.json whose tag is on GitHub already, on another commit (unless --dirty),
 *   - a tool repository with changes to tracked files,
 *   - in a release run, an ask-marcel-office-sync whose copies of the office packages are not those of the office repository (another build
 *     prints a warning: scripts/package/office-pair.ts),
 *   - an ask-marcel-office-auth without the words that the program looks for (scripts/package/auth-words.ts),
 *   - a personal name (the identity check of the whole repository; IDENTITY_DENYLIST from the environment),
 *   - a SKILL.md whose name is not its folder name, whose description is not 1 to 1,024 characters, or whose
 *     metadata.version is not the version of package.json,
 *   - a file of a workspace (.marcel/, memory/, a plan file, the write log) or a plugin file in the zip,
 *   - a .sh file of the zip with a CR byte (a Windows line end): bash on Linux and Mac does not run it,
 *   - a library in the program with no license text, or with a license that is not on the list. Some texts come from
 *     the network, each with a pinned SHA-256 (notice-pins.json): a build needs the network.
 *
 * Usage (from packages/ask-marcel):
 *   bun run scripts/build-package.ts                     # signed: ASK_MARCEL_SIGN_THUMBPRINT is set
 *   bun run scripts/build-package.ts --unsigned          # a local test package, not for a release
 *   bun run scripts/build-package.ts --unsigned --dirty  # a test of uncommitted work: its commit ends with -dirty
 *   bun run scripts/build-package.ts --unsigned --platform linux-x64   # one zip
 *   bun run scripts/build-package.ts --for-signing       # the release workflow: another job signs the Windows program
 *
 * --for-signing writes the Linux and Mac zips and the one for Bun, and no Windows zip: the folder of the Windows package stays in
 * dist/to-sign/, with a program that has no signature. scripts/sign-exe.ts signs that program in the job that has the
 * certificate, and scripts/package-windows.ts makes the zip of it. `--release-run <address of the run>` goes with it in
 * a release run, not in a rehearsal.
 */
import { cpSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { BUN_LAUNCHER, BUN_START } from '../src/domain/bun-start.ts';
import { WORDS_OF_AUTH } from '../src/use-cases/keep-signed-in.ts';
import { checkAuthWords } from './package/auth-words.ts';
import { BUN_ZIP, writeBunProgram } from './package/bun-zip.ts';
import { compileExe } from './package/compile.ts';
import { checkStage, zipStage } from './package/finish.ts';
import type { InsideTool } from './package/one-exe.ts';
import { bodyChildOf } from './package/sync-tool.ts';
import { oneExeEntryText, patchesOf } from './package/one-exe.ts';
import { BROWSER_INSTALLER, BUN_PLAYWRIGHT_PLACE, BUN_PLAYWRIGHT_SOURCE, CHILD, LOCATOR, LOCATOR_BUNDLE, NAMES, PLAYWRIGHT_PLACE, PLAYWRIGHT_SOURCE } from './package/patches.ts';
import type { SignedBy } from './package/sign.ts';
import type { Pins, Sources } from './package/notice-texts.ts';
import { findNotices } from './package/notice-texts.ts';
import { bunNoticesText, NOTICES, noticesText, publishedText } from './package/notices.ts';
import { pinnedTexts } from './package/pinned-text.ts';
import { checkOfficePair, officeCopiesOf } from './package/office-pair.ts';
import { checkPlaywright, copyPlaywright } from './package/playwright-folder.ts';
import { signerFromEnv, signExe } from './package/sign.ts';
import { checkSkillText } from './package/skill-text.ts';
import { testedOf } from './package/tested.ts';
import { macSignatureOf } from './package/mac-signature.ts';
import { checkFreeName } from './package/free-name.ts';
import { checkTree, commitOf } from './package/tree.ts';

const ROOT = process.cwd();
// This folder is packages/ask-marcel of the skills repository; the tool repositories are next to that repository.
const REPOSITORY = path.join(ROOT, '..', '..');
const REPOS = path.join(REPOSITORY, '..');
const OFFICE_SYNC = path.resolve(process.env['OFFICE_SYNC_REPO'] ?? path.join(REPOS, 'ask-marcel-office-sync'));
const OFFICE = path.resolve(process.env['OFFICE_CLI_REPO'] ?? path.join(REPOS, 'ask-marcel-office-cli'));
const DIST = path.join(ROOT, 'dist');
// The zip holds one folder whose name is the `name` of SKILL.md, so that an unzip into the skills folder of an
// agent gives <skills>/ask-marcel: a new version replaces the old one in the same place.
const SKILL = 'ask-marcel';
const TEXT = path.join(REPOSITORY, 'skills', SKILL);

const versionOf = async (file: string): Promise<string> => String(((await Bun.file(file).json()) as { version?: unknown }).version);

// Each platform: its Bun target, its program, and the system of its smoke test (VERSION.json `tested`).
type Platform = { readonly name: string; readonly target: Bun.Build.CompileTarget; readonly program: string; readonly system: string };
const PLATFORMS: ReadonlyArray<Platform> = [
  { name: 'win-x64', target: 'bun-windows-x64', program: 'ask-marcel.exe', system: 'Windows x64' },
  { name: 'linux-x64', target: 'bun-linux-x64', program: 'ask-marcel', system: 'Linux x64' },
  { name: 'macos-arm64', target: 'bun-darwin-arm64', program: 'ask-marcel', system: 'macOS arm64' },
];
// The text after a flag: '' for a flag with no text, undefined for no flag.
const valueOf = (flag: string): string | undefined => {
  const at = process.argv.indexOf(flag);
  return at === -1 ? undefined : (process.argv[at + 1] ?? '');
};
const chosen = valueOf('--platform');
const platforms = chosen === undefined ? PLATFORMS : PLATFORMS.filter((platform) => platform.name === chosen);
const withBun = chosen === undefined || chosen === BUN_ZIP;
if (!withBun && platforms.length === 0) throw new Error(`--platform needs one of: ${[...PLATFORMS.map((platform) => platform.name), BUN_ZIP].join(', ')}`);

const version = await versionOf(path.join(ROOT, 'package.json'));
const { release } = (await Bun.file(path.join(ROOT, 'package.json')).json()) as { readonly release: string };
const stageRoot = path.join(DIST, 'stage');
const stage = path.join(stageRoot, SKILL);
const bin = path.join(stage, 'bin');

const dirty = process.argv.includes('--dirty');
const forSigning = process.argv.includes('--for-signing');
const releaseRun = valueOf('--release-run');
if (releaseRun !== undefined && !forSigning) throw new Error('--release-run goes only with --for-signing: no other build is a release run.');
const signer = signerFromEnv();
if (forSigning && signer !== undefined) throw new Error('--for-signing is for a build job with no certificate, but ASK_MARCEL_SIGN_THUMBPRINT is set.');
if (signer === undefined && !forSigning && !process.argv.includes('--unsigned')) {
  throw new Error('no ASK_MARCEL_SIGN_THUMBPRINT: a package to give out has signed exes. Add --unsigned for a local test package.');
}
if (!dirty) {
  checkTree(ROOT, 'this repository', 'all');
  checkFreeName(ROOT, release);
}
checkTree(OFFICE_SYNC, 'ask-marcel-office-sync', 'tracked');
checkTree(OFFICE, 'ask-marcel-office-cli', 'tracked');
const officeCopies = officeCopiesOf(OFFICE_SYNC, OFFICE);
const otherPair = checkOfficePair(officeCopies, releaseRun !== undefined);
if (otherPair !== undefined) console.warn(`warning: ${otherPair}`);
checkSkillText(TEXT, version);
checkAuthWords(path.join(OFFICE, 'auth', 'src'), WORDS_OF_AUTH);
const identity = Bun.spawnSync(['bash', path.join(ROOT, 'scripts', 'check-identity.sh'), '--all'], { cwd: REPOSITORY, stdout: 'inherit', stderr: 'inherit' });
if (identity.exitCode !== 0) throw new Error('the identity check found a personal name: nothing is built');

rmSync(DIST, { recursive: true, force: true });

// The tools inside ask-marcel.exe, one line each. A tool runs as `ask-marcel.exe tool <name> ...`.
const INSIDE: ReadonlyArray<InsideTool> = [
  { tool: 'ask-marcel-office-sync', entry: path.join(OFFICE_SYNC, 'src', 'main.ts'), patches: [LOCATOR_BUNDLE, CHILD] },
  { tool: 'ask-marcel-office-auth', entry: path.join(OFFICE, 'auth', 'src', 'main.ts'), patches: [PLAYWRIGHT_SOURCE, NAMES, BROWSER_INSTALLER, PLAYWRIGHT_PLACE] },
  { tool: 'ask-marcel-office-read', entry: path.join(OFFICE, 'read', 'src', 'main.ts'), patches: [LOCATOR, NAMES] },
  { tool: 'ask-marcel-office-write', entry: path.join(OFFICE, 'write', 'src', 'main.ts'), patches: [LOCATOR, NAMES] },
];
const WORK = path.join(DIST, '.build');
const entry = path.join(WORK, 'one-exe.ts');
const [MAIN, SYNC_CHILD] = [path.join(ROOT, 'src', 'main.ts'), path.join(OFFICE_SYNC, 'src', 'infra', 'convert-child.ts')];
const BODY_CHILD = bodyChildOf(OFFICE_SYNC);
mkdirSync(WORK, { recursive: true });
writeFileSync(entry, oneExeEntryText(MAIN, SYNC_CHILD, INSIDE, BODY_CHILD));
const officeVersion = async (tool: string): Promise<{ version: string; commit: string }> => ({
  version: await versionOf(path.join(OFFICE, tool, 'package.json')),
  commit: commitOf(OFFICE),
});
const tools = {
  'ask-marcel': { version, commit: dirty ? `${commitOf(ROOT)}-dirty` : commitOf(ROOT) },
  'ask-marcel-office-sync': { version: await versionOf(path.join(OFFICE_SYNC, 'package.json')), commit: commitOf(OFFICE_SYNC) },
  'ask-marcel-office-auth': await officeVersion('auth'),
  'ask-marcel-office-read': await officeVersion('read'),
  'ask-marcel-office-write': await officeVersion('write'),
  // The copies of the office packages that ask-marcel-office-sync holds. `commit` says if they are those of the office tools above.
  ...Object.fromEntries(
    officeCopies.map((copy) => [`${copy.name} in ask-marcel-office-sync`, { version: copy.version, commit: copy.differs.length === 0 ? commitOf(OFFICE) : 'not the office pin' }])
  ),
  playwright: { version: await versionOf(path.join(OFFICE, 'node_modules', 'playwright', 'package.json')), commit: 'npm' },
};
// The texts for the libraries in the program. The office CLI knows which libraries are inside a file that its author bundled.
const { PREBUILT } = (await import(pathToFileURL(path.join(OFFICE, 'scripts', 'third-party-notices.ts')).href)) as { readonly PREBUILT: Sources['prebuilt'] };
const sources: Sources = {
  pins: (await Bun.file(path.join(ROOT, 'notice-pins.json')).json()) as Pins,
  bun: Bun.version,
  prebuilt: PREBUILT,
  syncTexts: path.join(OFFICE_SYNC, 'vendor', 'licenses'),
  download: pinnedTexts(),
};
const ourTools = [
  { name: 'ask-marcel-office-sync', license: 'MIT', text: publishedText(OFFICE_SYNC) },
  { name: 'ask-marcel-office-cli', license: 'MIT', text: publishedText(OFFICE) },
];
const megabytes = (file: string): string => `${(statSync(file).size / 1024 / 1024).toFixed(1)} MB`;

// What each zip has beside its program: Playwright, the skill text, the change log and the license.
const addCommonFiles = (): void => {
  copyPlaywright(path.join(OFFICE, 'node_modules'), bin);
  // The skill text (every file of skills/ask-marcel: the clean tree holds only committed files), then the change log.
  cpSync(TEXT, stage, { recursive: true });
  cpSync(path.join(ROOT, 'CHANGELOG.md'), path.join(stage, 'CHANGELOG.md'));
  cpSync(path.join(REPOSITORY, 'LICENSE'), path.join(stage, 'LICENSE'));
};

// One zip: the program of the platform, Playwright, the skill text, VERSION.json. The work folder goes after the zip.
const buildZip = async (platform: Platform): Promise<Record<string, unknown>> => {
  const started = performance.now();
  rmSync(stageRoot, { recursive: true, force: true });
  mkdirSync(bin, { recursive: true });
  const program = path.join(bin, platform.program);
  console.log(`build: ${platform.name}: ${platform.program} with ${INSIDE.map(({ tool }) => tool).join(', ')}`);
  const report = await compileExe({ entry, outfile: program, target: platform.target, patches: patchesOf(INSIDE) });
  // The Windows program prints its version and ends: the proof that a signature did not break it.
  const signedBy: SignedBy | undefined = signer === undefined || platform.name !== 'win-x64' ? undefined : signExe(program, ['--version'], signer);
  const macSignature = platform.name === 'macos-arm64' ? macSignatureOf(readFileSync(program)) : undefined;
  addCommonFiles();
  const { libraries, runtime } = await findNotices(report, ROOT, sources);
  writeFileSync(path.join(stage, NOTICES), noticesText([...ourTools, ...libraries], runtime));
  const versionFile = {
    name: SKILL,
    version,
    // The public name of this version, `test-2` or `0.1.0`: two test versions have the same `version`.
    release,
    platform: platform.name,
    ...testedOf(platform.system, releaseRun),
    bun: Bun.version,
    signer: signedBy ?? null,
    exe: `bin/${platform.program}`,
    // Each tool runs as `<program> tool <name> ...`.
    inside: INSIDE.map(({ tool }) => tool),
    tools,
  };
  writeFileSync(path.join(stage, 'VERSION.json'), `${JSON.stringify(versionFile, undefined, 2)}\n`);
  checkStage(stage);
  checkPlaywright(stage);
  const programSize = megabytes(program);
  const secondsNow = (): number => Math.round((performance.now() - started) / 1000);
  if (forSigning && platform.name === 'win-x64') {
    const toSign = path.join(DIST, 'to-sign');
    renameSync(stageRoot, toSign);
    return { platform: platform.name, toSign: path.join(toSign, SKILL, 'bin', platform.program), signed: false, sizes: { program: programSize }, seconds: secondsNow() };
  }
  const { zip, sha256 } = zipStage({ stage, dist: DIST, platform: platform.name, program: platform.program });
  rmSync(stageRoot, { recursive: true, force: true });
  return {
    platform: platform.name,
    zip,
    sha256,
    signed: signedBy !== undefined,
    sizes: { zip: megabytes(zip), program: programSize },
    seconds: secondsNow(),
    ...(macSignature !== undefined && { macSignature }),
  };
};

// The zip for people who have Bun: one for each system, with no compiled program and so with nothing to sign.
const buildBunZip = async (): Promise<Record<string, unknown>> => {
  const started = performance.now();
  rmSync(stageRoot, { recursive: true, force: true });
  mkdirSync(bin, { recursive: true });
  console.log(`build: ${BUN_ZIP}: files for Bun ${Bun.version} or newer`);
  const placed = { [PLAYWRIGHT_SOURCE.name]: BUN_PLAYWRIGHT_SOURCE, [PLAYWRIGHT_PLACE.name]: BUN_PLAYWRIGHT_PLACE };
  const report = await writeBunProgram({
    bin,
    work: path.join(WORK, BUN_ZIP),
    main: MAIN,
    syncChild: SYNC_CHILD,
    bodyChild: BODY_CHILD,
    token: path.join(OFFICE, 'auth', 'src', 'token.ts'),
    tools: INSIDE.map((inside) => ({ ...inside, patches: inside.patches.map((patch) => placed[patch.name] ?? patch) })),
    repositories: [
      { from: OFFICE_SYNC, name: 'ask-marcel-office-sync' },
      { from: OFFICE, name: 'ask-marcel-office-cli' },
    ],
    needed: Bun.version,
  });
  addCommonFiles();
  const { libraries, runtime } = await findNotices(report, ROOT, sources);
  writeFileSync(path.join(stage, NOTICES), bunNoticesText([...ourTools, ...libraries], runtime));
  const versionFile = {
    name: SKILL,
    version,
    release,
    platform: BUN_ZIP,
    ...testedOf(PLATFORMS.map(({ system }) => system).join(', '), releaseRun),
    // The oldest Bun that starts it: the one of the build and of the tests.
    needsBun: Bun.version,
    signer: null,
    // No compiled program. Bun runs this file.
    exe: null,
    start: `bin/${BUN_START}`,
    inside: INSIDE.map(({ tool }) => tool),
    tools,
  };
  writeFileSync(path.join(stage, 'VERSION.json'), `${JSON.stringify(versionFile, undefined, 2)}\n`);
  checkStage(stage);
  checkPlaywright(stage);
  const { zip, sha256 } = zipStage({ stage, dist: DIST, platform: BUN_ZIP, program: BUN_LAUNCHER });
  rmSync(stageRoot, { recursive: true, force: true });
  return { platform: BUN_ZIP, zip, sha256, signed: false, sizes: { zip: megabytes(zip) }, seconds: Math.round((performance.now() - started) / 1000) };
};

const built = [];
if (withBun) built.push(await buildBunZip());
for (const platform of platforms) built.push(await buildZip(platform));
rmSync(WORK, { recursive: true, force: true });
console.log(JSON.stringify({ version, zips: built }, undefined, 2));
