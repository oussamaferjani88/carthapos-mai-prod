/**
 * Module Service
 * Handles all module-related API calls
 */

import { modulesApi } from '../lib/api';
import { FALLBACK_MANDATORY, flattenModules, requiredIds, sectorPresetIds } from './moduleSelection';

class ModuleService {
  /**
   * Get all modules
   * @returns {Promise<Array>} List of modules
   */
  async getAllModules() {
    try {
      const response = await modulesApi.getAll();
      return response.data;
    } catch (error) {
      console.error('Error fetching modules:', error);
      throw new Error(error.response?.data?.error || 'Failed to fetch modules');
    }
  }

  /**
   * Modules by category, in the catalogue's order (backend/config/moduleCatalog.json).
   * @returns {Promise<Object>} Modules grouped by category
   */
  async getModulesByCategory() {
    try {
      const response = await modulesApi.getByCategory();
      return response.data;
    } catch (error) {
      console.error('Error fetching modules by category:', error);
      throw new Error(error.response?.data?.error || 'Les modules ne se sont pas chargés');
    }
  }

  /**
   * Get module by ID
   * @param {string} moduleId - Module ID
   * @returns {Promise<Object>} Module data
   */
  async getModuleById(moduleId) {
    try {
      const response = await modulesApi.getById(moduleId);
      return response.data;
    } catch (error) {
      console.error('Error fetching module:', error);
      throw new Error(error.response?.data?.error || 'Failed to fetch module');
    }
  }

  /** Row ids of the modules every till includes. */
  getRequiredModuleIds(modulesByCategory) {
    return requiredIds(flattenModules(modulesByCategory));
  }

  /** Row ids of a sector's preset: the mandatory set, its modules and what they need. */
  getDefaultModulesForSector(sector, modulesByCategory) {
    return sectorPresetIds(sector, flattenModules(modulesByCategory));
  }

  isModuleRequired(moduleName) {
    return FALLBACK_MANDATORY.includes(moduleName);
  }

  /**
   * Get selected module display names
   * @param {Array<string>} selectedModuleIds - Array of selected module IDs
   * @param {Object} modulesByCategory - Modules grouped by category
   * @returns {Array<Object>} Array of module objects with display names
   */
  getSelectedModuleDisplayNames(selectedModuleIds, modulesByCategory) {
    const allModules = Object.values(modulesByCategory).flat();
    return selectedModuleIds
      .map(id => allModules.find(m => m.id === id))
      .filter(Boolean)
      .map(m => ({
        id: m.id,
        name: m.displayName || m.name,
        slug: m.name,
        category: m.category
      }));
  }
}

export default new ModuleService();
