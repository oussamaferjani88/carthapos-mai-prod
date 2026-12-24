import * as RadioGroup from '@radix-ui/react-radio-group';
import { CheckCircle2, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface Choice {
  id: string;
  title: string;
  text?: string;
  icon: LucideIcon;
}

interface ChoiceCardsProps {
  /** The question, read aloud with the group. */
  label: string;
  choices: Choice[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}

/** One choice among a few, each shown as a card. Same look as the module cards. */
export default function ChoiceCards({ label, choices, value, onChange, disabled }: ChoiceCardsProps) {
  return (
    <RadioGroup.Root
      aria-label={label}
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
    >
      {choices.map(({ id, title, text, icon: Icon }) => {
        const selected = id === value;
        return (
          <RadioGroup.Item
            key={id}
            value={id}
            aria-label={title}
            className={cn(
              'flex items-start gap-3 rounded-lg border p-4 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500',
              selected
                ? 'border-teal-500 bg-teal-50 shadow-sm'
                : 'border-border bg-card hover:border-[#b5b5b6] hover:shadow-sm',
            )}
          >
            <span className={cn('grid size-10 shrink-0 place-items-center rounded-md', selected ? 'bg-teal-100 text-teal-600' : 'bg-muted text-muted-foreground')}>
              <Icon className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{title}</span>
              {text && <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{text}</span>}
            </span>
            <CheckCircle2 className={cn('size-5 shrink-0 text-teal-600', !selected && 'invisible')} />
          </RadioGroup.Item>
        );
      })}
    </RadioGroup.Root>
  );
}
