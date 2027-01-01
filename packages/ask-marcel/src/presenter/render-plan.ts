import { toJsonDocument } from './json-document.ts';

// What the `plan` command prints: the week file that it wrote, the zone of its times, and the copy that it kept.
export type PlanSummaryView = {
  readonly file: string;
  readonly zone: string;
  readonly zoneSource: string;
  readonly before: string | null;
  readonly previous: string | null;
  readonly open: number;
  readonly agendaRows: number;
  readonly agendaBadLines: number;
  readonly cleanUp: string;
  readonly inboxThreads: number | null;
  readonly leftOut?: ReadonlyArray<string>;
  readonly slowPlugins?: string;
  readonly firstPage?: 'chosen' | 'by date';
  readonly chooseRows?: string;
  readonly oldWords?: ReadonlyArray<string>;
};

export const renderPlan = (view: PlanSummaryView): string => toJsonDocument(view);
