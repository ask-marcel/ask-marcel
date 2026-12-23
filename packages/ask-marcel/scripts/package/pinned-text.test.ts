import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import type { Pin, Pins } from './notice-texts.ts';
import { pinnedTexts } from './pinned-text.ts';

const PIN: Pin = { name: 'one', license: 'MIT', url: 'https://example.com/one', sha256: new Bun.CryptoHasher('sha256').update('the text').digest('hex') };
const DOWN = new Error('the line is down');

// Gives one answer for each call, in this order.
const network = (answers: ReadonlyArray<Response | Error>): { readonly get: () => Promise<Response>; readonly calls: () => number } => {
  const left = [...answers];
  return {
    get: () => {
      const answer = left.shift() ?? new Error('no answer left');
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
    calls: () => answers.length - left.length,
  };
};

describe('a pinned text', () => {
  it('is downloaded one time, also for three zips', async () => {
    const { get, calls } = network([new Response('the text'), new Response('the text')]);
    const download = pinnedTexts(get);

    expect(await Promise.all([download(PIN), download(PIN), download(PIN)])).toEqual(['the text', 'the text', 'the text']);
    expect(calls()).toBe(1);
  });

  it('is asked for again after a fault of the network, three times at most', async () => {
    const later = network([DOWN, new Response('', { status: 503 }), new Response('the text')]);
    const never = network([DOWN, DOWN, DOWN, new Response('the text')]);

    expect(await pinnedTexts(later.get)(PIN)).toBe('the text');
    await expect(pinnedTexts(never.get)(PIN)).rejects.toThrow('cannot get https://example.com/one');
  });

  it('waits only a limited time for each answer', async () => {
    const signals: AbortSignal[] = [];
    const get = async (_url: string, { signal }: { readonly signal: AbortSignal }): Promise<Response> => {
      signals.push(signal);
      return new Response('the text');
    };
    await pinnedTexts(get)(PIN);

    expect(signals.map((signal) => signal instanceof AbortSignal)).toEqual([true]);
  });

  it('is refused when it is not the text that was pinned', async () => {
    const { get } = network([new Response('another text')]);

    await expect(pinnedTexts(get)(PIN)).rejects.toThrow(`not the pinned ${PIN.sha256}`);
  });
});

const read = (file: string): unknown => JSON.parse(readFileSync(path.join(import.meta.dir, '..', '..', file), 'utf8'));
// The third part of the path is a commit, or a tag with a version: not a branch.
const isFixed = (url: string): boolean => {
  const version = url.replace('https://raw.githubusercontent.com/', '').split('/', 3)[2] ?? '';
  return /^[0-9a-f]{40}$/.test(version) || /\d\.\d/.test(version);
};

describe('the pins of this repository', () => {
  const pins = read('notice-pins.json') as Pins;

  it('are for the Bun of the release', () => {
    expect(pins.bun).toBe((read('release-pins.json') as { readonly bun: string }).bun);
  });

  it('name each text by an address that does not move, and its SHA-256', () => {
    const all = [...pins.runtime, ...Object.values(pins.libraries), ...Object.values(pins.inside).flat()];

    expect(all.filter(({ url, sha256 }) => !isFixed(url) || !/^[0-9a-f]{64}$/.test(sha256))).toEqual([]);
  });
});
