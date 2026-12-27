import { afterEach, describe, expect, it } from 'bun:test';
import type { FetchHandler, FetchMock } from '../test-helpers/fetch-mock.ts';
import { installFetchMock } from '../test-helpers/fetch-mock.ts';
import { createReleaseFeed, RELEASE_FILE_ADDRESS } from './release-feed-fetch.ts';

const FILE = '{"format":1,"version":"test-2"}';
const mocks: FetchMock[] = [];
const answering = (respond: FetchHandler['respond']): FetchMock => {
  const mock = installFetchMock([{ match: (url) => url === RELEASE_FILE_ADDRESS, respond }]);
  mocks.push(mock);
  return mock;
};
afterEach(() => {
  for (const mock of mocks.splice(0)) mock.restore();
});

describe('asking GitHub for the file with the newest version', () => {
  it('one request to one fixed address, which says nothing about the user', async () => {
    const mock = answering(() => new Response(FILE));

    expect(await createReleaseFeed().read()).toEqual({ ok: true, value: FILE });
    expect(RELEASE_FILE_ADDRESS).toBe('https://raw.githubusercontent.com/ask-marcel/ask-marcel/main/latest.json');
    expect(mock.calls).toEqual([{ url: RELEASE_FILE_ADDRESS, init: { redirect: 'error', signal: expect.any(AbortSignal), headers: { 'user-agent': 'ask-marcel' } } }]);
  });

  it('an answer that is not 200 is refused', async () => {
    for (const status of [204, 304, 404, 407, 429, 500]) {
      answering(() => new Response(status === 204 || status === 304 ? null : FILE, { status }));

      expect(await createReleaseFeed().read()).toEqual({ ok: false, error: { kind: 'refused', message: `status ${status}` } });
    }
  });

  it('a long answer is not read to its end', async () => {
    const parts = { sent: 0 };
    const endless = new ReadableStream<Uint8Array>({
      pull: (controller) => {
        parts.sent += 1;
        controller.enqueue(new Uint8Array(100).fill(32));
      },
    });
    answering(() => new Response(endless));

    expect(await createReleaseFeed().read()).toEqual({ ok: false, error: { kind: 'too-large', message: 'more than 200 bytes' } });
    expect(parts.sent).toBeLessThan(10);
  });

  it('an answer of exactly 200 bytes is read', async () => {
    answering(() => new Response(FILE.padEnd(200, ' ')));

    expect(await createReleaseFeed().read()).toEqual({ ok: true, value: FILE.padEnd(200, ' ') });
  });

  it('with no network, the error is an answer and not a crash', async () => {
    answering(() => {
      throw new TypeError('no network');
    });

    expect(await createReleaseFeed().read()).toMatchObject({ ok: false, error: { kind: 'not-reached' } });
  });

  it('a server that never answers is left at the time limit', async () => {
    answering(async (_url, init) => {
      const { promise, reject } = Promise.withResolvers<Response>();
      init?.signal?.addEventListener('abort', () => reject(new Error('the time is over')));
      return promise;
    });

    expect(await createReleaseFeed(20).read()).toEqual({ ok: false, error: { kind: 'not-reached', message: expect.stringContaining('the time is over') } });
  });
});
