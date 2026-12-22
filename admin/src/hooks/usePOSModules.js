import { useState, useEffect, useMemo, useRef } from 'react';
import { moduleService } from '../services';
import toast from 'react-hot-toast';
import {
  deselectAllIn,
  flattenModules,
  isRequiredRow,
  normalizeSelection,
  requiredIds,
  sectorPresetIds,
  selectAllIn,
  selectionCount,
  selectionSlugs,
  toggleModule as toggleSelection,
} from '../services/moduleSelection';

/**
 * Step 2's module selection. The selection holds database row ids only
 * (services/moduleSelection.js); presets and restored projects are resolved to them, the
 * mandatory set is always in it, and dependencies are added or protected.
 */
export const usePOSModules = (initialModules = []) => {
  const [modulesByCategory, setModulesByCategory] = useState({});
  const [selectedModules, setSelectedModulesRaw] = useState(initialModules);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  /** The sector whose preset was applied last: re-choosing it keeps the selection. */
  const presetSectorRef = useRef(null);
  /** The preset applied last (row ids); null when the selection is not a preset (restored). */
  const presetIdsRef = useRef(null);

  const rows = useMemo(() => flattenModules(modulesByCategory), [modulesByCategory]);

  // Whatever arrives (ids, names, old names) is kept as clean row ids once rows exist.
  useEffect(() => {
    if (rows.length === 0) return;
    setSelectedModulesRaw((prev) => {
      const next = normalizeSelection(prev, rows);
      return next.length === prev.length && next.every((id, i) => id === prev[i]) ? prev : next;
    });
  }, [rows]);

  const setSelectedModules = (selection) => {
    setSelectedModulesRaw(rows.length ? normalizeSelection(selection, rows) : selection);
  };

  const loadModules = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await moduleService.getModulesByCategory();
      setModulesByCategory(data && typeof data === 'object' ? data : {});
    } catch (err) {
      setError(err.message);
      toast.error(err.message);
      setModulesByCategory({});
    } finally {
      setLoading(false);
    }
  };

  const toggleModule = (moduleId) => {
    const result = toggleSelection(selectedModules, moduleId, rows);
    if (result.refusal) {
      toast.error(result.refusal);
      return;
    }
    setSelectedModulesRaw(result.selection);
  };

  /**
   * Applies a sector's preset (mandatory set + the sector's modules + dependencies).
   * Re-choosing the sector already applied keeps the current selection.
   */
  const setModulesForSector = (sector) => {
    if (!sector || rows.length === 0) return;
    if (presetSectorRef.current === sector.id) return;
    presetSectorRef.current = sector.id;
    const preset = sectorPresetIds(sector, rows);
    presetIdsRef.current = preset;
    setSelectedModulesRaw(preset);
  };

  /** Marks a sector as applied without changing the selection (a restored project). */
  const markSectorApplied = (sectorId) => {
    presetSectorRef.current = sectorId;
    presetIdsRef.current = null;
  };

  /**
   * True when the selection is not the preset applied last (or, with none applied, not
   * just the mandatory set): a new sector's preset would replace the user's own choice.
   */
  const hasHandMadeSelection = () => {
    if (rows.length === 0) return false;
    const current = new Set(normalizeSelection(selectedModules, rows));
    const reference = new Set(presetIdsRef.current ?? requiredIds(rows));
    return current.size !== reference.size || [...current].some((id) => !reference.has(id));
  };

  const selectCategoryModules = (category) => {
    setSelectedModulesRaw((prev) => selectAllIn(prev, (modulesByCategory[category] || []), rows));
  };

  const deselectCategoryModules = (category) => {
    setSelectedModulesRaw((prev) => deselectAllIn(prev, (modulesByCategory[category] || []), rows));
  };

  const selectModules = (group) => setSelectedModulesRaw((prev) => selectAllIn(prev, group, rows));
  const deselectModules = (group) => setSelectedModulesRaw((prev) => deselectAllIn(prev, group, rows));

  const getSelectedModuleNames = () =>
    moduleService.getSelectedModuleDisplayNames(normalizeSelection(selectedModules, rows), modulesByCategory);

  const getSelectedModuleSlugs = () => selectionSlugs(selectedModules, rows);

  const isModuleSelected = (moduleId) => selectedModules.includes(moduleId);
  const isModuleRequired = (moduleName) => {
    const row = rows.find((r) => r.name === moduleName);
    return row ? isRequiredRow(row) : moduleService.isModuleRequired(moduleName);
  };

  const getModuleCountByCategory = (category) => {
    const categoryModules = modulesByCategory[category] || [];
    const selectedCount = categoryModules.filter((m) => selectedModules.includes(m.id)).length;
    return { selected: selectedCount, total: categoryModules.length };
  };

  const counts = selectionCount(selectedModules, rows);

  useEffect(() => {
    loadModules();
  }, []);

  return {
    modulesByCategory,
    selectedModules,
    loading,
    error,
    loadModules,
    toggleModule,
    setModulesForSector,
    markSectorApplied,
    hasHandMadeSelection,
    selectCategoryModules,
    deselectCategoryModules,
    selectModules,
    deselectModules,
    getSelectedModuleNames,
    getSelectedModuleSlugs,
    isModuleSelected,
    isModuleRequired,
    getModuleCountByCategory,
    counts,
    setSelectedModules,
  };
};
