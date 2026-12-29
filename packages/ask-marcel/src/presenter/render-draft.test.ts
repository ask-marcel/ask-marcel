import { describe, expect, it } from 'bun:test';
import { renderDraft, renderShown } from './render-plugins.ts';

const text = '---\nkind: rule\nsteps: plan\n---\n## Rules\n- Say "late" first.\n- **Proof:** the word "late".\n';

describe('printing a plugin text that waits for the yes of the owner', () => {
  it('the draft prints as one JSON document, and its text comes back letter for letter', () => {
    const draft = {
      name: 'late-orders',
      kind: 'rule',
      steps: ['plan'],
      always: false,
      file: '.marcel/plugins-draft/late-orders.md',
      replaces: false,
      command: null,
      files: ['.marcel/plugins/late-orders.md'],
      warnings: [],
      fingerprint: '0123456789abcdef',
      text,
    };

    const printed = JSON.parse(renderDraft(draft));

    expect(printed).toEqual(draft);
    expect(printed.text).toBe(text);
  });

  it('the plugin that got the yes prints in a list of approved plugins, as after "plugins approve"', () => {
    const approved = { name: 'late-orders', kind: 'rule', command: null, files: ['.marcel/plugins/late-orders.md'] };

    expect(JSON.parse(renderShown(approved))).toEqual({ approved: [approved] });
  });
});
