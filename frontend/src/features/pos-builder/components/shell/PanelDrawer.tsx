import type { ReactNode } from 'react';

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

import { EDITOR_ROOT_CLASS } from './editorStyles';

export interface PanelDrawerProps {
  readonly side: 'left' | 'right';
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Already-translated heading. */
  readonly title: string;
  readonly children: ReactNode;
}

/**
 * Overlay form of a side panel, used below the 1280px breakpoint.
 *
 * `modal={false}` is deliberate: a modal sheet traps focus and locks the page
 * behind it, which makes the canvas un-reachable while a drawer is open. The
 * builder needs the canvas visible while adjusting a panel, so this is a
 * non-modal overlay that still closes on outside click and on Escape.
 */
export function PanelDrawer({
  side,
  open,
  onOpenChange,
  title,
  children,
}: PanelDrawerProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} modal={false}>
      <SheetContent
        side={side}
        data-testid={`builder-${side}-drawer`}
        // The sheet renders in a portal, outside the editor root: it carries the
        // root class itself so the editor's scoped styles still reach the panel.
        className={cn(
          EDITOR_ROOT_CLASS,
          'flex w-80 max-w-[85vw] flex-col gap-0 p-0',
          side === 'left' ? 'border-r' : 'border-l',
        )}
      >
        <SheetHeader className="border-b px-4 py-3">
          <SheetTitle className="text-sm">{title}</SheetTitle>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </SheetContent>
    </Sheet>
  );
}