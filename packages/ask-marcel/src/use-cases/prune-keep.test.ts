import { describe, expect, it } from 'bun:test';
import { idKey } from '../domain/id-key.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { writeKeepList } from './prune-keep.ts';

const HOME = 'work/.marcel';
const STORE = 'work/.marcel/store';
const THREADS = `${STORE}/Mailbox/_meta/threads.jsonl`;
const CONTEXT = `${HOME}/context`;
const KEEP = `${HOME}/prune-keep.txt`;
const AT = '2026-12-07T08:00:00.000Z';

const KEPT_CONVERSATION = 'AAQkAGI2TG93AAA=';
const OTHER_CONVERSATION = 'AAQkAGI2TG94BBB=';
const threadRow = (threadId: string, conversations: ReadonlyArray<string>): string =>
  JSON.stringify({ thread_id: threadId, folder: 'Inbox', file: `threads/${threadId}.md`, conversation_ids: conversations, message_count: 2 });
// The context file of the kept conversation, named as the context-file command names it.
const CONTEXT_FILE = { name: `${idKey(KEPT_CONVERSATION)}.md`, isFolder: false, modifiedAt: AT };

const write = async (seed: FilesFakeSeed): Promise<{ readonly result: Awaited<ReturnType<typeof writeKeepList>>; readonly written: Readonly<Record<string, string>> }> => {
  const files = createFilesFake(seed);
  return { result: await writeKeepList({ files, home: HOME, store: STORE }), written: files.written };
};

describe('the keep list of the prune', () => {
  it('names each mail thread that has a context file, as ask-marcel-office-sync reads it: mailbox, Mailbox and the thread id, one line each', async () => {
    // A line of spaces only is no thread.
    const threads = [
      threadRow('thread-1', [KEPT_CONVERSATION]),
      ' '.repeat(3),
      threadRow('thread-2', [OTHER_CONVERSATION]),
      threadRow('thread-3', ['AAQkOld=', KEPT_CONVERSATION]),
    ].join('\n');

    const { result, written } = await write({
      texts: { [THREADS]: `${threads}\n` },
      entries: { [CONTEXT]: [CONTEXT_FILE, { name: 'notes.txt', isFolder: false, modifiedAt: AT }, { name: 'old', isFolder: true, modifiedAt: AT }] },
    });

    expect(result).toEqual({ ok: true, value: { path: KEEP, threads: 2 } });
    expect(written[KEEP]).toBe(
      '# The mail threads that have a context file: the prune keeps them. Written by ask-marcel collect.\nmailbox\tMailbox\tthread-1\nmailbox\tMailbox\tthread-3\n'
    );
  });

  it('a folder in context/ with the name of a context file is not a context file: it keeps no thread', async () => {
    const { result } = await write({
      texts: { [THREADS]: `${threadRow('thread-1', [KEPT_CONVERSATION])}\n` },
      entries: { [CONTEXT]: [{ ...CONTEXT_FILE, isFolder: true }] },
    });

    expect(result).toEqual({ ok: true, value: { path: KEEP, threads: 0 } });
  });

  it('with no context folder or no thread index, the list holds no thread and is still written', async () => {
    const noContext = await write({ texts: { [THREADS]: `${threadRow('thread-1', [KEPT_CONVERSATION])}\n` } });
    const noThreads = await write({ entries: { [CONTEXT]: [CONTEXT_FILE] } });

    expect(noContext.result).toEqual({ ok: true, value: { path: KEEP, threads: 0 } });
    expect(noThreads.result).toEqual({ ok: true, value: { path: KEEP, threads: 0 } });
    expect(noThreads.written[KEEP]).toBe('# The mail threads that have a context file: the prune keeps them. Written by ask-marcel collect.\n');
  });

  it('a line of the thread index that cannot be read stops the list: the code cannot tell if that thread must stay', async () => {
    const cases = [
      { text: `${threadRow('thread-1', [KEPT_CONVERSATION])}\nnot json\n`, reason: 'line 2 of the thread index cannot be read' },
      { text: `${JSON.stringify({ thread_id: 'thread 1', conversation_ids: [] })}\n`, reason: 'line 1 of the thread index cannot be read' },
      { text: `${JSON.stringify({ thread_id: 'thread-1' })}\n`, reason: 'line 1 of the thread index cannot be read' },
      { text: `${JSON.stringify({ thread_id: 7, conversation_ids: [] })}\n`, reason: 'line 1 of the thread index cannot be read' },
      { text: `${JSON.stringify({ thread_id: 'thread-1', conversation_ids: [KEPT_CONVERSATION, 9] })}\n`, reason: 'line 1 of the thread index cannot be read' },
    ];
    for (const { text, reason } of cases) {
      const { result, written } = await write({ texts: { [THREADS]: text }, entries: { [CONTEXT]: [] } });

      expect(result).toEqual({ ok: false, error: { step: 'writeKeepList', cause: 'invalid-thread-index', message: `${reason} (${THREADS}): no prune` } });
      expect(written).toEqual({});
    }
  });

  it('a thread index or a context folder that cannot be read, or a list that cannot be written, stops the list', async () => {
    const unreadIndex = await write({ texts: { [THREADS]: '' }, failReadAt: [THREADS] });
    const unlisted = await write({ texts: { [THREADS]: '' }, failEntriesAt: [CONTEXT] });
    const unwritten = await write({ texts: { [THREADS]: '' }, failWriteAt: [KEEP] });

    expect(unreadIndex.result).toEqual({ ok: false, error: { step: 'writeKeepList', cause: 'read-failed', message: `cannot read ${THREADS}` } });
    expect(unlisted.result).toEqual({ ok: false, error: { step: 'writeKeepList', cause: 'read-failed', message: `cannot list ${CONTEXT}` } });
    expect(unwritten.result).toEqual({ ok: false, error: { step: 'writeKeepList', cause: 'write-failed', message: `cannot write ${KEEP}` } });
  });
});
