import '@/i18n/config';

import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import type { BuilderProblem, BuilderProblemCode } from '../../store/problems';
import { useGuardrailProblems } from '../../store/selectors';

/**
 * Surfaces guardrail refusals as translated toasts.
 *
 * WHY THIS EXISTS AT ALL. The reducer has always recorded why it refused a commit in
 * `lastProblems`, and nothing rendered it: a nudged widget that could not move, a
 * required widget that refused to be deleted, and a `Ctrl+D` on a singleton all
 * failed SILENTLY. The layout did the right thing and the operator was told nothing,
 * which reads as a broken builder rather than a working guardrail.
 *
 * THE KEY COMES FROM THE CODE, NEVER FROM `problem.message`. The English diagnostic
 * is for the console and for bug reports; the operator gets translated copy.
 *
 * WHY IT IS DE-DUPLICATED BY CONSECUTIVE REPEAT. Arrow-keying a widget into a wall
 * dispatches one refusal per keypress. Unfiltered, that produced a stack of
 * identical toasts that covered the canvas the operator was still trying to use. A
 * refusal already on screen stays on screen; only a DIFFERENT refusal interrupts.
 */
const PROBLEM_KEYS: Record<BuilderProblemCode, string | null> = {
  // Placement guardrails. These are refusals of a MOVE or RESIZE, so the copy has to
  // explain that nothing happened rather than that a drop was rejected.
  'out-of-bounds': 'problems.outOfBounds',
  'too-small': 'problems.belowMinSize',
  'below-min-size': 'problems.belowMinSize',
  'above-max-size': 'problems.aboveMaxSize',
  'zero-size': 'problems.zeroSize',
  'not-on-breakpoint': 'problems.notOnBreakpoint',
  'not-allowed-on-page': 'problems.notAllowedOnPage',
  'duplicate-singleton': 'problems.duplicateSingleton',
  'unresolved-overlap': 'problems.unresolvedOverlap',
  // Refusals that are about a widget rather than a position.
  'delete-required': 'problems.deleteRequired',
  'lock-required': 'problems.lockRequired',
  'unlock-required': 'problems.unlockRequired',
  'copy-from-empty': 'problems.copyFromEmpty',
  // Drop-target refusals are shown as a red ghost at the pointer by
  // `EditableCanvas`; toasting them as well would double-report the same event.
  'drop-out-of-bounds': null,
  'drop-occupied': null,
  'drop-below-min-size': null,
  'drop-above-max-size': null,
  'drop-zero-size': null,
  'drop-not-allowed-here': null,
};

/** The identity of a refusal, for suppressing consecutive repeats. */
function fingerprint(problems: readonly BuilderProblem[]): string {
  return problems.map((entry) => `${entry.code}:${entry.instanceId ?? ''}`).join('|');
}

export function GuardrailToaster() {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const problems = useGuardrailProblems();
  const shown = useRef<string | null>(null);

  useEffect(() => {
    if (problems.length === 0) {
      // Reset so the same refusal can be shown again after a successful action.
      shown.current = null;
      return;
    }

    const next = fingerprint(problems);
    if (next === shown.current) return;
    shown.current = next;

    // One toast for the batch. `lastProblems` can carry several findings from a
    // single commit, and three toasts for one keystroke is the same noise problem.
    const [first] = problems;
    if (!first) return;
    const key = PROBLEM_KEYS[first.code];
    if (key === null) return;

    toast.error(t(key), { id: 'pb-guardrail' });
  }, [problems, t]);

  return null;
}