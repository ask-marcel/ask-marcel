import { describe, expect, it } from 'bun:test';
import { latestProblem } from './latest-check.ts';

const NOW = Date.parse('2027-01-10T06:30:00Z');
const [YEAR, DAYS, HOURS] = ['2026-01-01T00:00:00Z', '2027-01-08T06:30:00Z', '2027-01-09T06:30:01Z'];
const fileOf = (version: string): string => `{"format":1,"version":"${version}"}`;
const publicOf = (tag: string, at: string, draft = false): object => ({ tag_name: tag, draft, prerelease: tag.startsWith('test-'), published_at: at });
const problemOf = (version: string, ...releases: ReadonlyArray<object>): string | undefined => latestProblem(fileOf(version), releases, NOW);

describe('the daily look at latest.json', () => {
  it('is quiet when the file names the newest public release, or a newer one is younger than a day', () => {
    expect(problemOf('test-2', publicOf('test-2', DAYS), publicOf('test-1', YEAR))).toBeUndefined();
    expect(problemOf('test-1', publicOf('test-2', HOURS), publicOf('test-1', YEAR))).toBeUndefined();
    expect(problemOf('0.1.0', publicOf('v0.1.0', DAYS), publicOf('test-9', YEAR))).toBeUndefined();
  });

  it('names a release that is public for more than a day and that nobody hears about', () => {
    expect(problemOf('test-1', publicOf('test-2', DAYS), publicOf('test-1', YEAR))).toStartWith('test-2 is public for more than a day, and latest.json still names test-1');
    expect(problemOf('test-9', publicOf('v0.1.0', DAYS), publicOf('test-9', YEAR))).toStartWith('0.1.0 is public for more than a day');
  });

  it('names a file with a version that nobody can download', () => {
    const gone = 'latest.json names test-2, and there is no public release with this name.';
    expect(problemOf('test-2', publicOf('test-1', YEAR))).toStartWith(gone);
    expect(problemOf('test-2', publicOf('test-2', DAYS, true))).toStartWith(gone);
    // The tag of a test version has no "v", and the page of the program would not be there.
    expect(problemOf('test-2', publicOf('vtest-2', DAYS))).toStartWith(gone);
    expect(problemOf('test-2')).toStartWith(gone);
  });

  it('passes over a draft and a tag of another form, and refuses a file of another form', () => {
    expect(problemOf('test-1', publicOf('test-2', DAYS, true), publicOf('0.2.0', DAYS), publicOf('nightly', DAYS), {}, publicOf('test-1', YEAR))).toBeUndefined();
    expect(latestProblem('{}', [publicOf('test-1', YEAR)], NOW)).toBe('latest.json does not have the form that the installed programs read.');
  });
});
