export type Recipient = { readonly field: 'to' | 'cc'; readonly address: string; readonly name: string };

// One message of the ask-marcel-office-sync message index (`Mailbox/_meta/messages.jsonl`), with the fields that
// the change gate reads. The key does not change when the message moves to a different folder:
// it is the `internet_message_id`, or the Graph `message_id` for a message that has none.
export type IndexedMessage = {
  readonly key: string;
  // The Graph id of the message at the last sync, or '' when the index has none. A move gives the message a new id.
  readonly messageId?: string;
  readonly utc: string;
  readonly direction: 'received' | 'sent' | 'draft';
  readonly from: string;
  readonly subject: string;
  readonly folder: string;
  // `deleted` or `junk`, also for a folder inside one of them, in each language of the mailbox. '' for another folder.
  // Absent when the store does not give it (ask-marcel-office-sync 0.3.0 and older).
  readonly folderRole?: string;
  readonly flag: string;
  readonly categories: ReadonlyArray<string>;
  readonly importance: string;
  readonly note: string;
  // The addresses in To, to tell two drafts with one subject apart.
  readonly to: ReadonlyArray<string>;
  // Each person in To and Cc. Absent when the index does not give both lists, with a name for each address.
  readonly recipients?: ReadonlyArray<Recipient>;
  // The place of the message in its thread note, for example `2/5`: the second `## ` section holds its text.
  readonly position: string;
};
