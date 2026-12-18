import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { FolderEntry } from './ports/files.ts';
import { createContextFile } from './context-file.ts';

const CONTEXT = 'C:/work/.auto-chef/context';
// The last 12 characters of the id are `Q3pfDUAAQAA=`: their bytes in hex are the key.
const THREAD = 'AAQkADAwATM3ZmYAZS0xYWE2LTU0ZjktMDACLTAwCgAQAJcGs0RkvW5Gm0VDUQ3pfDUAAQAA=';
const KEY = '51337066445541415141413d';

const file = (name: string): FolderEntry => ({ name, isFolder: false, modifiedAt: '2026-12-04T08:00:00.000Z' });
const folder = (name: string): FolderEntry => ({ name, isFolder: true, modifiedAt: '2026-12-04T08:00:00.000Z' });

const contextFileOf = async (seed: FilesFakeSeed): Promise<unknown> => {
  const files = createFilesFake(seed);
  const answer = await createContextFile({ files, logger: createLoggerFake(), contextFolder: CONTEXT })(THREAD);
  expect([files.written, files.removed]).toEqual([{}, []]);
  return answer;
};

describe('the context file of a mail thread', () => {
  it('context-file gives the path of the file of the thread, with the hex of the last 12 characters of its id, and exists false with no context folder', async () => {
    const logger = createLoggerFake();

    const answer = await createContextFile({ files: createFilesFake(), logger, contextFolder: CONTEXT })(THREAD);

    expect(answer).toEqual({ ok: true, value: { path: `${CONTEXT}/${KEY}.md`, exists: false } });
    expect(logger.calls).toEqual([{ level: 'info', event: 'context.file', meta: { exists: false } }]);
  });

  it('exists is true only when a file of that name is in the context folder: a folder of that name, or another file, gives false', async () => {
    const name = `${KEY}.md`;

    expect(await contextFileOf({ entries: { [CONTEXT]: [file('other.md'), file(name)] } })).toEqual({ ok: true, value: { path: `${CONTEXT}/${name}`, exists: true } });
    expect(await contextFileOf({ entries: { [CONTEXT]: [folder(name), file('other.md')] } })).toEqual({ ok: true, value: { path: `${CONTEXT}/${name}`, exists: false } });
  });

  it('two ids that differ only in case give two names, and an id shorter than 12 characters uses the whole id', async () => {
    const pathOf = async (thread: string): Promise<unknown> => {
      const answer = await createContextFile({ files: createFilesFake(), logger: createLoggerFake(), contextFolder: CONTEXT })(thread);
      return answer.ok ? answer.value.path : undefined;
    };

    expect(await pathOf('x-AAAAAAAAAAAa')).toBe(`${CONTEXT}/414141414141414141414161.md`);
    expect(await pathOf('x-AAAAAAAAAAAA')).toBe(`${CONTEXT}/414141414141414141414141.md`);
    expect(await pathOf('abc')).toBe(`${CONTEXT}/616263.md`);
  });

  it('a character with a byte below 16 gives two hex digits, so two such ids never give the same name', async () => {
    const pathOf = async (thread: string): Promise<unknown> => {
      const answer = await createContextFile({ files: createFilesFake(), logger: createLoggerFake(), contextFolder: CONTEXT })(thread);
      return answer.ok ? answer.value.path : undefined;
    };

    expect(await pathOf('\u{1}#')).toBe(`${CONTEXT}/0123.md`);
    expect(await pathOf('\u{12}\u{3}')).toBe(`${CONTEXT}/1203.md`);
  });

  it('when the context folder cannot be listed, context-file stops with the folder error', async () => {
    expect(await contextFileOf({ entries: { [CONTEXT]: [] }, failEntriesAt: [CONTEXT] })).toEqual({
      ok: false,
      error: { step: 'contextFile', cause: 'read-failed', message: `cannot list ${CONTEXT}` },
    });
  });
});
