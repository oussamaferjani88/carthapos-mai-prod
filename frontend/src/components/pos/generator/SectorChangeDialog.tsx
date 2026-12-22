import { useTranslation } from 'react-i18next';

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

interface SectorChangeDialogProps {
  /** The sector the user picked; the dialog is open while it is set. */
  sectorName: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Asked before a new sector's preset replaces a module selection the user changed by
 * hand (MODULES_AUDIT.md §6 D3). « Garder ma sélection » leaves both the sector and the
 * modules as they were.
 */
export default function SectorChangeDialog({ sectorName, onConfirm, onCancel }: SectorChangeDialogProps) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={sectorName !== null} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <AlertDialogContent data-testid="sector-change-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('generator.sectorChange.title')}</AlertDialogTitle>
          <AlertDialogDescription>{t('generator.sectorChange.description', { sector: sectorName ?? '' })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>{t('generator.sectorChange.cancel')}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{t('generator.sectorChange.confirm')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
