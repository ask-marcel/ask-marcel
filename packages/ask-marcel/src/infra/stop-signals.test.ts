import { expect, it } from 'bun:test';
import { stopFirst } from './stop-signals.ts';

it('stops the other programs one time, also after a second signal, and then ends by the first one', async () => {
  const { promise: stopped, resolve } = Promise.withResolvers<void>();
  const heard = new Map<unknown, () => void>();
  const said: unknown[] = [];
  const program = {
    pid: 7,
    on: (signal: unknown, hear: () => void): void => {
      heard.set(signal, hear);
    },
    removeAllListeners: (signal: unknown): void => {
      heard.delete(signal);
    },
    kill: (pid: number, signal: unknown): void => {
      said.push([pid, signal, heard.has(signal)]);
    },
  };
  const stop = async (): Promise<void> => {
    said.push('stop');
    await stopped;
  };
  stopFirst(stop, program as unknown as Parameters<typeof stopFirst>[1]);

  for (const signal of ['SIGTERM', 'SIGINT', 'SIGTERM']) heard.get(signal)?.();
  expect(said).toEqual(['stop']);
  resolve();
  await Bun.sleep(0);

  // The handler is gone before the signal comes again: else this program would never end.
  expect(said).toEqual(['stop', [7, 'SIGTERM', false]]);
});
