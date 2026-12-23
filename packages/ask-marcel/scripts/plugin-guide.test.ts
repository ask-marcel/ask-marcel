import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parsePlugin, proofOf } from '../src/domain/plugin.ts';

// The plugin guide of the skill text must not drift from the parser: each sample of the guide goes through the real
// parser, and each parser reason that the guide prints must be the text that the parser gives.
const REFERENCES = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel-auto-chef', 'references');
const guide = readFileSync(path.join(REFERENCES, 'plugins.md'), 'utf8').replaceAll('\r\n', '\n');
// The samples are in their own file, so that the guide stays under its word limit.
const sampleGuide = readFileSync(path.join(REFERENCES, 'plugin-samples.md'), 'utf8').replaceAll('\r\n', '\n');

// Each sample: the label line before it (`script`:, `agent`:, ...), and the text of its fenced block.
const samplesOf = (text: string): ReadonlyArray<{ readonly label: string; readonly body: string }> =>
  Array.from(text.matchAll(/^`(\w+)`[^\n]*:\n\n```markdown\n(---\n[\s\S]*?)\n```$/gm), (match) => ({ label: match[1] ?? '', body: match[2] ?? '' }));

// The first cell of each row of the problem table that quotes a reason.
const quotedReasonsOf = (text: string): ReadonlyArray<string> => Array.from(text.matchAll(/^\| "([^"]+)" \|/gm), (match) => match[1] ?? '');

const lines = (...parts: ReadonlyArray<string>): string => parts.join('\n');

// A file name and a text that give each reason of the parser. The reasons of a run (`stopped after`, `exit code`) come from collect.
const PARSER_INPUTS: Readonly<Record<string, readonly [string, string]>> = {
  'the file must start with a front matter block between two --- lines': ['notes.md', 'no front matter'],
  'the file name must be lower-case letters, digits and hyphens, with a letter first': ['My Plugin.md', lines('---', 'kind: agent', '---', 'rules')],
  'kind must be script, agent, tool or rule': ['notes.md', lines('---', 'name: notes', 'kind: robot', '---', 'rules')],
  'a rule plugin needs a steps line': ['notes.md', lines('---', 'name: notes', 'kind: rule', '---', '## Rules', '- A rule.')],
  'steps must name triage, research, decisions, write or plan': ['notes.md', lines('---', 'name: notes', 'kind: rule', 'steps: collect', '---', '## Rules', '- A rule.')],
  'a rule plugin needs a ## Rules section': ['notes.md', lines('---', 'name: notes', 'kind: rule', 'steps: plan', '---', '## Map')],
  'a rule plugin cannot start a program': ['notes.md', lines('---', 'name: notes', 'kind: rule', 'steps: plan', 'run: x.exe', '---', '## Rules', '- A rule.')],
  'a script plugin needs a run line with its command': ['notes.md', lines('---', 'name: notes', 'kind: script', '---', 'rules')],
  'run has a quote that is not closed': ['notes.md', lines('---', 'name: notes', 'kind: script', 'run: "C:/My Tools/x.exe', '---', 'rules')],
  'timeout_minutes must be a whole number from 1 to 120': ['notes.md', lines('---', 'name: notes', 'kind: script', 'run: x.exe', 'timeout_minutes: 500', '---', 'rules')],
  'a tool plugin needs a ## Research section with its commands': ['notes.md', lines('---', 'name: notes', 'kind: tool', '---', '## Rules', '- Read only.')],
};
const RUN_REASONS: ReadonlySet<string> = new Set(['stopped after <n> seconds', 'exit code <n>: ...']);

describe('the plugin guide of the skill text', () => {
  it('each sample of the guide is valid for the parser, with its kind; the agent and rule samples have a Proof line, and the rule sample names its steps', () => {
    const samples = samplesOf(sampleGuide);

    expect(samples.map((sample) => sample.label)).toEqual(['script', 'agent', 'tool', 'rule']);
    for (const sample of samples) {
      const plugin = parsePlugin(`${sample.label}.md`, sample.body);
      expect([sample.label, plugin.ok && plugin.value.kind]).toEqual([sample.label, sample.label]);
      const accounted = sample.label === 'agent' || sample.label === 'rule';
      expect([sample.label, plugin.ok && proofOf(plugin.value.rules) !== null]).toEqual([sample.label, accounted]);
    }
    const rule = parsePlugin('rule.md', samples.find((sample) => sample.label === 'rule')?.body ?? '');
    expect(rule.ok && rule.value.kind === 'rule' && rule.value.steps).toEqual(['triage', 'write']);
  });

  it('each reason that the guide quotes is the text of the parser, or a reason of collect', () => {
    const reasons = quotedReasonsOf(guide);

    expect(reasons.length).toBeGreaterThanOrEqual(Object.keys(PARSER_INPUTS).length);
    for (const reason of reasons) {
      if (RUN_REASONS.has(reason)) continue;
      const input = PARSER_INPUTS[reason];
      expect([reason, input === undefined ? 'no input for this reason' : 'input']).toEqual([reason, 'input']);
      const parsed = parsePlugin(...(input ?? ['notes.md', '']));
      expect([reason, !parsed.ok && parsed.error.message.startsWith(reason)]).toEqual([reason, true]);
    }
    for (const reason of Object.keys(PARSER_INPUTS)) expect([reason, reasons.includes(reason)]).toEqual([reason, true]);
  });
});
