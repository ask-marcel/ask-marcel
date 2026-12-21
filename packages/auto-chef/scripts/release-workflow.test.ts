import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// The rules that the release workflow must keep, read from the file itself: who has the secrets, who can write, what
// must pass before the release is public, and that each action is a fixed commit.
const WORKFLOWS = path.join(import.meta.dir, '..', '..', '..', '.github', 'workflows');
const PACKAGE = path.join(import.meta.dir, '..');

type Step = { readonly name?: string; readonly uses?: string; readonly run?: string; readonly if?: string; readonly env?: Readonly<Record<string, string>> };
type Job = {
  readonly needs?: string | ReadonlyArray<string>;
  readonly uses?: string;
  readonly if?: string;
  readonly environment?: string;
  readonly permissions?: Readonly<Record<string, string>>;
  readonly 'timeout-minutes'?: number;
  readonly steps?: ReadonlyArray<Step>;
};
type Workflow = { readonly name: string; readonly on: unknown; readonly permissions: unknown; readonly concurrency?: unknown; readonly jobs: Readonly<Record<string, Job>> };

const textOf = (name: string): string => readFileSync(path.join(WORKFLOWS, name), 'utf8');
const read = (name: string): Workflow => Bun.YAML.parse(textOf(name)) as Workflow;
const release = read('release.yml');
const ci = read('ci.yml');
const jobs = Object.entries(release.jobs);
const stepsOf = (job: string): ReadonlyArray<Step> => release.jobs[job]?.steps ?? [];
const needsOf = (job: string): ReadonlyArray<string> => [release.jobs[job]?.needs ?? []].flat();
// Every job that must pass before `job` starts.
const before = (job: string): ReadonlySet<string> => new Set(needsOf(job).flatMap((need) => [need, ...before(need)]));
const jobsWhere = (check: (job: Job) => boolean): ReadonlyArray<string> => jobs.filter(([, job]) => check(job)).map(([name]) => name);

// The condition of each job that only a pushed release tag can start. With no status function in it, GitHub also asks
// that every job before has passed.
const RELEASE_ONLY = "github.event_name == 'push' && startsWith(github.ref, 'refs/tags/auto-chef-v')";

