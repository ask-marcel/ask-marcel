import { describe, expect, it } from 'bun:test';
import type { AccountedPlugin, Receipt, ReceiptEntry } from './plugin-receipt.ts';
import { checkReceipt, hashOf, parseReceipt, parseReceiptInput, pluginsChangedOf, receiptFilesOf, receiptOf, receiptText } from './plugin-receipt.ts';

const AT = '2026-12-08T02:10:00.000Z';
const PLAN_COPY: AccountedPlugin = { name: 'plan-copy', hash: 'aaaaaaaaaaaa', always: true };
const TEAM_GOALS: AccountedPlugin = { name: 'team-goals', hash: 'bbbbbbbbbbbb', always: false };
const PLUGINS = [PLAN_COPY, TEAM_GOALS];

const applied: ReceiptEntry = { name: 'plan-copy', hash: 'aaaaaaaaaaaa', result: 'applied', proof: 'the copy on the task', why: null };
const notDue: ReceiptEntry = { name: 'team-goals', hash: 'bbbbbbbbbbbb', result: 'not-due', proof: null, why: 'no 1:1 in the next 24 hours' };

const refused = (message: string): { readonly ok: false; readonly error: { readonly message: string } } => ({ ok: false, error: { message } });

describe('the hash of a plugin file', () => {
  it('is the first 12 characters of the SHA-256 of the text', () => {
    expect(hashOf('abc')).toBe('ba7816bf8f01');
    expect(hashOf('abc ')).not.toBe(hashOf('abc'));
  });
});

describe('the receipt input of the run', () => {
  it('reads each entry with its name, hash and result, and proof or why (an empty text is none)', () => {
    const text = JSON.stringify({
      plugins: [
        { ...applied, why: '  ' },
        { name: 'team-goals', hash: 'bbbbbbbbbbbb', result: 'not-due', why: 'no 1:1 in the next 24 hours', more: 1 },
      ],
    });

    expect(parseReceiptInput(text)).toEqual({ ok: true, value: [applied, notDue] });
    expect(parseReceiptInput('{"plugins": []}')).toEqual({ ok: true, value: [] });
  });

  it('refuses a text that is not the input form', () => {
    const form = 'the receipt input must be { "plugins": [{ "name", "hash", "result", "proof" (and "files") or "why" }] }';
    for (const text of [
      'not JSON',
      '[]',
      '{}',
      '{"plugins": {}}',
      '{"plugins": [null]}',
      '{"plugins": [[]]}',
      JSON.stringify({ plugins: [{ ...applied, name: 3 }] }),
      JSON.stringify({ plugins: [{ ...applied, hash: null }] }),
      JSON.stringify({ plugins: [{ ...applied, result: 1 }] }),
      JSON.stringify({ plugins: [{ ...applied, files: 'a.md' }] }),
      JSON.stringify({ plugins: [{ ...applied, files: ['a.md', ' '] }] }),
      JSON.stringify({ plugins: [{ ...applied, files: [1] }] }),
    ])
      expect([text, parseReceiptInput(text)]).toEqual([text, refused(form)]);
  });
});

describe('the receipt check of done', () => {
  it('P2: an entry with the hash of the file now for each rule and agent plugin passes', () => {
    expect(checkReceipt([applied, notDue], PLUGINS, false)).toEqual({ ok: true, value: undefined });
  });

  it('P1 and P4: a plugin with no entry, or no input at all, refuses and names each plugin', () => {
    expect(checkReceipt([], PLUGINS, false)).toEqual(refused('no receipt for: plan-copy, team-goals'));
    expect(checkReceipt([applied], PLUGINS, false)).toEqual(refused('no receipt for: team-goals'));
  });

  it('P3: an entry whose hash is not the hash of the file now refuses', () => {
    expect(checkReceipt([{ ...applied, hash: 'cccccccccccc' }, notDue], PLUGINS, false)).toEqual(
      refused('changed during the run: plan-copy: read it again (`plugins`), then write the receipt again')
    );
  });

  it('P6: with no rule or agent plugin, no entry is necessary', () => {
    expect(checkReceipt([], [], false)).toEqual({ ok: true, value: undefined });
  });

  it('P10: an entry that names no rule or agent plugin refuses', () => {
    expect(checkReceipt([applied, notDue, { ...notDue, name: 'plan-cpy' }], PLUGINS, false)).toEqual(refused('no rule or agent plugin named: plan-cpy'));
  });

  it('P11: applied needs proof, not-due and failed need why, and no other result passes', () => {
    expect(checkReceipt([{ ...applied, proof: null }, notDue], PLUGINS, false)).toEqual(refused('plan-copy: applied needs proof'));
    expect(checkReceipt([applied, { ...notDue, why: null }], PLUGINS, false)).toEqual(refused('team-goals: not-due needs why'));
    expect(checkReceipt([applied, { ...notDue, result: 'failed', why: null }], PLUGINS, false)).toEqual(refused('team-goals: failed needs why'));
    expect(checkReceipt([applied, { ...notDue, result: 'done' }], PLUGINS, false)).toEqual(refused('team-goals: result must be applied, not-due or failed, not "done"'));
    expect(checkReceipt([applied, { ...notDue, result: 'failed', why: 'the task is locked' }], PLUGINS, false)).toEqual({ ok: true, value: undefined });
    expect(checkReceipt([{ ...applied, result: 'not-due', proof: null, why: 'before 13:00' }, notDue], PLUGINS, false)).toEqual({ ok: true, value: undefined });
  });

  it('P8 and P17: with nothing new, only the always plugins need an entry', () => {
    expect(checkReceipt([], PLUGINS, true)).toEqual(refused('no receipt for: plan-copy'));
    expect(checkReceipt([applied], PLUGINS, true)).toEqual({ ok: true, value: undefined });
    expect(checkReceipt([], [TEAM_GOALS], true)).toEqual({ ok: true, value: undefined });
  });

  it('P20: with nothing new, an entry for a plugin that is not always is checked, not refused for being there', () => {
    expect(checkReceipt([applied, notDue], PLUGINS, true)).toEqual({ ok: true, value: undefined });
    expect(checkReceipt([applied, { ...notDue, hash: 'x' }], PLUGINS, true)).toEqual(
      refused('changed during the run: team-goals: read it again (`plugins`), then write the receipt again')
    );
  });
});

