import { PEOPLE_COLUMNS, PEOPLE_HEAD, peopleKeysOf } from '../domain/people-table.ts';
import type { TableSpec } from './kept-table.ts';

export const PEOPLE_TABLE: TableSpec = {
  step: 'people',
  file: 'memory/people.md',
  state: 'people-state.json',
  head: PEOPLE_HEAD,
  columns: PEOPLE_COLUMNS,
  keysOf: peopleKeysOf,
};
