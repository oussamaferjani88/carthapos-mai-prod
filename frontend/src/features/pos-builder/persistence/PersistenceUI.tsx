import { CorruptNoticeDialog } from './CorruptNoticeDialog';
import { DraftProposalDialog } from './DraftProposalDialog';
import { ImportResultDialog } from './ImportResultDialog';
import { LayoutPendingBanner } from './LayoutPendingBanner';

/**
 * Everything the persistence seam renders, mounted once by the shell: the
 * mount-time draft prompt, the import result, the corrupt-source notice and the
 * post-publish banner. Pure composition — this file exports only the component.
 */
export function PersistenceUI() {
  return (
    <>
      <DraftProposalDialog />
      <ImportResultDialog />
      <CorruptNoticeDialog />
      <LayoutPendingBanner />
    </>
  );
}