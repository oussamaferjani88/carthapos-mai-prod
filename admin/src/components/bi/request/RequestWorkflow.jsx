import { Check, CircleAlert } from 'lucide-react';
import { Card, CardContent } from '../../ui/card';
import { cn } from '../../../lib/utils';
import { WORKFLOW_STEPS } from '../../../lib/bi-labels';

export default function RequestWorkflow({ currentStep, isError, hasError, status }) {
  const isTerminal = status === 'REJECTED' || status === 'CANCELLED';

  return (
    <Card>
      <CardContent className="py-3">
        <p className="mb-2 text-sm font-semibold xl:hidden">{WORKFLOW_STEPS.find((step) => step.step === currentStep)?.label}</p>
        <ol className="flex gap-1.5">
          {WORKFLOW_STEPS.map((step) => {
            const isDone = !isError && step.step < currentStep;
            const isCurrent = step.step === currentStep;
            const failed = isCurrent && isError;
            return (
              <li key={step.step} className="min-w-0 flex-1" aria-current={isCurrent ? 'step' : undefined}>
                <span className={cn('block h-1.5 rounded-full', failed ? 'bg-destructive' : isCurrent && hasError ? 'bg-amber-500' : isDone || isCurrent ? 'bg-primary' : 'bg-border')} />
                <span className={cn('mt-1.5 hidden items-start gap-1 text-[13px] leading-tight xl:flex', isCurrent ? 'font-semibold' : 'text-muted-foreground')}>
                  {isDone && <Check className="mt-px size-3.5 shrink-0 text-primary" />}
                  {step.label}
                </span>
              </li>
            );
          })}
        </ol>

        {isTerminal ? (
          <div className="mt-3 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <CircleAlert className="h-4 w-4 shrink-0" />
            La demande a été {status === 'REJECTED' ? 'refusée' : 'annulée'} — elle s'arrête là.
          </div>
        ) : (
          hasError && (
            <div className="mt-3 flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
              <CircleAlert className="h-4 w-4 shrink-0" />
              Une étape du traitement a rencontré une erreur — consultez l'historique ci-dessous.
            </div>
          )
        )}
      </CardContent>
    </Card>
  );
}
