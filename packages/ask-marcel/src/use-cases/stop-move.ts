import type { Result } from '../domain/result.ts';
import { err } from '../domain/result.ts';
import type { StepError } from './ports/step-error.ts';

export const stopMove = (cause: string, message: string): Result<never, StepError> => err({ step: 'moveWorkspace', cause, message });
