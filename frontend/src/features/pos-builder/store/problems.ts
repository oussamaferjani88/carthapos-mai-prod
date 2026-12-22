import type { PlacementProblem, PlacementProblemCode } from './guardrails';

/**
 * Why the builder refused something.
 *
 * A problem carries BOTH a machine code and an English diagnostic. The code is
 * what the UI translates — one i18n key per guardrail, so the message is never a
 * hardcoded English string — and the English text is kept for the console, for
 * `lastProblems` assertions, and for anyone reading a bug report where the
 * translated copy is unavailable.
 *
 * Reducing a problem to a bare string (which this module replaces) throws away
 * the instance id, so a message about an overlap could not say WHICH two boxes,
 * and it forces the canvas to either show English or lose the detail.
 */
export type BuilderProblemCode =
  | PlacementProblemCode
  /** The user pressed Delete on a widget the contract marks `required`. */
  | 'delete-required'
  | 'lock-required'
  | 'unlock-required'
  /** `Ctrl+D` on a singleton, which would be refused on the next interaction. */
  | 'duplicate-singleton'
  /** "Copy tablet to mobile" when the source breakpoint has no layout yet. */
  | 'copy-from-empty'
  /**
   * Drop-target refusals. These happen while the pointer is still over the
   * canvas, so the reducer never sees them; they are computed by
   * `canvas/dropValidation.ts` and shown as a red ghost.
   */
  | 'drop-out-of-bounds'
  | 'drop-occupied'
  | 'drop-below-min-size'
  | 'drop-above-max-size'
  | 'drop-zero-size'
  | 'drop-not-allowed-here';

export interface BuilderProblem {
  readonly code: BuilderProblemCode;
  /** The widget this is about, when it is about one. */
  readonly instanceId?: string;
  /** English diagnostic. The UI must translate from `code`, never show this. */
  readonly message: string;
}

export function problem(
  code: BuilderProblemCode,
  message: string,
  instanceId?: string,
): BuilderProblem {
  return instanceId === undefined ? { code, message } : { code, message, instanceId };
}

/** A guardrail failure, re-shaped into the same shape the UI consumes. */
export function fromPlacement(failure: PlacementProblem): BuilderProblem {
  return { code: failure.code, instanceId: failure.instanceId, message: failure.message };
}
/**
 * Problem code → translation key.
 *
 * EXPLICIT, NOT A TRANSFORM. The codes are kebab (`not-allowed-on-page`) and the
 * translation keys are camel (`notAllowedOnPage`), so a regex would have to split
 * and camel-case in three different ways — and `drop-*` codes share their base key
 * with the non-drop rule that produces the same message. Guessing that mapping is
 * how a French UI ends up showing the literal string `problems.not-allowed-on-page`.
 *
 * Exhaustive over every code: the `Record` is typed against `BuilderProblemCode`,
 * so adding a code without a translation is a compile error rather than a raw key
 * discovered in production.
 */
export const PROBLEM_I18N_KEYS: Readonly<Record<BuilderProblemCode, string>> = {
  'out-of-bounds': 'problems.outOfBounds',
  'too-small': 'problems.belowMinSize',
  'below-min-size': 'problems.belowMinSize',
  'above-max-size': 'problems.aboveMaxSize',
  'zero-size': 'problems.zeroSize',
  'not-on-breakpoint': 'problems.notOnBreakpoint',
  'not-allowed-on-page': 'problems.notAllowedOnPage',
  'duplicate-singleton': 'problems.duplicateSingleton',
  'unresolved-overlap': 'problems.unresolvedOverlap',
  'delete-required': 'problems.deleteRequired',
  'lock-required': 'problems.lockRequired',
  'unlock-required': 'problems.unlockRequired',
  'copy-from-empty': 'problems.copyFromEmpty',
  // Drop-target refusals reuse the rule they name: the operator does not care that
  // the check ran before the drop rather than after.
  'drop-out-of-bounds': 'problems.outOfBounds',
  'drop-occupied': 'problems.unresolvedOverlap',
  'drop-below-min-size': 'problems.belowMinSize',
  'drop-above-max-size': 'problems.aboveMaxSize',
  'drop-zero-size': 'problems.zeroSize',
  'drop-not-allowed-here': 'problems.notAllowedOnPage',
};
