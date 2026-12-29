import type { LocalTime } from './zone-time.ts';

// The name of a backup has its local day and time, so that a person finds the right one. A second one of the same minute gets a number.
const NAME = /^ask-marcel-backup-\d{4}-\d{2}-\d{2}-\d{4}(?:-\d+)?\.zip$/;

export const isBackupName = (name: string): boolean => NAME.test(name);

export const backupName = ({ day, time }: Pick<LocalTime, 'day' | 'time'>, turn: number): string => {
  const number = turn === 1 ? '' : `-${turn}`;
  return `ask-marcel-backup-${day}-${time.replace(':', '')}${number}.zip`;
};