describe('the release workflow', () => {
  it('starts with a version tag of auto-chef or by hand, one release at a time, and no run that started is cancelled', () => {
    expect(release.on).toEqual({ push: { tags: ['auto-chef-v*'] }, workflow_dispatch: null });
    expect(release.concurrency).toEqual({ group: "${{ github.event_name == 'push' && 'auto-chef-release' || 'auto-chef-rehearsal' }}", 'cancel-in-progress': false });
  });

  it('a run by hand reaches no environment, no secret, no write access and no release', () => {
    const guarded = jobsWhere((job) => job.if === RELEASE_ONLY);
    const sensitive = jobsWhere((job) => job.environment !== undefined || job.permissions !== undefined || /secrets\.|vars\.|gh release|inherit/.test(JSON.stringify(job)));

    expect(guarded).toEqual(['sign', 'publish']);
    expect(sensitive).toEqual(['sign', 'publish']);
  });

  it('a run by hand still makes and tests the Windows zip, and a release never goes on without the signature', () => {
    const afterSign = "(needs.sign.result == 'success' || (github.event_name == 'workflow_dispatch' && needs.sign.result == 'skipped'))";
    const zips = stepsOf('package').filter((step) => step.run?.includes('package-windows.ts') === true);

    expect(release.jobs['package']?.if).toBe(`\${{ !cancelled() && needs.build.result == 'success' && ${afterSign} }}`);
    expect(release.jobs['test-windows']?.if).toBe("${{ !cancelled() && needs.package.result == 'success' }}");
    expect(zips.map((step) => [step.if, step.run?.includes('--unsigned')])).toEqual([
      ["needs.sign.result == 'success'", false],
      ["needs.sign.result == 'skipped'", true],
    ]);
    expect(stepsOf('test-windows').find((step) => step.run?.includes('Get-AuthenticodeSignature') === true)?.if).toBe("github.event_name == 'push'");
  });

  it('uses the name of the tag only where there is a tag', () => {
    const named = textOf('release.yml')
      .split('\n')
      .filter((line) => line.includes('github.ref_name'))
      .map((line) => line.trim());

    expect(named).toEqual(["TAG: ${{ github.event_name == 'push' && github.ref_name || '--rehearsal' }}", 'TAG: ${{ github.ref_name }}']);
    expect(JSON.stringify(release.jobs['publish'])).toContain('${{ github.ref_name }}');
  });

  it('pins each action at a full commit, also in the shared gates', () => {
    const uses = [release, ci]
      .flatMap(({ jobs: all }) => Object.values(all).flatMap((job) => [job.uses, ...(job.steps ?? []).map((step) => step.uses)]))
      .filter((use) => use !== undefined);

    expect(uses.length).toBeGreaterThan(20);
    expect(uses.filter((use) => !use.startsWith('./') && !/^[\w./-]+@[0-9a-f]{40}$/.test(use))).toEqual([]);
  });

  it('pins each action of every workflow at a full commit, so no moving tag runs in a job that can write', () => {
    const files = readdirSync(WORKFLOWS)
      .filter((name) => /\.ya?ml$/.test(name))
      .toSorted((a, b) => a.localeCompare(b));
    const uses = files.flatMap((name) =>
      Object.values(read(name).jobs)
        .flatMap((job) => [job.uses, ...(job.steps ?? []).map((step) => step.uses)])
        .filter((use) => use !== undefined)
        .map((use) => `${name}: ${use}`)
    );

    expect(files.length).toBeGreaterThanOrEqual(6);
    expect(uses.length).toBeGreaterThan(30);
    expect(uses.filter((use) => !/^[\w.-]+: (?:\.\/\S+|[\w.-]+\/[\w.-]+(?:\/[\w./-]+)?@[0-9a-f]{40})$/.test(use))).toEqual([]);
  });

  it('runs the gates of ci.yml itself, and ci.yml keeps its name, its triggers and its one job', () => {
    expect(release.jobs['gates']?.uses).toBe('./.github/workflows/ci.yml');
    expect(ci.name).toBe('ci');
    expect(Object.keys(ci.jobs)).toEqual(['gates']);
    expect(ci.on).toMatchObject({ push: { branches: ['main'] }, pull_request: { branches: ['main'] } });
    expect(Object.keys(ci.on as object)).toContain('workflow_call');
  });

  it('gives the secrets to one step of the job "sign" only, in the environment "release"', () => {
    const named = Array.from(textOf('release.yml').matchAll(/secrets\.(\w+)/g), (match) => match[1]);
    const withSecret = stepsOf('sign').filter((step) => JSON.stringify(step).includes('secrets.'));

    expect(named).toEqual(['SIMPLYSIGN_USER', 'SIMPLYSIGN_OTPAUTH']);
    expect(withSecret.map((step) => step.run)).toEqual(['./scripts/simplysign/login.ps1']);
    expect(jobsWhere((job) => job.environment !== undefined)).toEqual(['sign']);
    expect(release.jobs['sign']?.environment).toBe('release');
  });

  it('installs and builds nothing in the job "sign", runs no action between the login and the logout, and always logs out', () => {
    const steps = stepsOf('sign');
    const at = (text: string): number => steps.findIndex((step) => step.run?.includes(text) === true);
    const [login, sign, logout] = [at('login.ps1'), at('sign-exe.ts'), at('logout.ps1')];

    expect(steps.filter((step) => /bun (?:install|run)|build-package|npm /.test(step.run ?? ''))).toEqual([]);
    expect([login, sign, logout]).toEqual([login, login + 1, login + 2]);
    expect(steps[logout]?.if).toBe('always()');
    expect(steps.slice(login, logout + 1).filter((step) => step.uses !== undefined)).toEqual([]);
  });

  it('lets only the job "publish" write, and only after the gates, the signature and the test of each zip', () => {
    expect(release.permissions).toEqual({ contents: 'read' });
    expect(jobsWhere((job) => job.permissions !== undefined)).toEqual(['publish']);
    expect(release.jobs['publish']?.permissions).toEqual({ contents: 'write' });
    expect(needsOf('publish')).toEqual(expect.arrayContaining(['sign', 'package', 'test-windows', 'test-linux', 'test-macos']));
    expect([...before('publish')].toSorted((a, b) => a.localeCompare(b))).toEqual(['build', 'gates', 'package', 'sign', 'tag', 'test-linux', 'test-macos', 'test-windows']);
    expect([...before('sign')].toSorted((a, b) => a.localeCompare(b))).toEqual(['build', 'gates', 'tag']);
  });

  it('makes a draft, and makes it public only as the last command of that step', () => {
    const commands = stepsOf('publish').flatMap((step) => (step.run ?? '').split('\n').map((line) => line.trim()));
    const create = commands.filter((line) => line.startsWith('gh release create'));

    expect(create).toHaveLength(1);
    expect(create[0]).toContain('--draft');
    expect(commands.filter((line) => line.includes('--draft=false'))).toHaveLength(1);
    expect(commands.indexOf(create[0] ?? '')).toBeLessThan(commands.findIndex((line) => line.includes('--draft=false')));
  });

  it('puts no expression into the text of a script: each value comes through the environment', () => {
    const scripts = jobs.flatMap(([, job]) => job.steps ?? []).flatMap((step) => step.run ?? []);

    expect(scripts.filter((script) => script.includes('${{'))).toEqual([]);
    expect(jobsWhere((job) => job.steps !== undefined && job['timeout-minutes'] === undefined)).toEqual([]);
  });

  it('names only scripts that exist, and the pins are full commits and a SHA-256', () => {
    const scripts = new Set(Array.from(textOf('release.yml').matchAll(/scripts\/[\w/-]+\.(?:ts|sh|py|ps1)/g), (match) => match[0]));
    const files = new Set(readdirSync(path.join(PACKAGE, 'scripts'), { recursive: true, encoding: 'utf8' }).map((file) => `scripts/${file.replaceAll('\\', '/')}`));
    const pins = JSON.parse(readFileSync(path.join(PACKAGE, 'release-pins.json'), 'utf8')) as Record<'decant' | 'office', { commit: string }> & {
      simplySign: { version: string; url: string; sha256: string };
    };

    expect([...scripts].filter((script) => !files.has(script))).toEqual([]);
    for (const { commit } of [pins.decant, pins.office]) expect(commit).toMatch(/^[0-9a-f]{40}$/);
    expect(pins.simplySign.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(pins.simplySign.url).toBe(
      `https://files.certum.eu/software/SimplySignDesktop/Windows/${pins.simplySign.version}/SimplySignDesktop-${pins.simplySign.version}-64-bit-en.msi`
    );
  });

  it('has no script for SimplySign that prints the subject of a certificate', () => {
    const folder = path.join(PACKAGE, 'scripts', 'simplysign');
    const scripts = readdirSync(folder).filter((name) => name.endsWith('.ps1'));

    expect(scripts.filter((name) => /\.Subject\b|\.Issuer\b|MainWindowTitle/.test(readFileSync(path.join(folder, name), 'utf8')))).toEqual([]);
  });
});
