import { useContext, useEffect, useRef, type MutableRefObject, type ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';

import { FoldContext, type FoldState } from './useFolds';

export function FoldGroup({ state, children }: { readonly state: FoldState; readonly children: ReactNode }) {
  return <FoldContext.Provider value={state}>{children}</FoldContext.Provider>;
}

export interface FoldProps {
  readonly id: string;
  readonly title: string;
  readonly testId: string;
  /** Shown before the title: the panel's steps are in an order. */
  readonly number?: number;
  /** The current choice, read without opening (« Bistrot »). */
  readonly value?: string | null;
  /** `value` is the shop's own words, not editor copy. */
  readonly valueIsContent?: boolean;
  readonly hint?: string;
  /** A button of the block, beside its title. */
  readonly action?: ReactNode;
  readonly sectionRef?: MutableRefObject<HTMLElement | null>;
  readonly children: ReactNode;
}

/**
 * One block of a left panel: its title opens it (+) and closes it (−), and opening it
 * closes the others. A closed block stays mounted, only hidden: a half-typed field or a
 * search in it is still there when it is opened again.
 */
export function Fold({ id, title, testId, number, value, valueIsContent, hint, action, sectionRef, children }: FoldProps) {
  const folds = useContext(FoldContext);
  if (!folds) throw new Error('Fold must be inside a FoldGroup');
  const open = folds.openId === id;
  const head = useRef<HTMLDivElement | null>(null);
  const wasOpen = useRef(open);

  // The block that just closed above may have been tall: keep this title in sight.
  useEffect(() => {
    if (open && !wasOpen.current) head.current?.scrollIntoView?.({ block: 'nearest' });
    wasOpen.current = open;
  }, [open]);

  const Icon = open ? Minus : Plus;
  return (
    <section
      ref={sectionRef}
      className="pbe-fold"
      data-open={open ? 'true' : undefined}
      data-testid={testId}
      aria-label={title}
      tabIndex={sectionRef ? -1 : undefined}
    >
      <div className="pbe-fold-head" ref={head}>
        <h2>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`${testId}-body`}
            data-testid={`${testId}-toggle`}
            onClick={() => folds.setOpenId(open ? null : id)}
          >
            <span className="pbe-fold-title">
              {number === undefined ? null : <span aria-hidden>{number} · </span>}
              {title}
            </span>
            {value ? (
              <span className="pbe-fold-value" data-pb-content={valueIsContent ? 'true' : undefined}>
                {value}
              </span>
            ) : null}
            <span className="pbe-fold-sign" aria-hidden>
              <Icon />
            </span>
          </button>
        </h2>
        {action}
      </div>
      <div id={`${testId}-body`} className="pbe-fold-body" hidden={!open}>
        {hint ? <p className="pbe-fold-hint">{hint}</p> : null}
        {children}
      </div>
    </section>
  );
}
