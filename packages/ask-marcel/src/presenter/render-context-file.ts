import { toJsonDocument } from './json-document.ts';

// What the `context-file` command prints. The presenter does not see the use-cases, so it names the shape it renders.
export type ContextFileView = { readonly path: string; readonly exists: boolean };

// One JSON document: the agent reads the path, and reads the file only when it exists.
export const renderContextFile = (contextFile: ContextFileView): string => toJsonDocument(contextFile);
