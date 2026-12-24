const express = require('express');
const { PrismaClient } = require('@prisma/client');
// Access: security/routeRules.js. A CLIENT passes only the two GETs, scoped to its own row.
const router = express.Router();
const prisma = new PrismaClient();

// GET /api/clients - Récupérer tous les clients
// (admin sessions need `clients.view`; portal/POS requests pass through)
router.get('/', async (req, res) => {
  try {
    const clients = await prisma.client.findMany({
      // Deleted clients are hidden; staff may list them with ?deleted=1 (to restore one).
      where: req.accessScope === 'own'
        ? { id: req.user.clientId, deletedAt: null }
        : (req.query.deleted === '1' ? { deletedAt: { not: null } } : { deletedAt: null }),
      include: {
        // The list says how many licences a client has; GET /:id has their content.
        licenses: { select: { id: true, licenseKey: true, sector: true, status: true, isActive: true, createdAt: true } }
      },
      orderBy: {
        createdAt: 'desc'
      }
    });
    res.json(clients);
  } catch (error) {
    console.error('Error fetching clients:', error);
    res.status(500).json({ error: 'Failed to fetch clients' });
  }
});

// GET /api/clients/:id - Récupérer un client par ID
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const client = await prisma.client.findUnique({
      where: { id },
      include: {
        licenses: {
          include: {
            modules: {
              include: {
                module: true
              }
            },
            configuration: true
          }
        }
      }
    });

    // Another client's id answers exactly like an id that does not exist.
    if (!client || client.deletedAt || (req.accessScope === 'own' && client.id !== req.user.clientId)) {
      return res.status(404).json({ error: 'Client not found' });
    }

    res.json(client);
  } catch (error) {
    console.error('Error fetching client:', error);
    res.status(500).json({ error: 'Failed to fetch client' });
  }
});

// POST /api/clients - Créer un nouveau client
// (admin sessions need `clients.create`)
router.post('/', async (req, res) => {
  try {
    const { name, email, phone, address } = req.body;

    if (!name || !email) {
      return res.status(400).json({ error: 'Name and email are required' });
    }

    const existingClient = await prisma.client.findUnique({
      where: { email }
    });

    if (existingClient) {
      return res.status(409).json({ error: 'Client with this email already exists' });
    }

    const client = await prisma.client.create({
      data: {
        name,
        email,
        phone,
        address
      }
    });

    res.status(201).json(client);
  } catch (error) {
    console.error('Error creating client:', error);
    res.status(500).json({ error: 'Failed to create client' });
  }
});

// POST /api/clients/:id/invite - invitation link for a client created by an admin.
// The client's contact e-mail receives it (when a mail transport exists); the link is also
// returned so the admin can hand it over. Single use, 7 days. Accepting it creates the
// client's portal account (POST /api/auth/accept-invite). Never for a client that already
// has an account.
router.post('/:id/invite', async (req, res) => {
  try {
    const client = await prisma.client.findUnique({ where: { id: req.params.id }, select: { id: true, name: true, email: true, userId: true } });
    if (!client) return res.status(404).json({ error: 'Client not found' });
    if (client.userId) return res.status(409).json({ error: 'This client already has an account', code: 'CLIENT_HAS_ACCOUNT' });
    const authTokens = require('../services/authTokens');
    const { sendMail } = require('../services/mailer');
    const { token, expiresAt } = await authTokens.issue('INVITE', { email: client.email, clientId: client.id, createdById: req.user.id });
    const base = String(process.env.APP_PUBLIC_URL || 'http://localhost:5173').replace(/\/+$/, '');
    const inviteUrl = `${base}/register?invite=${token}`;
    const mail = await sendMail({
      to: client.email,
      subject: 'CarthaPOS — votre invitation',
      text: `Bonjour,

Créez votre accès au portail CarthaPOS pour ${client.name} :
${inviteUrl}

Ce lien expire dans 7 jours.`,
    });
    return res.status(201).json({ inviteUrl, expiresAt, emailed: mail.delivered });
  } catch (error) {
    console.error('Error creating invitation:', error);
    return res.status(500).json({ error: 'Failed to create invitation' });
  }
});

// PUT /api/clients/:id - Mettre à jour un client
// (admin sessions need `clients.update`)
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, phone, address } = req.body;

    const existingClient = await prisma.client.findUnique({
      where: { id }
    });

    if (!existingClient) {
      return res.status(404).json({ error: 'Client not found' });
    }

    // Vérifier si l'email est déjà utilisé par un autre client
    if (email && email !== existingClient.email) {
      const emailExists = await prisma.client.findUnique({
        where: { email }
      });

      if (emailExists) {
        return res.status(409).json({ error: 'Email already in use by another client' });
      }
    }

    const updatedClient = await prisma.client.update({
      where: { id },
      data: {
        name: name || existingClient.name,
        email: email || existingClient.email,
        phone,
        address
      }
    });

    res.json(updatedClient);
  } catch (error) {
    console.error('Error updating client:', error);
    res.status(500).json({ error: 'Failed to update client' });
  }
});

// DELETE /api/clients/:id - Supprimer un client
// (admin sessions need `clients.delete`)
router.delete('/:id', async (req, res) => {
  // Soft delete with the client's name typed as confirmation (services/clientDeletion.js):
  // licences revoked, account disabled and its sessions ended at once; everything purged
  // after CLIENT_RETENTION_DAYS. Works with BI requests present (no more 500).
  const { softDeleteClient, DeletionError } = require('../services/clientDeletion');
  try {
    const result = await softDeleteClient(req.params.id, { actor: req.user, confirmName: req.body && req.body.confirmName });
    return res.json({ message: 'Client deleted', ...result });
  } catch (error) {
    if (error instanceof DeletionError) return res.status(error.status).json({ error: error.message, code: error.code });
    console.error('Error deleting client:', error);
    return res.status(500).json({ error: 'Failed to delete client' });
  }
});

// POST /api/clients/:id/restore - undo a deletion before the purge
router.post('/:id/restore', async (req, res) => {
  const { restoreClient, DeletionError } = require('../services/clientDeletion');
  try {
    return res.json(await restoreClient(req.params.id));
  } catch (error) {
    if (error instanceof DeletionError) return res.status(error.status).json({ error: error.message, code: error.code });
    console.error('Error restoring client:', error);
    return res.status(500).json({ error: 'Failed to restore client' });
  }
});

module.exports = router;

