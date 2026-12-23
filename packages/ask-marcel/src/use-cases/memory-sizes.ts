import type { OverLimit } from '../domain/memory-limits.ts';
import { MEMORY_LIMITS, overLimitOf, pluginsOverLimit } from '../domain/memory-limits.ts';
import type { StaleFollowUp } from '../domain/stale-follow-ups.ts';
import { staleFollowUps } from '../domain/stale-follow-ups.ts';
import type { Files } from './ports/files.ts';

// The files that a run reads at its start, over their limits. A file that cannot be read is not counted:
// `missingMemory` names the memory file that a run needs, and `plugins` names a plugin file that is not valid.
export const overLimitIn = async (files: Files, memoryFolder: string, pluginsFolder: string): Promise<ReadonlyArray<OverLimit>> => {
  const memory = await Promise.all(MEMORY_LIMITS.map(async (limit) => ({ limit, text: await files.readText(`${memoryFolder}/${limit.file}`) })));
  const memoryOver = memory.flatMap(({ limit, text }) => (text.ok ? overLimitOf(limit, text.value) : []));
  const names = await files.listFileNames(pluginsFolder);
  if (!names.ok) return memoryOver;
  const plugins = await Promise.all(names.value.map(async (name) => ({ name, text: await files.readText(`${pluginsFolder}/${name}`) })));
  return [...memoryOver, ...pluginsOverLimit(plugins.flatMap(({ name, text }) => (text.ok ? { name, text: text.value } : [])))];
};

export const staleIn = async (files: Files, memoryFolder: string, now: Date): Promise<ReadonlyArray<StaleFollowUp>> => {
  const text = await files.readText(`${memoryFolder}/follow-ups.md`);
  return text.ok ? staleFollowUps(text.value, now) : [];
};
