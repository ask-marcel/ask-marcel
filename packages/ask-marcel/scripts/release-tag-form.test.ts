import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// The tag of a release is "v" + the version in each place that makes, checks or reads it. A tag starts the release
// workflow and no other one: "v*" is a form that a new workflow could also take.
const ROOT = path.join(import.meta.dir, '..', '..', '..');
const WORKFLOWS = path.join(ROOT, '.github', 'workflows');
const SKILL = path.join(ROOT, 'skills', 'ask-marcel-auto-chef');
const textOf = (folder: string, name: string): string => readFileSync(path.join(folder, name), 'utf8');

// A push event with a filter for branches only never starts for a tag. Without that filter, a push of a tag starts it too.
const startsOnTag = (on: unknown): boolean => {
  type Push = { readonly branches?: ReadonlyArray<string>; readonly tags?: ReadonlyArray<string> };
  if (typeof on === 'string') return ['push', 'create'].includes(on);
  if (Array.isArray(on)) return on.includes('push') || on.includes('create');
  const events = on as Readonly<Record<string, Push | null>>;
  if ('create' in events || 'release' in events) return true;
  return 'push' in events && (events['push']?.branches === undefined || events['push'].tags !== undefined);
};

describe('the tag of a release', () => {
  it('starts release.yml and no other workflow', () => {
    const names = readdirSync(WORKFLOWS).filter((name) => /\.ya?ml$/.test(name));
    const started = names.filter((name) => startsOnTag((Bun.YAML.parse(textOf(WORKFLOWS, name)) as { readonly on: unknown }).on));

    expect(started).toEqual(['release.yml']);
  });

  it('is the one that the scripts of the skill download from', () => {
    expect(textOf(SKILL, 'get-tools.ps1')).toContain('"https://github.com/ask-marcel/ask-marcel/releases/download/v$version"');
    expect(textOf(SKILL, 'get-tools.sh')).toContain('"https://github.com/ask-marcel/ask-marcel/releases/download/v$version"');
  });
});
