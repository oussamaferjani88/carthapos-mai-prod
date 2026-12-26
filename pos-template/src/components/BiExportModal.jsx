import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Progress } from './ui/progress';
import { Badge } from './ui/badge';
import { Download, FileArchive, CheckCircle2, AlertCircle, Loader2, FileText } from 'lucide-react';
import { Card, CardContent } from './ui/card';
import { tr } from '@/lib/i18n';

const EXPORT_STEPS = {
  IDLE: 'idle',
  CONFIRMING: 'confirming',
  EXPORTING: 'exporting',
  DONE: 'done',
  ERROR: 'error'
};

export default function BiExportModal({ open, onOpenChange }) {
  const [step, setStep] = useState(EXPORT_STEPS.IDLE);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!open) {
      setStep(EXPORT_STEPS.IDLE);
      setProgress(0);
      setResult(null);
      setError(null);
    }
  }, [open]);

  const handleExport = async () => {
    setStep(EXPORT_STEPS.EXPORTING);
    setProgress(10);

    if (!window.electronAPI || !window.electronAPI.exportBiData) {
      setStep(EXPORT_STEPS.ERROR);
      setError(tr('L\'export se fait dans l\'application de caisse.'));
      return;
    }

    try {
      setProgress(30);
      const res = await window.electronAPI.exportBiData();

      setProgress(100);
      setResult(res);
      setStep(EXPORT_STEPS.DONE);
    } catch (err) {
      console.error('BI Export error:', err);
      setStep(EXPORT_STEPS.ERROR);
      setError(err.message || tr('Erreur lors de l\'export BI'));
    }
  };

  const openFileLocation = () => {
    if (result && result.filePath) {
      if (window.electronAPI && window.electronAPI.invoke) {
        window.electronAPI.invoke('shell:showItemInFolder', result.filePath).catch(console.error);
      }
    }
  };

  const reset = () => {
    setStep(EXPORT_STEPS.IDLE);
    setProgress(0);
    setResult(null);
    setError(null);
  };

  const formatSize = (bytes) => {
    if (!bytes) return '0 B';
    const sizes = ['B', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return Math.round(bytes / Math.pow(1024, i) * 100) / 100 + ' ' + sizes[i];
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {step === EXPORT_STEPS.IDLE || step === EXPORT_STEPS.CONFIRMING ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileArchive className="h-5 w-5 text-primary" />
                {tr('Mes ventes pour le tableau de bord')}
              </DialogTitle>
              <DialogDescription>
                {tr('Un fichier avec l\'activité de votre boutique, à déposer dans votre portail CarthaPOS. Votre tableau de bord se met à jour avec.')}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2">
              <p className="text-sm">
                {tr('Il contient vos ventes, retours, produits, stock et caisses, et ce que vos autres modules ont enregistré.')}
              </p>
              <div className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
                <p className="font-medium text-foreground">{tr('Vos clients restent chez vous')}</p>
                <p>{tr('Leurs numéros, e-mails et adresses ne sont pas dans ce fichier. Rien n\'est envoyé tout seul : c\'est vous qui déposez le fichier.')}</p>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {tr('Annuler')}
              </Button>
              <Button onClick={handleExport}>
                <Download className="me-2 h-4 w-4" />
                {tr('Créer le fichier')}
              </Button>
            </DialogFooter>
          </>
        ) : step === EXPORT_STEPS.EXPORTING ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                {tr('Création du fichier...')}
              </DialogTitle>
              <DialogDescription>
                {tr('Cela prend quelques secondes.')}
              </DialogDescription>
            </DialogHeader>

            <div className="py-6 space-y-4">
              <Progress value={progress} className="w-full" />
              <p className="text-center text-sm text-muted-foreground">
                {progress < 50 ? tr('Lecture de vos ventes...') : tr('Écriture du fichier...')}
              </p>
            </div>
          </>
        ) : step === EXPORT_STEPS.DONE ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-success">
                <CheckCircle2 className="h-5 w-5" />
                {tr('Fichier prêt')}
              </DialogTitle>
              <DialogDescription>
                {tr('Il reste à le déposer dans votre portail.')}
              </DialogDescription>
            </DialogHeader>

            <Card className="border-success/30 bg-success-soft">
              <CardContent className="pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{tr('Fichier')}</span>
                  <Badge variant="outline" className="font-mono text-xs">
                    {result?.fileName || 'bi_export.zip'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{tr('Taille')}</span>
                  <span className="text-sm">{formatSize(result?.fileSize)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{tr('Dossier')}</span>
                  <span className="text-xs text-muted-foreground truncate max-w-[200px]">
                    {result?.filePath || ''}
                  </span>
                </div>
              </CardContent>
            </Card>

            <div className="rounded-lg bg-primary-soft border border-primary/30 p-3 text-xs text-primary-text space-y-1">
              <p className="font-medium">{' '}{tr('Prochaine étape')}</p>
              <p>{tr('Ouvrez votre portail CarthaPOS, rubrique « Mon espace BI », et déposez-y ce fichier.')}</p>
            </div>

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={reset}>
                {tr('Recommencer')}
              </Button>
              <Button onClick={openFileLocation}>
                <FileText className="me-2 h-4 w-4" />
                {tr('Voir le fichier')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <AlertCircle className="h-5 w-5" />
                {tr('Le fichier n\'a pas été créé')}
              </DialogTitle>
              <DialogDescription>
                {tr('Vos données sont intactes. Réessayez.')}
              </DialogDescription>
            </DialogHeader>

            <Card className="border-destructive/30 bg-destructive-soft">
              <CardContent className="pt-4">
                <p className="text-sm text-destructive">{error || tr('Erreur inconnue')}</p>
              </CardContent>
            </Card>

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {tr('Fermer')}
              </Button>
              <Button onClick={handleExport}>
                <Loader2 className="me-2 h-4 w-4" />
                {tr('Réessayer')}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
