import { useState, useCallback, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import PageHeader from '../components/shared/PageHeader';
import { Button } from '../components/ui/button';
import api from '../lib/api';
import Step1Upload from './wizard/Step1Upload';
import Step2Validation from './wizard/Step2Validation';
import Step3RawPreview from './wizard/Step3RawPreview';
import Step4Preparation from './wizard/Step4Preparation';
import Step5TransformationPreview from './wizard/Step5TransformationPreview';
import Step6DimensionalModel from './wizard/Step6DimensionalModel';
import Step7LoadConfirm from './wizard/Step7LoadConfirm';
import Step8Dashboard from './wizard/Step8Dashboard';
import Step9Success from './wizard/Step9Success';

const STEPS = [
  { id: 1, label: 'Fichier' },
  { id: 2, label: 'Contrôle' },
  { id: 3, label: 'Aperçu' },
  { id: 4, label: 'Préparation' },
  { id: 5, label: 'Avant / Après' },
  { id: 6, label: 'Organisation' },
  { id: 7, label: 'Chargement' },
  { id: 8, label: 'Tableau de bord' },
  { id: 9, label: 'Rapport' },
];

export default function BiWizard() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [currentStep, setCurrentStep] = useState(1);
  const [uploadId, setUploadId] = useState(null);
  const [wizardData, setWizardData] = useState({});
  const [resuming, setResuming] = useState(false);

  const goToStep = useCallback((step) => {
    setCurrentStep(step);
    window.scrollTo(0, 0);
  }, []);

  // Resume from /bi-wizard?uploadId=<id> → jump to the first incomplete step
  // based on the upload status (plan §5 "BiWizard resume").
  useEffect(() => {
    const paramId = searchParams.get('uploadId');
    if (!paramId) return;
    let cancelled = false;
    setResuming(true);
    setUploadId(paramId);
    api.get(`/bi-uploads/${paramId}`)
      .then((res) => {
        if (cancelled) return;
        const status = res.data?.status || res.data?.data?.status;
        const stepByStatus = {
          UPLOADED: 2,
          VALIDATING: 2,
          QUEUED: 2,
          VALIDATED: 3,
          PREPARED: 5,
          COMPLETED: 8,
          FAILED: 2,
        };
        const step = stepByStatus[status] || 2;
        goToStep(step);
      })
      .catch((error) => {
        console.error('Failed to resume BI wizard:', error);
        goToStep(2);
      })
      .finally(() => {
        if (!cancelled) setResuming(false);
      });
    return () => {
      cancelled = true;
    };
  }, [searchParams, goToStep]);

  const handleBack = useCallback(() => {
    if (currentStep > 1) goToStep(currentStep - 1);
  }, [currentStep, goToStep]);

  const handleNext = useCallback(() => {
    if (currentStep < 9) goToStep(currentStep + 1);
  }, [currentStep, goToStep]);

  const handleUploadComplete = useCallback((id) => {
    setUploadId(id);
    goToStep(2);
  }, [goToStep]);

  const handleFinish = useCallback(() => {
    navigate('/bi-upload-portal');
  }, [navigate]);

  const updateWizardData = useCallback((data) => {
    setWizardData(prev => ({ ...prev, ...data }));
  }, []);

  const stepProps = { uploadId, wizardData, updateWizardData, onNext: handleNext, onBack: handleBack, goToStep };

  return (
    <div className="space-y-5">
      <PageHeader title="Importer des données" description="Du fichier du client à son tableau de bord, étape par étape." />

      {resuming && <p className="rounded-md bg-accent px-4 py-3 text-sm text-accent-foreground">Reprise de l'import à la première étape non terminée…</p>}

      <nav aria-label="Étapes de l'import">
        <p className="mb-2 text-sm xl:hidden">
          <span className="font-semibold">{STEPS[currentStep - 1].label}</span>
          <span className="text-muted-foreground"> · étape {currentStep} sur {STEPS.length}</span>
        </p>
        <ol className="flex gap-1.5">
          {STEPS.map((step) => (
            <li key={step.id} className="min-w-0 flex-1" aria-current={currentStep === step.id ? 'step' : undefined}>
              <span className={`block h-1.5 rounded-full ${currentStep >= step.id ? 'bg-primary' : 'bg-border'}`} />
              <span className={`mt-1.5 hidden text-[13px] leading-tight xl:block ${currentStep === step.id ? 'font-semibold' : 'text-muted-foreground'}`}>{step.label}</span>
            </li>
          ))}
        </ol>
      </nav>

      <div className="min-h-[400px]">
        {currentStep === 1 && <Step1Upload onComplete={handleUploadComplete} />}
        {currentStep === 2 && <Step2Validation {...stepProps} />}
        {currentStep === 3 && <Step3RawPreview {...stepProps} />}
        {currentStep === 4 && <Step4Preparation {...stepProps} />}
        {currentStep === 5 && <Step5TransformationPreview {...stepProps} />}
        {currentStep === 6 && <Step6DimensionalModel {...stepProps} />}
        {currentStep === 7 && <Step7LoadConfirm {...stepProps} />}
        {currentStep === 8 && <Step8Dashboard {...stepProps} />}
        {currentStep === 9 && <Step9Success {...stepProps} onFinish={handleFinish} />}
      </div>

      <div className="flex justify-between">
        <Button variant="outline" onClick={handleBack} disabled={currentStep === 1}>
          <ChevronLeft className="h-4 w-4 mr-1" /> Retour
        </Button>
        {currentStep < 9 && (
          <Button onClick={handleNext} disabled={!uploadId && currentStep === 1}>
            Suivant <ChevronRight className="h-4 w-4 ml-1" />
          </Button>
        )}
      </div>
    </div>
  );
}
