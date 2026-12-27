import { toJsonDocument } from './json-document.ts';

// What the `background` command prints. The presenter does not see the use-cases, so it names the shapes it renders.
export type BackgroundView = {
  readonly state: string;
  readonly hours: { readonly days: ReadonlyArray<string>; readonly from: string; readonly to: string } | null;
  readonly zone: string;
  readonly pausedUntil: string | null;
  readonly lastGood: string | null;
  readonly last: object | null;
  readonly stopped: string | null;
  readonly job: string;
};
export type TickView = { readonly result: string; readonly kind?: string; readonly cause?: string; readonly reason?: string };

export const renderBackground = (view: BackgroundView): string => toJsonDocument(view);
export const renderTick = (view: TickView): string => toJsonDocument(view);
