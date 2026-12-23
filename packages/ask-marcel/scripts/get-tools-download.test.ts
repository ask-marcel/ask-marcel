import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// The download part of get-tools.ps1, read as text. get-tools.test.ts runs the script, on Windows only and with a local
// folder, so no run there reaches a download.
const script = readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel-auto-chef', 'get-tools.ps1'), 'utf8');
const lines = script.split(/\r?\n/).filter((line) => !line.trimStart().startsWith('#'));

describe('the downloads of get-tools.ps1', () => {
  it('offer TLS 1.2 in addition to a fixed list of Windows, and leave the choice of Windows (0) alone, before the first download', () => {
    const tls = lines.findIndex((line) => /^ {2}\[Net\.ServicePointManager\]::SecurityProtocol = \[Net\.ServicePointManager\]::SecurityProtocol -bor \S*Tls12$/.test(line));
    const download = lines.findIndex((line) => line.includes('Invoke-WebRequest'));

    expect(lines[tls - 1]).toBe('if ([int][Net.ServicePointManager]::SecurityProtocol -ne 0) {');
    expect(download).toBeGreaterThan(tls);
  });

  it('each have a time limit, so that a server that does not answer cannot hold the script', () => {
    const downloads = lines.filter((line) => /Invoke-WebRequest|Invoke-RestMethod/.test(line));

    expect(downloads).not.toEqual([]);
    expect(downloads.filter((line) => !/-TimeoutSec [1-9]\d*/.test(line))).toEqual([]);
  });
});