const entry = (name: string, files?: ReadonlyArray<string>, result = 'applied'): ReceiptEntry => ({ ...applied, name, result, ...(files !== undefined && { files }) });

describe('the files that a plugin left', () => {
  it('an applied agent plugin needs the list, also an empty one; a rule plugin, and an agent plugin that is not applied, do not', () => {
    expect(receiptFilesOf([entry('notes')], ['notes'], 'work')).toEqual(
      refused('notes: an agent plugin that is applied needs files, the list of the files that it left in this run ([] for no file)')
    );
    expect(receiptFilesOf([entry('notes', []), entry('plan-copy'), entry('other', undefined, 'not-due')], ['notes', 'other'], 'work')).toEqual({ ok: true, value: [] });
  });

  it('gives the path of each file: from the workspace, or a full path', () => {
    const files = ['.auto-chef/data/notes/a.md', './b.md', String.raw`C:\data\c.md`, '/data/d.md'];

    expect(receiptFilesOf([entry('notes', files), entry('plan-copy', ['b.md'])], ['notes'], 'work')).toEqual({
      ok: true,
      value: [
        { plugin: 'notes', path: 'work/.auto-chef/data/notes/a.md' },
        { plugin: 'notes', path: 'work/b.md' },
        { plugin: 'notes', path: 'C:/data/c.md' },
        { plugin: 'notes', path: '/data/d.md' },
        { plugin: 'plan-copy', path: 'work/b.md' },
      ],
    });
  });

  it('a file that is named two times refuses, also with another form of the path', () => {
    expect(receiptFilesOf([entry('notes', ['a/b.md', 'c.md', String.raw`.\a\b.md`])], ['notes'], 'work')).toEqual(refused('notes: files names work/a/b.md two times'));
  });
});

describe('the receipt of a close', () => {
  it('keeps the hash of each plugin and the entries, and reads back as the same receipt', () => {
    const receipt = receiptOf(AT, PLUGINS, [applied, notDue], null);

    expect(receipt).toEqual({
      at: AT,
      noReceipt: null,
      plugins: [
        { name: 'plan-copy', hash: 'aaaaaaaaaaaa' },
        { name: 'team-goals', hash: 'bbbbbbbbbbbb' },
      ],
      entries: [applied, notDue],
    });
    expect(receiptText(receipt).endsWith('}\n')).toBe(true);
    expect(parseReceipt(receiptText(receipt))).toEqual(receipt);
    const byHand = receiptText(receiptOf(AT, [], [], 'closed by hand'));
    const withFiles = receiptOf(AT, PLUGINS, [{ ...applied, files: ['a.md'] }], null);
    expect(parseReceipt(receiptText(withFiles))).toStrictEqual(withFiles);
    expect(parseReceipt(byHand)).toEqual({ at: AT, noReceipt: 'closed by hand', plugins: [], entries: [] });
  });

  it('a file that is not a receipt reads as nothing', () => {
    const good = JSON.parse(receiptText(receiptOf(AT, PLUGINS, [applied], null))) as Record<string, unknown>;
    for (const text of [
      'not JSON',
      JSON.stringify({ ...good, at: 'later' }),
      JSON.stringify({ ...good, plugins: {} }),
      JSON.stringify({ ...good, entries: null }),
      JSON.stringify({ ...good, plugins: [{ name: 'x' }] }),
      JSON.stringify({ ...good, entries: [{ name: 'x' }] }),
      JSON.stringify({ ...good, plugins: [null] }),
    ])
      expect([text, parseReceipt(text)]).toEqual([text, undefined]);
  });
});

describe('the plugins that changed since the last close', () => {
  const last: Receipt = receiptOf(AT, PLUGINS, [], null);

  it('P9: with no last receipt, none: the first run after the update is a baseline', () => {
    expect(pluginsChangedOf(undefined, PLUGINS)).toEqual([]);
  });

  it('P5 and P16: a changed, a new and a removed plugin, by name', () => {
    const now: ReadonlyArray<AccountedPlugin> = [
      { ...PLAN_COPY, hash: 'dddddddddddd' },
      { name: 'alerts', hash: 'eeeeeeeeeeee', always: false },
    ];

    expect(pluginsChangedOf(last, now)).toEqual([
      { name: 'alerts', change: 'new' },
      { name: 'plan-copy', change: 'changed' },
      { name: 'team-goals', change: 'removed' },
    ]);
    expect(pluginsChangedOf(last, PLUGINS)).toEqual([]);
  });
});
