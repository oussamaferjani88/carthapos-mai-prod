import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/**
 * The builder's one confirmation dialog.
 *
 * A local wrapper rather than a shadcn dependency at each call site, so the
 * confirm/cancel semantics are written down once: the cancel button is focused on
 * open (shadcn's `AlertDialogCancel` takes focus by default), which is the safe
 * default for a destructive choice.
 *
 * The dialog's own strings are translated by the CALLER — they name a page, a
 * template or a widget, so they cannot live here.
 */
export interface ConfirmDialogProps {
  readonly open: boolean;
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  /** A second way to confirm ("apply, but keep my colours"). */
  readonly secondary?: { readonly label: string; readonly onConfirm: () => void };
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  secondary,
}: ConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => (!next ? onCancel() : undefined)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>{cancelLabel}</AlertDialogCancel>
          {secondary ? (
            <AlertDialogAction className="border border-[#E3E1DC] bg-white text-[#1A1D1F] hover:bg-[#F3F1ED]" onClick={secondary.onConfirm}>
              {secondary.label}
            </AlertDialogAction>
          ) : null}
          <AlertDialogAction onClick={onConfirm}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}