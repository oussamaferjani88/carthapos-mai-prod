/**
 * Step 2: Module Selection
 * Display and manage module selection
 */

import ModuleGrid from '../forms/ModuleGrid';

export default function Step2ModuleSelection({
  modulesByCategory,
  selectedModules,
  onModuleToggle,
  isModuleRequired,
  onSelectMany,
  onDeselectMany,
}) {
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
