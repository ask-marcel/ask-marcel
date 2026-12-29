import { toJsonDocument } from './json-document.ts';

// What `backup` and `backup restore` print. `ask`: nothing was written, and the owner says first if a zip may go into this cloud.
export type BackupView = { readonly made: boolean } | { readonly applied: boolean };

export const renderBackup = (summary: BackupView): string => toJsonDocument(summary);
