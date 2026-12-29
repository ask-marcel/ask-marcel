import { toJsonDocument } from './json-document.ts';

// What `backup` prints. `made: false`: nothing was written, and the owner says first if the zip may go into this cloud.
export type BackupView = { readonly made: boolean };

export const renderBackup = (summary: BackupView): string => toJsonDocument(summary);
