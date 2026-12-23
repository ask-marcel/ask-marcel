import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createOfficeStore } from './store-office.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-roles-'));

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const LINE = { utc: '2026-12-20T09:00:00Z', direction: 'received', internet_message_id: '<n1@mail>', folder: 'Gelöschte Elemente' };

describe('the role of the folder in the message index', () => {
  it('is read as it is, also when it is empty; a line with no role, or with one that is no text, has none', async () => {
    const file = path.join(root, 'messages.jsonl');
    const lines = [{ ...LINE, folder_role: 'deleted' }, { ...LINE, folder_role: 'junk' }, { ...LINE, folder_role: '' }, LINE, { ...LINE, folder_role: null }];
    writeFileSync(file, lines.map((line) => JSON.stringify(line)).join('\n'));

    const index = await createOfficeStore().readMessageIndex(file);

    const messages = index.ok ? index.value.messages : [];
    expect(messages.map((message) => message.folderRole)).toEqual(['deleted', 'junk', '', undefined, undefined]);
    expect(messages.map((message) => Object.hasOwn(message, 'folderRole'))).toEqual([true, true, true, false, false]);
  });
});
