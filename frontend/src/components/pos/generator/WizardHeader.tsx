import { Link } from 'react-router-dom';
import { ArrowLeft, Check } from 'lucide-react';
import { cn } from '@/lib/utils';

const STEPS = ['Activité', 'Modules', 'Design', 'Licence', 'Installation'];

interface WizardHeaderProps {
  step: number;
  /** Goes back to a step already done. */
  onStep: (step: number) => void;
}

/** The generator's top bar: the way back to the portal, and the named steps. */
export default function WizardHeader({ step, onStep }: WizardHeaderProps) {
  // Once the till is created there is nothing left to go back and change.
  const finished = step >= STEPS.length;
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-b border-border bg-card px-6 py-3">
      <Link
        to="/dashboard/projects"
        className="flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground lg:w-40"
      >
        <ArrowLeft className="size-4" />
        Mes caisses
      </Link>
      <ol className="flex flex-1 items-center justify-center gap-1.5" aria-label="Étapes">
        {STEPS.map((label, i) => {
          const n = i + 1;
          const done = n < step;
          const current = n === step;
          return (
            <li key={label} className="flex items-center gap-1.5">
              {i > 0 && <span className={cn('h-px w-5 xl:w-10', n <= step ? 'bg-primary' : 'bg-border')} />}
              <button
                type="button"
                disabled={!done || finished}
                aria-current={current ? 'step' : undefined}
                onClick={() => onStep(n)}
                className={cn(
                  'flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  current ? 'bg-muted font-semibold text-foreground' : 'text-muted-foreground',
                  done && !finished && 'hover:bg-muted hover:text-foreground',
                )}
              >
                <span
                  className={cn(
                    'grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold',
                    done || current ? 'bg-primary text-primary-foreground' : 'border border-border',
                  )}
                >
                  {done ? <Check className="size-3.5" /> : n}
                </span>
                {label}
              </button>
            </li>
          );
        })}
      </ol>
      <span className="hidden w-40 lg:block" />
    </header>
  );
}
