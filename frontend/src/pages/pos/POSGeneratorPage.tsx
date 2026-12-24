import { getAuthUser } from "@/lib/auth";
import { signupSectorOf } from "@/lib/signupSector";
import { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/portal/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import POSRealtimePreview from '@/components/pos/preview/POSRealtimePreview';
import POSGenerationProgress from '@/components/pos/generation/POSGenerationProgress';
import Step1BasicConfig from '@/components/pos/generator/Step1BasicConfig';
import Step2ModuleSelection from '@/components/pos/generator/Step2ModuleSelection';
import WizardHeader from '@/components/pos/generator/WizardHeader';
import SectorChangeDialog from '@/components/pos/generator/SectorChangeDialog';
import Step4License from '@/components/pos/generator/Step4License';
import Step5Results from '@/components/pos/generator/Step5Results';
import { Zap, Palette, Plus, Minus, Monitor, Smartphone, Tablet } from 'lucide-react';
import PageHeader from '@/components/shared/PageHeader';
import POSCustomizer from '@/components/pos/customizer/POSCustomizer';
import PosBuilderEntry from '@/features/pos-builder/LazyPosBuilder';
import { POS_BUILDER_V1 } from '@/features/pos-builder/config/featureFlag';


import { useClients, useSectors, usePOSModules, usePOSConfiguration, usePOSGenerator, useUSBDrives } from '@/hooks';
import { toast } from 'sonner';
import { useAccessMode } from '@/contexts/AccessModeContext';
import { editorTemplateFor, normalizeSectorId } from '@/services/sectors';
import './pos-generator-admin-theme.css';

// Applied to every root wrapper below so this page's shadcn components pick
// up the admin panel's design tokens (see pos-generator-admin-theme.css)
// without touching the client app's global theme (used by the public
// marketing pages, out of scope for this sync).
const THEME_CLASS = 'pos-gen-admin-theme';

export default function POSGeneratorPage() {
  const clientsHook = useClients();
  const sectorsHook = useSectors();
  const modulesHook = usePOSModules();
  const configHook = usePOSConfiguration();
  const generatorHook = usePOSGenerator();
  const usbHook = useUSBDrives();
  const { isUserMode, currentUserId, currentUserProfile } = useAccessMode();

  const [formData, setFormData] = useState({
    clientId: '',
    sector: '',
    licenseType: 'LIFETIME',
    bindingType: 'MACHINE',
    expirationDate: '',
    selectedUSB: '',
    forcePortableMode: false,
  });

  const [searchParams] = useSearchParams();
  const licenseIdParam = searchParams.get('licenseId');
  const projectRestoredRef = useRef(false);

  // Restore a saved POS project into the wizard (?licenseId=<id>).
  // Seeded after the module registry + sectors are available so prefill
  // values are not overwritten by default-loading effects.
  useEffect(() => {
    const licenseId = searchParams.get('licenseId');
    if (!licenseId || projectRestoredRef.current) return;
    projectRestoredRef.current = true;

    (async () => {
      try {
        const project = await generatorHook.loadProject(licenseId);
        if (!project) return;

        setFormData(prev => ({
          ...prev,
          clientId: project.clientId || prev.clientId,
          // An id stored by older code (the editor's 'grocery' / 'services'...) is mapped.
          sector: normalizeSectorId(project.sector) || project.sector || prev.sector,
          licenseType: project.licenseType || prev.licenseType,
          bindingType: project.bindingType || prev.bindingType,
          expirationDate: project.expirationDate || prev.expirationDate,
        }));

        if (project.configuration && Object.keys(project.configuration).length > 0) {
          configHook.setConfiguration(project.configuration);
        }
        if (project.modules && project.modules.length > 0) {
          modulesHook.setSelectedModules(project.modules);
        }
        // The restored selection is the client's: the sector's preset must not replace it.
        modulesHook.markSectorApplied(normalizeSectorId(project.sector) || project.sector || null);
        toast.success('Configuration du projet restaurée');
      } catch (err: any) {
        toast.error(err?.message || 'Impossible de restaurer la configuration du projet');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [licenseIdParam]);

  useEffect(() => {
    if (clientsHook.clients.length > 0 && !formData.clientId) {
      setFormData(prev => ({ ...prev, clientId: clientsHook.clients[0].id }));
    }
  }, [clientsHook.clients, formData.clientId]);

  useEffect(() => {
    if (sectorsHook.sectors.length > 0 && !formData.sector) {
      // The activity given at sign-up, else the first one.
      const chosen = signupSectorOf(getAuthUser()?.email);
      const first = sectorsHook.sectors.find((s) => s.id === chosen) ?? sectorsHook.sectors[0];
      setFormData(prev => ({ ...prev, sector: first.id }));
    }
  }, [sectorsHook.sectors, formData.sector]);

  // The sector chosen automatically (the first one) applies its preset too, once the
  // modules are loaded; a restored project (?licenseId=) keeps its own selection.
  const moduleRowsLoaded = Object.keys(modulesHook.modulesByCategory).length > 0;
  useEffect(() => {
    if (licenseIdParam || !formData.sector || !moduleRowsLoaded) return;
    const sector = sectorsHook.getSectorById(formData.sector);
    if (sector) modulesHook.setModulesForSector(sector);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.sector, moduleRowsLoaded, sectorsHook.sectors, licenseIdParam]);

  useEffect(() => {
    if (isUserMode && currentUserId && formData.clientId !== currentUserId) {
      setFormData(prev => ({ ...prev, clientId: currentUserId }));
    }
  }, [isUserMode, currentUserId, formData.clientId]);

  const handleClientChange = (clientId: string) => {
    setFormData(prev => ({ ...prev, clientId }));
  };

  // A new sector applies its preset (the effect above); re-choosing the same sector, or
  // coming back to step 1, keeps the selection. When the user changed the modules by
  // hand, the switch is confirmed first (SectorChangeDialog).
  const [pendingSectorId, setPendingSectorId] = useState<string | null>(null);
  const handleSectorChange = (sectorId: string) => {
    const sector = sectorsHook.getSectorById(sectorId);
    if (!sector) return;
    if (sectorId !== formData.sector && modulesHook.hasHandMadeSelection()) {
      setPendingSectorId(sectorId);
      return;
    }
    setFormData(prev => ({ ...prev, sector: sectorId }));
  };
  const confirmSectorChange = () => {
    if (pendingSectorId) setFormData(prev => ({ ...prev, sector: pendingSectorId }));
    setPendingSectorId(null);
  };

  const handleGenerate = async () => {
    await generatorHook.generatePOS({
      clientId: formData.clientId,
      sector: formData.sector,
      licenseType: formData.licenseType,
      bindingType: formData.bindingType,
      expirationDate: formData.expirationDate,
      selectedModules: modulesHook.selectedModules,
      configuration: { ...configHook.configuration, forcePortableMode: formData.forcePortableMode },
      selectedUSB: formData.selectedUSB,
    });
  };

  const handleDirectConvert = async () => {
    await generatorHook.directConvert({
      selectedModules: modulesHook.selectedModules,
      configuration: configHook.configuration,
    });
  };

  const handleQuickTest = async () => {
    await generatorHook.quickTest(configHook.configuration);
  };

  const canProceed = () => {
    switch (generatorHook.step) {
      case 1:
        return formData.clientId && formData.sector;
      case 2:
        return modulesHook.selectedModules.length > 0;
      case 3:
        return typeof configHook.configuration.businessName === 'string' && configHook.configuration.businessName.trim().length > 0;
      case 4:
        return (
          typeof configHook.configuration.businessName === 'string' &&
          configHook.configuration.businessName.trim().length > 0 &&
          formData.licenseType &&
          (formData.licenseType === 'LIFETIME' || formData.expirationDate)
        );
default:
      return false;
    }
  };

  // Phase 7 publish: the builder emits the merged payload (legacy flat keys +
  // validated layoutDocument) and this page persists it into the portal's
  // configuration hook, then runs the SAME advance the legacy save used, so the
  // business-name gate and wizard step change behave identically.
  // `saved`: the configuration just published by the editor. setConfiguration only
  // lands on the next render, so reading configHook here would check the OLD settings
  // (an empty name for a new client) and keep the owner stuck in the editor.
  const finishBuilderSave = (saved: { businessName?: unknown } = configHook.configuration) => {
    if (typeof saved.businessName !== 'string' || saved.businessName.trim().length === 0) {
      toast.error('Nom du commerce obligatoire');
      return;
    }
    generatorHook.exitCustomizer();
    if (POS_BUILDER_V1) {
      generatorHook.goToStep(4);
      return;
    }
    if (generatorHook.step <= 2) {
      generatorHook.goToStep(3);
    } else {
      generatorHook.goToStep(4);
    }
  };

  const publishFromBuilder = (payload: Record<string, unknown>) => {
    configHook.setConfiguration(payload as Parameters<typeof configHook.setConfiguration>[0]);
    finishBuilderSave(payload);
  };

  const builderProjectKey = licenseIdParam ?? (formData.clientId || 'unsaved');
  // The personalization phase's available widgets/pages are scoped to whatever
  // modules were picked in step 2 — resolved to stable slugs ('inventory',
  // 'kitchen', ...) since `selectedModules` holds DB ids, not those slugs.
  const builderEnabledModules = modulesHook.getSelectedModuleSlugs();
  // The editor opens the sector's own template (bakery -> grocery, beauty -> services):
  // the configuration it reads carries that template id as `sector`.
  const builderTemplate = editorTemplateFor(formData.sector, sectorsHook.sectors);
  // A new design starts with the shop's own name, not the template's "POS System".
  const shopName = isUserMode
    ? currentUserProfile?.name
    : clientsHook.clients.find((client) => client.id === formData.clientId)?.name;
  const builderConfiguration = useMemo(() => {
    const configuration: Record<string, unknown> = { ...configHook.configuration, sector: builderTemplate };
    const named = typeof configuration.businessName === 'string' && configuration.businessName.trim().length > 0;
    return named || !shopName ? configuration : { ...configuration, businessName: shopName, appTitle: shopName };
  }, [configHook.configuration, builderTemplate, shopName]);

  /** The design step: the editor, or without it the page that offers the ready-made models. */
  const openDesign = () => {
    if (POS_BUILDER_V1) {
      // Leaving the editor returns to the modules.
      generatorHook.goToStep(2);
      generatorHook.startCustomization();
    } else {
      generatorHook.goToStep(generatorHook.step === 4 ? 3 : 2.5);
    }
  };

  if (generatorHook.showCustomizer) {
    return (
      <div className={cn(THEME_CLASS, POS_BUILDER_V1 ? 'h-full overflow-hidden' : 'pb-24')}>
        <PosBuilderEntry
          onSave={() => finishBuilderSave()}
          onPublish={publishFromBuilder}
          // The back arrow returns to the previous wizard step, not to the portal dashboard.
          onExit={() => generatorHook.exitCustomizer()}
          configuration={builderConfiguration}
          projectKey={builderProjectKey}
          enabledModules={builderEnabledModules}
          legacy={
            <POSCustomizer
              formData={{ configuration: configHook.configuration, selectedModules: modulesHook.selectedModules }}
              setFormData={(data) => {
                configHook.setConfiguration(data.configuration);
                modulesHook.setSelectedModules(data.selectedModules);
              }}
              modulesByCategory={modulesHook.modulesByCategory}
              onSave={finishBuilderSave}
              onCancel={() => generatorHook.exitCustomizer()}
              onBack={() => generatorHook.exitCustomizer()}
              mode="full"
            />
          }
        />
      </div>
    );
  }

  if (generatorHook.step === 2.5) {
    return (
      <div className={cn(THEME_CLASS, 'mx-auto max-w-6xl p-6 pb-24')}>
        <div>
          <div className="text-center mb-8">
            <Button variant="outline" onClick={() => generatorHook.goToStep(2)} className="mb-4">
              ← Retour aux modules
            </Button>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground mb-2">
              Créez votre POS personnalisé
            </h1>
            <p className="text-muted-foreground mb-8">
              Partez d'un modèle prêt à l'emploi, ou personnalisez tout vous-même
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6 max-w-4xl mx-auto">
            <Card className="cursor-pointer transition-colors hover:border-foreground/30">
              <CardHeader className="text-center">
                <div className="w-14 h-14 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
                  <Zap className="w-7 h-7 text-muted-foreground" />
                </div>
                <CardTitle className="text-xl">Modèles prêts</CardTitle>
                <CardDescription className="text-base">
                  Démarrez rapidement avec des designs professionnels pré-configurés
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button onClick={() => generatorHook.startWithTemplate()} className="w-full" size="lg">
                  Choisir un modèle
                </Button>
              </CardContent>
            </Card>

            <Card className="cursor-pointer transition-colors hover:border-foreground/30">
              <CardHeader className="text-center">
                <div className="w-14 h-14 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
                  <Palette className="w-7 h-7 text-muted-foreground" />
                </div>
                <CardTitle className="text-2xl">Personnalisation complète</CardTitle>
                <CardDescription className="text-base">
                  Créez un POS unique avec un contrôle total sur le design
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button onClick={() => generatorHook.startCustomization()} className="w-full" variant="outline" size="lg">
                  Personnaliser entièrement
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  if (generatorHook.step === 2.7) {
    const templates = [
      {
        id: 'cafe',
        name: 'Café Central',
        sector: 'Café',
        description: 'Template optimisé pour cafés et coffee shops',
        color: '#8B4513',
        features: ['Caisse rapide', 'Rapports'],
        preview: '☕',
      },
      {
        id: 'restaurant',
        name: 'Restaurant Le Gourmet',
        sector: 'Restaurant',
        description: 'Template complet pour restaurants',
        color: '#DC2626',
        features: ['Tables', 'Cuisine', 'Réservations', 'Rapports avancés'],
        preview: '🍽️',
      },
      {
        id: 'retail',
        name: 'Boutique Moderne',
        sector: 'Commerce',
        description: 'Template pour boutiques et magasins',
        color: '#3B82F6',
        features: ['Ventes rapides', 'Fidélité', 'Promotions'],
        preview: '🛍️',
      },
      {
        id: 'pharmacy',
        name: 'Pharmacie',
        sector: 'Santé',
        description: 'Template spécialisé pour pharmacies',
        color: '#059669',
        features: ['Ordonnances', 'Contrôle qualité'],
        preview: '💊',
      },
    ];

    return (
      <div className={cn(THEME_CLASS, 'mx-auto max-w-6xl space-y-6 p-6 pb-24')}>
        <div>
          <Button variant="outline" onClick={() => generatorHook.goToStep(2.5)} className="mb-4">
            ← Retour au choix
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">Choisissez un modèle</h1>
          <p className="text-muted-foreground">
            Sélectionnez un modèle prêt à l'emploi adapté à votre secteur
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {templates.map((template) => (
            <Card
              key={template.id}
              className="transition-colors hover:border-foreground/30"
            >
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-16 h-16 rounded-xl flex items-center justify-center text-3xl"
                      style={{ backgroundColor: template.color + '20' }}
                    >
                      {template.preview}
                    </div>
                    <div>
                      <CardTitle className="text-xl">{template.name}</CardTitle>
                      <Badge variant="secondary" className="mt-1">{template.sector}</Badge>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div
                      className="w-10 h-10 rounded-lg border border-border shadow-sm"
                      style={{ backgroundColor: template.color }}
                      title={`Couleur: ${template.color}`}
                    />
                  </div>
                </div>
                <CardDescription className="mt-3 text-base">
                  {template.description}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div>
                    <p className="text-sm font-medium text-foreground">Fonctionnalités incluses:</p>
                    <div className="flex flex-wrap gap-2 mt-2">
                      {template.features.map((feature, idx) => (
                        <Badge key={idx} variant="outline" className="text-xs">
                          ✓ {feature}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <Button
                      onClick={() => {
                        configHook.updateConfig('businessName', template.name);
                        configHook.updateConfig('primaryColor', template.color);
                        configHook.updateConfig('sector', template.sector);
                        generatorHook.goToStep(4);
                      }}
                      className="flex-1"
                    >
                      Utiliser ce template
                    </Button>
                    <Button
                      onClick={() => {
                        configHook.updateConfig('businessName', template.name);
                        configHook.updateConfig('primaryColor', template.color);
                        configHook.updateConfig('sector', template.sector);
                        generatorHook.enterCustomizer();
                      }}
                      variant="outline"
                      className="flex-1"
                    >
                      Personnaliser
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (generatorHook.step === 3) {
    return (
      <div className={cn(THEME_CLASS, 'mx-auto max-w-6xl space-y-6 p-6 pb-24')}>
        <PageHeader
          title="Personnalisation Avancée"
          description="Personnalisez entièrement l'apparence et le comportement de votre POS"
        />

        <div className="flex h-[calc(100vh-16rem)] gap-4 border rounded-lg bg-background">
          {generatorHook.isFormVisible && (
            <div className="w-[28%] border-r border-border flex flex-col overflow-hidden">
              <div className="border-b border-border p-2.5 bg-muted text-foreground">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Design Studio</h3>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => generatorHook.setIsFormVisible(false)}
                    className="bg-white/20 hover:bg-white/30 text-white border-white/20 h-7 w-7 p-0"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
              <div className="flex-1 overflow-hidden">
                <PosBuilderEntry
                  onSave={() => toast.success('Personnalisation sauvegardée')}
                  onPublish={(payload) => {
                    configHook.setConfiguration(payload);
                    toast.success('Personnalisation sauvegardée');
                  }}
                  configuration={configHook.configuration}
                  projectKey={builderProjectKey}
                  enabledModules={builderEnabledModules}
                  legacy={
                    <POSCustomizer
                      formData={{ configuration: configHook.configuration, selectedModules: modulesHook.selectedModules }}
                      setFormData={(data) => {
                        configHook.setConfiguration(data.configuration);
                        modulesHook.setSelectedModules(data.selectedModules);
                      }}
                      modulesByCategory={modulesHook.modulesByCategory}
                      onSave={() => toast.success('Personnalisation sauvegardée')}
                      onCancel={() => toast('Personnalisation annulée')}
                      onBack={() => {}}
                      isVisible={true}
                      mode="inline"
                    />
                  }
                />
              </div>
            </div>
          )}

          {!generatorHook.isFormVisible && (
            <div className="absolute left-4 top-4 z-10">
              <Button onClick={() => generatorHook.setIsFormVisible(true)}>
                <Plus className="w-4 h-4 mr-2" />
                Ouvrir le Design Studio
              </Button>
            </div>
          )}

          <div className={`${generatorHook.isFormVisible ? 'flex-1' : 'w-full'} bg-muted/20 flex flex-col overflow-hidden relative`}>
            <div className="border-b border-border p-4 bg-background/95 backdrop-blur-sm flex-shrink-0">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-lg font-semibold flex items-center">
                  <Monitor className="w-5 h-5 mr-2" />
                  Aperçu en temps réel de votre POS
                </h3>
                <div className="flex items-center bg-muted rounded-lg p-1">
                  <Button
                    variant={configHook.configuration.previewDevice === 'mobile' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => configHook.updateConfig('previewDevice', 'mobile')}
                    className="px-2"
                  >
                    <Smartphone className="w-4 h-4" />
                  </Button>
                  <Button
                    variant={configHook.configuration.previewDevice === 'tablet' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => configHook.updateConfig('previewDevice', 'tablet')}
                    className="px-2"
                  >
                    <Tablet className="w-4 h-4" />
                  </Button>
                  <Button
                    variant={configHook.configuration.previewDevice === 'desktop' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => configHook.updateConfig('previewDevice', 'desktop')}
                    className="px-2"
                  >
                    <Monitor className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </div>
            <div className="flex-1 relative overflow-hidden">
              <div className="absolute inset-0 p-6">
                <div className="w-full h-full bg-background rounded-xl border shadow-xl overflow-hidden">
                  <POSRealtimePreview
                    config={configHook.configuration}
                    modules={modulesHook.getSelectedModuleNames()}
                    navbarPosition={configHook.configuration.navbarPosition || 'left'}
                    previewDevice={configHook.configuration.previewDevice || 'desktop'}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="fixed bottom-0 left-0 right-0 bg-card border-t border-border shadow-lg z-50">
          <div className="max-w-7xl mx-auto px-6 py-4 flex justify-between">
            <Button variant="outline" onClick={() => generatorHook.previousStep()}>
              Précédent
            </Button>
            <Button onClick={() => generatorHook.nextStep()} disabled={!canProceed()}>
              Suivant
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={cn(THEME_CLASS, 'flex h-full flex-col bg-background text-foreground')}>
      <WizardHeader step={generatorHook.step} onStep={(step) => (step === 3 ? openDesign() : generatorHook.goToStep(step))} />

      {/* The only part that scrolls; each step starts at its top. */}
      <main key={generatorHook.step} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-6 py-8">
        <SectorChangeDialog
          sectorName={pendingSectorId ? (sectorsHook.getSectorById(pendingSectorId)?.name ?? pendingSectorId) : null}
          onConfirm={confirmSectorChange}
          onCancel={() => setPendingSectorId(null)}
        />

        {generatorHook.step === 1 && (
          <Step1BasicConfig
            clients={clientsHook.clients}
            sectors={sectorsHook.sectors}
            clientId={formData.clientId}
            sectorId={formData.sector}
            onClientChange={handleClientChange}
            onSectorChange={handleSectorChange}
            loading={clientsHook.loading || sectorsHook.loading}
            isUserMode={isUserMode}
            currentUser={currentUserProfile}
          />
        )}

        {generatorHook.step === 2 && (
          <Step2ModuleSelection
            modulesByCategory={modulesHook.modulesByCategory}
            selectedModules={modulesHook.selectedModules}
            onModuleToggle={modulesHook.toggleModule}
            isModuleRequired={modulesHook.isModuleRequired}
            onSelectMany={modulesHook.selectModules}
            onDeselectMany={modulesHook.deselectModules}
          />
        )}

        {generatorHook.step === 4 && (
          <Step4License
            isUserMode={isUserMode}
            summary={{
              name: String(configHook.configuration.businessName ?? ''),
              sector: sectorsHook.getSectorById(formData.sector)?.name ?? '',
              modules: modulesHook.selectedModules.length,
            }}
            licenseType={formData.licenseType}
            expirationDate={formData.expirationDate}
            onLicenseTypeChange={(value) => setFormData(prev => ({ ...prev, licenseType: value }))}
            onExpirationDateChange={(value) => setFormData(prev => ({ ...prev, expirationDate: value }))}
            bindingType={formData.bindingType}
            onBindingTypeChange={(value) => setFormData(prev => ({ ...prev, bindingType: value }))}
            usbDrives={usbHook.usbDrives}
            selectedUSB={formData.selectedUSB}
            onUSBChange={(value) => setFormData(prev => ({ ...prev, selectedUSB: value }))}
            onDetectUSB={usbHook.loadUSBDrives}
            forcePortableMode={formData.forcePortableMode}
            onForcePortableModeChange={(checked) => setFormData(prev => ({ ...prev, forcePortableMode: checked }))}
            loading={usbHook.loading}
          />
        )}

        {generatorHook.step === 5 && (
          <Step5Results
            generationResult={generatorHook.generationResult}
            selectedUSB={formData.selectedUSB}
            bindingType={formData.bindingType}
            onNewPOS={generatorHook.resetGenerator}
          />
        )}
      </div>

      </main>

      {generatorHook.step < 5 && (
        <footer className="shrink-0 border-t border-border bg-card">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
            {generatorHook.step > 1 ? (
              <Button variant="outline" onClick={() => (generatorHook.step === 4 ? openDesign() : generatorHook.previousStep())}>
                Précédent
              </Button>
            ) : <span />}

            {generatorHook.step < 4 ? (
              <Button
                size="lg"
                onClick={() => (generatorHook.step === 2 ? openDesign() : generatorHook.nextStep())}
                disabled={!canProceed()}
              >
                Suivant
              </Button>
            ) : (
              <Button size="lg" onClick={handleGenerate} disabled={!canProceed() || generatorHook.loading}>
                {generatorHook.loading ? 'Création en cours…' : 'Créer ma caisse'}
              </Button>
            )}
          </div>
        </footer>
      )}

      <POSGenerationProgress
        isVisible={generatorHook.showProgress}
        steps={generatorHook.progressSteps}
        activeStepId={generatorHook.progressStepId}
        progress={generatorHook.progressPercentage}
        currentAction={generatorHook.currentAction}
        error={generatorHook.progressError}
        onComplete={() => {}}
      />
    </div>
  );
}
