import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// The files that the zip must hold from the skill folder: the entry, the run, the install, the download script.
const REQUIRED = ['SKILL.md', 'INSTRUCTIONS.md', 'INSTALL.md', 'get-tools.ps1'];

// The value of a key of the front matter of SKILL.md, on one line, with its quotes removed.
const fieldOf = (frontMatter: string, key: string): string => {
  const line = frontMatter.split('\n').find((entry) => entry.trimStart().startsWith(`${key}:`)) ?? '';
  return line
    .slice(line.indexOf(':') + 1)
    .trim()
    .replace(/^"(.*)"$/, '$1');
};

// The Agent Skills format: the folder name equals `name`, and `description` has 1 to 1,024 characters.
// The version of the text (`metadata.version`) must equal the version of the package.
export const checkSkillText = (folder: string, version: string): void => {
  const missing = REQUIRED.filter((name) => !existsSync(path.join(folder, name)));
  if (missing.length > 0) throw new Error(`the skill folder has no ${missing.join(', ')}`);
  const text = readFileSync(path.join(folder, 'SKILL.md'), 'utf8');
  const [, frontMatter = ''] = text.split(/^---\s*$/m, 2);
  const name = fieldOf(frontMatter, 'name');
  if (name !== path.basename(folder)) throw new Error(`SKILL.md names "${name}", but its folder is "${path.basename(folder)}"`);
  const description = fieldOf(frontMatter, 'description');
  if (description.length === 0 || description.length > 1024) throw new Error(`the description of SKILL.md has ${description.length} characters, not 1 to 1,024`);
  const textVersion = fieldOf(frontMatter, 'version');
  if (textVersion !== version) throw new Error(`SKILL.md is version "${textVersion}", the package is version "${version}"`);
};

// The files of the skill text about plugins: the format reference, its neutral samples, and the page on slow plugins.
const PLUGIN_TEXT: ReadonlySet<string> = new Set(['references/plugins.md', 'references/plugin-samples.md', 'references/slow-plugins.md']);

// A plugin file or folder never goes into the public package: only these files of the skill text do.
export const pluginFilesIn = (folder: string): ReadonlyArray<string> =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((entry) => !entry.split(/[\\/]/).includes('node_modules'))
    .filter((entry) => /plugin/i.test(entry) && !PLUGIN_TEXT.has(entry.replaceAll('\\', '/')));
