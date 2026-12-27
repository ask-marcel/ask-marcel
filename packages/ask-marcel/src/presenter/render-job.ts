import { toJsonDocument } from './json-document.ts';

// What `background-job` prints: for how many work folders it started an update, or how the hold ended.
export type JobView = { readonly folders: number } | { readonly result: string };
export const renderJob = (view: JobView): string => toJsonDocument(view);
