// The text under `## <version>` (or `## <version> - <date>`), up to the next `## ` heading.
export const changesOf = (changelog: string, version: string): string => {
  const sections = changelog.replaceAll('\r\n', '\n').split(/^## /m).slice(1);
  const section = sections.find((text) => text.split('\n', 1)[0]?.split(' ', 1)[0] === version);
  if (section === undefined) throw new Error(`CHANGELOG.md has no section ## ${version}`);
  return section.slice(section.indexOf('\n')).trim();
};

export const notesOf = (changes: string, sums: ReadonlyArray<string>): string =>
  [
    changes,
    '',
    '## Files',
    '',
    '| File | SHA-256 |',
    '|:---|:---|',
    ...sums.map((line) => line.trim().split(/\s+/, 2)).map(([sha256 = '', file = '']) => `| \`${file}\` | \`${sha256}\` |`),
    '',
    'Compare the SHA-256 of the zip. The Linux and Mac programs have no signature. The Windows program has one only when `VERSION.json` in its zip names a `signer`. The zip for Bun has no program of ours, so there is nothing to sign in it.',
    '',
  ].join('\n');
