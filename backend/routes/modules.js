const express = require('express');
const { PrismaClient } = require('@prisma/client');
// Access: security/routeRules.js (the route guard runs before this router).
const catalog = require('../utils/moduleCatalog');
const router = express.Router();
const prisma = new PrismaClient();

const CATALOGUE_ONLY = 'Ce module est défini par le catalogue (backend/config/moduleCatalog.json) : modifiez le catalogue, pas la base.';

/**
 * A database row with the catalogue's data beside it (availability, mandatory flag,
 * dependencies, English name, order). A row the catalogue does not know is shown as
 * unavailable: it can never be sold.
 */
const withCatalogue = (row) => ({ ...row, ...catalog.describe(row.name) });

/** A row kept for old licences whose module is now part of another one: never offered again. */
const isMerged = (row) => !catalog.getModule(row.name) && Boolean(catalog.normalizeModuleId(row.name));

/** Rows in catalogue order: category order, then the module's order inside it. */
function inCatalogueOrder(rows) {
  const categoryOrder = new Map(catalog.CATEGORIES.map((c) => [c.id, c.order]));
  return rows.filter((row) => !isMerged(row)).map(withCatalogue).sort((a, b) =>
    (categoryOrder.get(a.category) ?? 99) - (categoryOrder.get(b.category) ?? 99) ||
    a.order - b.order ||
    a.displayName.localeCompare(b.displayName));
}

// GET /api/modules - Récupérer tous les modules
// (shared with portal; permission-enforced only for admin sessions)
router.get('/', async (req, res) => {
  try {
    const modules = await prisma.module.findMany();
    res.json(inCatalogueOrder(modules));
  } catch (error) {
    console.error('Error fetching modules:', error);
    res.status(500).json({ error: 'Failed to fetch modules' });
  }
});

// GET /api/modules/by-category - Récupérer les modules groupés par catégorie
router.get('/by-category', async (req, res) => {
  try {
    const modules = inCatalogueOrder(await prisma.module.findMany());

    // Keys in catalogue category order (object key order is insertion order).
    const modulesByCategory = modules.reduce((acc, module) => {
      if (!acc[module.category]) {
        acc[module.category] = [];
      }
      acc[module.category].push(module);
      return acc;
    }, {});

    res.json(modulesByCategory);
  } catch (error) {
    console.error('Error fetching modules by category:', error);
    res.status(500).json({ error: 'Failed to fetch modules by category' });
  }
});

// GET /api/modules/catalog - the catalogue itself: categories (fr/en), modules, sector
// presets (mandatory set + the sector's modules + their dependencies, as catalogue ids).
router.get('/catalog', (req, res) => {
  res.json({
    version: catalog.catalog.version,
    categories: catalog.CATEGORIES,
    modules: catalog.MODULES,
    mandatory: catalog.mandatoryIds(),
    sectors: catalog.SECTORS.map((sector) => ({ ...sector, preset: catalog.sectorPreset(sector.id) })),
  });
});

// GET /api/modules/:id - Récupérer un module par ID
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const module = await prisma.module.findUnique({
      where: { id }
    });

    if (!module) {
      return res.status(404).json({ error: 'Module not found' });
    }

    res.json(module);
  } catch (error) {
    console.error('Error fetching module:', error);
    res.status(500).json({ error: 'Failed to fetch module' });
  }
});

// POST /api/modules - Créer un nouveau module (admin only)
router.post('/', async (req, res) => {
  try {
    const { name, displayName, description, category, isCore } = req.body;

    if (!name || !displayName || !category) {
      return res.status(400).json({ error: 'Name, displayName, and category are required' });
    }

    const existingModule = await prisma.module.findUnique({
      where: { name }
    });

    if (existingModule) {
      return res.status(409).json({ error: 'Module with this name already exists' });
    }
    if (catalog.getModule(name)) {
      return res.status(409).json({ error: CATALOGUE_ONLY, moduleId: name });
    }

    const module = await prisma.module.create({
      data: {
        name,
        displayName,
        description,
        category,
        isCore: isCore || false
      }
    });

    res.status(201).json(module);
  } catch (error) {
    console.error('Error creating module:', error);
    res.status(500).json({ error: 'Failed to create module' });
  }
});

// PUT /api/modules/:id - Mettre à jour un module (admin only)
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, displayName, description, category, isCore } = req.body;

    const existingModule = await prisma.module.findUnique({
      where: { id }
    });

    if (!existingModule) {
      return res.status(404).json({ error: 'Module not found' });
    }
    if (catalog.getModule(existingModule.name) || (name && catalog.getModule(name))) {
      return res.status(409).json({ error: CATALOGUE_ONLY, moduleId: existingModule.name });
    }

    // Vérifier si le nom est déjà utilisé par un autre module
    if (name && name !== existingModule.name) {
      const nameExists = await prisma.module.findUnique({
        where: { name }
      });

      if (nameExists) {
        return res.status(409).json({ error: 'Name already in use by another module' });
      }
    }

    const updatedModule = await prisma.module.update({
      where: { id },
      data: {
        name: name || existingModule.name,
        displayName: displayName || existingModule.displayName,
        description,
        category: category || existingModule.category,
        isCore: isCore !== undefined ? isCore : existingModule.isCore
      }
    });

    res.json(updatedModule);
  } catch (error) {
    console.error('Error updating module:', error);
    res.status(500).json({ error: 'Failed to update module' });
  }
});

// DELETE /api/modules/:id - Supprimer un module (admin only)
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const existingModule = await prisma.module.findUnique({
      where: { id }
    });

    if (!existingModule) {
      return res.status(404).json({ error: 'Module not found' });
    }

    if (existingModule.isCore) {
      return res.status(400).json({ error: 'Cannot delete core modules' });
    }
    if (catalog.getModule(existingModule.name)) {
      return res.status(409).json({ error: CATALOGUE_ONLY, moduleId: existingModule.name });
    }

    await prisma.module.delete({
      where: { id }
    });

    res.json({ message: 'Module deleted successfully' });
  } catch (error) {
    console.error('Error deleting module:', error);
    res.status(500).json({ error: 'Failed to delete module' });
  }
});

module.exports = router;

