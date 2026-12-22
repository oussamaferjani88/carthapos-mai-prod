import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Progress } from './ui/progress';
import { Badge } from './ui/badge';
import { Download, FileArchive, CheckCircle2, AlertCircle, Loader2, FileText } from 'lucide-react';
import { Card, CardContent } from './ui/card';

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
      setError('API d\'export non disponible. Utilisez l\'application Electron.');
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
      setError(err.message || 'Erreur lors de l\'export BI');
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
                Mes ventes pour le tableau de bord
              </DialogTitle>
              <DialogDescription>
                Un fichier avec l'activité de votre boutique, à déposer dans votre portail CarthaPOS.
                Votre tableau de bord se met à jour avec.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2">
              <p className="text-sm">
                Il contient vos ventes, retours, produits, stock et caisses, et ce que vos autres modules ont enregistré.
              </p>
              <div className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
                <p className="font-medium text-foreground">Vos clients restent chez vous</p>
                <p>Leurs numéros, e-mails et adresses ne sont pas dans ce fichier. Rien n'est envoyé tout seul : c'est vous qui déposez le fichier.</p>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Annuler
              </Button>
              <Button onClick={handleExport}>
                <Download className="mr-2 h-4 w-4" />
                Créer le fichier
              </Button>
            </DialogFooter>
          </>
        ) : step === EXPORT_STEPS.EXPORTING ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                Création du fichier...
              </DialogTitle>
              <DialogDescription>
                Cela prend quelques secondes.
              </DialogDescription>
            </DialogHeader>

            <div className="py-6 space-y-4">
              <Progress value={progress} className="w-full" />
              <p className="text-center text-sm text-muted-foreground">
                {progress < 50 ? 'Lecture de vos ventes...' : 'Écriture du fichier...'}
              </p>
            </div>
          </>
        ) : step === EXPORT_STEPS.DONE ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-success">
                <CheckCircle2 className="h-5 w-5" />
                Fichier prêt
              </DialogTitle>
              <DialogDescription>
                Il reste à le déposer dans votre portail.
              </DialogDescription>
            </DialogHeader>

            <Card className="border-success/30 bg-success-soft">
              <CardContent className="pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Fichier</span>
                  <Badge variant="outline" className="font-mono text-xs">
                    {result?.fileName || 'bi_export.zip'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Taille</span>
                  <span className="text-sm">{formatSize(result?.fileSize)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Dossier</span>
                  <span className="text-xs text-muted-foreground truncate max-w-[200px]">
                    {result?.filePath || ''}
                  </span>
                </div>
              </CardContent>
            </Card>

            <div className="rounded-lg bg-primary-soft border border-primary/30 p-3 text-xs text-primary-text space-y-1">
              <p className="font-medium"> Prochaine étape</p>
              <p>Ouvrez votre portail CarthaPOS, rubrique « Mon espace BI », et déposez-y ce fichier.</p>
            </div>

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={reset}>
                Recommencer
              </Button>
              <Button onClick={openFileLocation}>
                <FileText className="mr-2 h-4 w-4" />
                Voir le fichier
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <AlertCircle className="h-5 w-5" />
                Le fichier n'a pas été créé
              </DialogTitle>
              <DialogDescription>
                Vos données sont intactes. Réessayez.
              </DialogDescription>
            </DialogHeader>

            <Card className="border-destructive/30 bg-destructive-soft">
              <CardContent className="pt-4">
                <p className="text-sm text-destructive">{error || 'Erreur inconnue'}</p>
              </CardContent>
            </Card>

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Fermer
              </Button>
              <Button onClick={handleExport}>
                <Loader2 className="mr-2 h-4 w-4" />
                Réessayer
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
