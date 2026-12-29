import { describe, expect, it } from 'bun:test';
import { zipOf } from './zip-write.ts';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
// The fields of the one central header in a zip of one file.
const headerOf = (zip: Uint8Array): { readonly time: number; readonly date: number; readonly mode: number } => {
  const view = Buffer.from(zip);
  const at = view.readUInt32LE(view.length - 6);
  return { time: view.readUInt16LE(at + 12), date: view.readUInt16LE(at + 14), mode: view.readUInt16LE(at + 40) };
};
const zipOfOne = (isProgram?: boolean): Uint8Array => {
  const zip = zipOf([{ name: 'a.md', data: bytes('abc'), ...(isProgram !== undefined && { isProgram }) }], new Date('2026-12-08T07:15:46Z'));
  return zip.ok ? zip.value : bytes('');
};

describe('an entry of a zip', () => {
  it('has its time in UTC, to two seconds', () => {
    const { time, date } = headerOf(zipOfOne());

    expect([time >> 11, (time >> 5) & 63, (time & 31) * 2]).toEqual([7, 15, 46]);
    expect([(date >> 9) + 1980, (date >> 5) & 15, date & 31]).toEqual([2026, 12, 8]);
  });

  it('can be started only when it is a program', () => {
    expect([zipOfOne(), zipOfOne(false), zipOfOne(true)].map((zip) => headerOf(zip).mode & 0o777)).toEqual([0o644, 0o644, 0o755]);
  });
});
