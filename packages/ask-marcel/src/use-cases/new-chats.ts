import { dayBefore } from '../domain/calendar-day.ts';
import type { Change } from '../domain/changes.ts';
import { messagesSince, UNKNOWN } from '../domain/chat-news.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import { earliestLocal, isZoneName } from '../domain/zone-time.ts';
import type { Files } from './ports/files.ts';
import { storeSettingsPath } from './store-settings.ts';

type Places = { readonly files: Files; readonly storeFolder: string };
// `newChats`: the chat day notes that a store sync added, all counted in `extensionBaseline`.
type Counted = { readonly changes: ReadonlyArray<Change>; readonly extensionBaseline: number; readonly newChats?: ReadonlyArray<Change> };

// The zone of the day notes: the one that the chats keep, else the one of the store.
const zoneOfChats = async ({ files, storeFolder }: Places): Promise<string | undefined> => {
  const chats = await files.readText(`${storeFolder}/Chats/.sync-state.json`);
  const settings = await files.readText(await storeSettingsPath(files, storeFolder));
  const { zone } = jsonFieldsOf(chats.ok ? chats.value : '');
  const { timezone } = jsonFieldsOf(settings.ok ? settings.value : '');
  return [zone, timezone].find((name) => typeof name === 'string' && isZoneName(name)) as string | undefined;
};

// The owner added the chats, or older days of them, to the store after the last closed run. That copy is a baseline, but not the messages that
// came after that run started its collect (`lastStart`): no run read them. With no zone, the messages from the day before on are news.
export const withNewChats = async (places: Places, { changes, extensionBaseline, newChats = [] }: Counted, lastStart: string): Promise<Counted> => {
  if (newChats.length === 0) return { changes, extensionBaseline };
  const zone = await zoneOfChats(places);
  const border = zone === undefined ? dayBefore(new Date(lastStart), 1) : earliestLocal(lastStart, zone);
  const news = await Array.fromAsync(newChats, async (change): Promise<ReadonlyArray<Change>> => {
    if (change.source !== 'file' || change.path.slice(-13, -3) < border.slice(0, 10)) return [];
    const note = await places.files.readText(`${places.storeFolder}/${change.path}`);
    const messages = note.ok ? messagesSince(note.value, change.path, border) : UNKNOWN.messages;
    return messages === undefined ? [] : [{ ...change, messages }];
  });
  const found = news.flat();
  return { changes: [...changes, ...found], extensionBaseline: extensionBaseline - found.length };
};
