import ModuleGrid from '../forms/ModuleGrid';

interface Step2ModuleSelectionProps {
  modulesByCategory: Record<string, any[]>;
  selectedModules: string[];
  onModuleToggle: (moduleId: string) => void;
  isModuleRequired: (moduleName: string) => boolean;
  onSelectMany?: (modules: any[]) => void;
  onDeselectMany?: (modules: any[]) => void;
}

export default function Step2ModuleSelection({
  modulesByCategory, selectedModules, onModuleToggle, isModuleRequired, onSelectMany, onDeselectMany,
}: Step2ModuleSelectionProps) {
  return (
    <ModuleGrid
      modulesByCategory={modulesByCategory}
      selectedModules={selectedModules}
      onModuleToggle={onModuleToggle}
      isModuleRequired={isModuleRequired}
      onSelectMany={onSelectMany}
      onDeselectMany={onDeselectMany}
    />
  );
}
