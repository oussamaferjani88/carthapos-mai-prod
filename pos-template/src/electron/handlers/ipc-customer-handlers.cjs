/**
 * Customer IPC Handlers — Complete rewrite
 * Handles customer management, statistics, loyalty, and activity
 */

const { tr } = require('../i18n/index.cjs');
const { ipcMain } = require('electron');
const { sessionAuthor } = require('../security/session.cjs');
const { POINTS_USED_SQL, movePoints } = require('../sales/loyalty.cjs');
const { averageSaleSql, saleCountSql } = require('../sales/refundSale.cjs');

const VALID_STATUSES = ['active', 'inactive', 'vip'];

// Fail-open only when no permission flags are passed (legacy callers such as
// loyalty-point redemptions); when flags are present they are enforced here so
// the backend can't be bypassed by calling the IPC channel directly.
function canWrite(perms, action) {
  if (perms && typeof perms === 'object' && ['canCreate', 'canUpdate', 'canDelete'].includes(action)) {
    return !!perms[action];
  }
  return true;
}

function validateEmail(email) {
  if (!email || !email.trim()) return null;
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email.trim()) ? email.trim() : null;
}

function validatePhone(phone) {
  if (!phone || !phone.trim()) return null;
  const cleaned = phone.trim().replace(/[\s\-.()]/g, '');
  if (!/^\+?\d{7,15}$/.test(cleaned)) return null;
  return phone.trim();
}

function recalculateStats(db, customerId) {
  return new Promise((resolve, reject) => {
    db.get(
      `SELECT ${saleCountSql()} as visit_count,
              COALESCE(SUM(total), 0) as total_spent,
              ${averageSaleSql()} as average_ticket,
              MAX(created_at) as last_visit_date
       FROM sales WHERE customer_id = ?`,
      [customerId],
      (err, row) => {
        if (err) { reject(err); return; }
        resolve(row || { visit_count: 0, total_spent: 0, average_ticket: 0, last_visit_date: null });
      }
    );
  });
}

function registerCustomerHandlers(ipcMainInstance, databaseManager) {
  const db = databaseManager.getDatabase();
  if (!db) { console.warn('⚠️ Database not available for customer handlers'); return; }

  // The audit entry names the session user, not who the screen says.
  function authorArgs(event, channel, sentId) {
    // (runs in a sqlite callback after the guard checked the session: never throw here)
    try {
      const author = sessionAuthor(event, channel, sentId);
      return [author.id, author.name];
    } catch {
      return [0, 'System'];
    }
  }

  function logAudit(user_id, user_name, action_type, entity_id, new_value, notes) {
    try {
      db.run(
        `INSERT INTO audit_logs (timestamp, user_id, user_name, action_type, entity_type, entity_id, new_value, notes)
         VALUES (datetime('now'), ?, ?, ?, 'customer', ?, ?, ?)`,
        [user_id || 0, user_name || 'System', action_type, entity_id || null,
         new_value ? JSON.stringify(new_value) : null, notes || null]
      );
    } catch (e) { /* non-critical */ }
  }

  // ── Get all customers ──────────────────────────────────────────
  ipcMainInstance.handle('get-customers', () => {
    return new Promise((resolve, reject) => {
      db.all(
        `SELECT id, name, email, phone, address, loyalty_points, ${POINTS_USED_SQL} AS loyalty_used,
                total_spent, visit_count, last_visit_date,
                notes, tags, is_active, created_at, updated_at
         FROM customers ORDER BY name ASC`,
        [],
        (err, rows) => {
          if (err) { console.error('Error getting customers:', err); reject(err); }
          else { resolve(rows || []); }
        }
      );
    });
  });

  // ── Get single customer ────────────────────────────────────────
  ipcMainInstance.handle('get-customer', async (event, id) => {
    try {
      const row = await new Promise((resolve, reject) => {
        db.get(
          `SELECT id, name, email, phone, address, loyalty_points,
                  total_spent, visit_count, last_visit_date,
                  notes, tags, is_active, created_at, updated_at
           FROM customers WHERE id = ?`,
          [id],
          (err, r) => err ? reject(err) : resolve(r)
        );
      });
      return row || null;
    } catch (error) {
      console.error('Error getting customer:', error);
      return null;
    }
  });

  // ── Add customer ───────────────────────────────────────────────
  ipcMainInstance.handle('add-customer', async (event, customer, perms) => {
    if (!canWrite(perms, 'canCreate')) {
      throw new Error(tr('Accès refusé : création de clients non autorisée'));
    }
    const { name, email, phone, address, loyalty_points, notes, tags } = customer;

    if (!name || !name.trim()) {
      throw new Error(tr('Le nom est obligatoire'));
    }

    const cleanEmail = validateEmail(email);
    if (email && !cleanEmail) {
      throw new Error(tr('Format d\'email invalide'));
    }

    const cleanPhone = validatePhone(phone);
    if (phone && !cleanPhone) {
      throw new Error(tr('Format de téléphone invalide'));
    }

    // Check duplicate email
    if (cleanEmail) {
      const existing = await new Promise((resolve) => {
        db.get('SELECT id FROM customers WHERE email = ?', [cleanEmail], (err, row) => {
          resolve(err ? null : row);
        });
      });
      if (existing) {
        throw new Error(tr('Un client avec cet email existe déjà'));
      }
    }

    return new Promise((resolve, reject) => {
      db.run(
        `INSERT INTO customers (name, email, phone, address, loyalty_points, notes, tags, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          name.trim(),
          cleanEmail,
          cleanPhone || null,
          address || null,
          loyalty_points || 0,
          notes || '',
          tags || ''
        ],
        function(err) {
          if (err) {
            console.error('Error adding customer:', err);
            reject(err);
          } else {
            logAudit(...authorArgs(event, 'add-customer', customer.created_by), 'CUSTOMER_CREATE', this.lastID, { name: name.trim(), email: cleanEmail, phone: cleanPhone }, `Client "${name.trim()}" créé`);
            if (loyalty_points > 0) db.run("INSERT INTO loyalty_movements (customer_id, kind, points, label) VALUES (?, 'adjust', ?, 'Points de départ')", [this.lastID, loyalty_points]);
            console.log('✅ Customer added:', this.lastID, name.trim());
            resolve({ id: this.lastID, success: true });
          }
        }
      );
    });
  });

  // ── Update customer ────────────────────────────────────────────
  ipcMainInstance.handle('update-customer', async (event, id, customer, perms) => {
    if (!canWrite(perms, 'canUpdate')) {
      throw new Error(tr('Accès refusé : modification de clients non autorisée'));
    }
    const { name, email, phone, address, loyalty_points, notes, tags, is_active } = customer;

    if (!name || !name.trim()) {
      throw new Error(tr('Le nom est obligatoire'));
    }

    const cleanEmail = validateEmail(email);
    if (email && !cleanEmail) {
      throw new Error(tr('Format d\'email invalide'));
    }

    const cleanPhone = validatePhone(phone);
    if (phone && !cleanPhone) {
      throw new Error(tr('Format de téléphone invalide'));
    }

    // Check duplicate email (excluding self)
    if (cleanEmail) {
      const existing = await new Promise((resolve) => {
        db.get('SELECT id FROM customers WHERE email = ? AND id != ?', [cleanEmail, id], (err, row) => {
          resolve(err ? null : row);
        });
      });
      if (existing) {
        throw new Error(tr('Un autre client utilise déjà cet email'));
      }
    }

    // Points typed on the form go through the journal, like every other point.
    const typed = Number(loyalty_points);
    if (loyalty_points !== undefined && loyalty_points !== null && Number.isInteger(typed) && typed >= 0) {
      const author = sessionAuthor(event, 'update-customer', customer.updated_by);
      await databaseManager.runTransaction(async (tx) => {
        const row = await tx.get('SELECT loyalty_points FROM customers WHERE id = ?', [id]);
        if (row) await movePoints(tx, { customerId: id, kind: 'adjust', points: typed - (Number(row.loyalty_points) || 0), label: 'Fiche du client', userName: author.name });
      });
    }

    return new Promise((resolve, reject) => {
      db.run(
        `UPDATE customers SET
          name = ?, email = ?, phone = ?, address = ?,
          notes = ?, tags = ?,
          is_active = ?, updated_at = datetime('now')
         WHERE id = ?`,
        [
          name.trim(),
          cleanEmail,
          cleanPhone || null,
          address || null,
          notes || '',
          tags || '',
          is_active !== undefined ? (is_active ? 1 : 0) : 1,
          id
        ],
        function(err) {
          if (err) {
            console.error('Error updating customer:', err);
            reject(err);
          } else {
            logAudit(...authorArgs(event, 'update-customer', customer.updated_by), 'CUSTOMER_UPDATE', id, { name: name.trim(), email: cleanEmail, phone: cleanPhone, is_active }, `Client "${name.trim()}" modifié`);
            resolve({ success: true });
          }
        }
      );
    });
  });

  // ── Delete customer (cascade-safe) ─────────────────────────────
  ipcMainInstance.handle('delete-customer', async (event, id, perms) => {
    if (!canWrite(perms, 'canDelete')) {
      throw new Error(tr('Accès refusé : suppression de clients non autorisée'));
    }
    // Check dependencies
    const salesCount = await new Promise((resolve) => {
      db.get('SELECT COUNT(*) as cnt FROM sales WHERE customer_id = ?', [id], (err, r) => {
        resolve(err ? 0 : (r?.cnt || 0));
      });
    });

    if (salesCount > 0) {
      throw new Error(
        tr('Impossible de supprimer ce client : {salesCount} vente(s) associée(s). ', { salesCount }) +
        tr('Désactivez-le plutôt que de le supprimer.')
      );
    }

    // Check appointments
    const apptCount = await new Promise((resolve) => {
      db.get('SELECT COUNT(*) as cnt FROM appointments WHERE customer_id = ?', [id], (err, r) => {
        resolve(err ? 0 : (r?.cnt || 0));
      });
    });

    if (apptCount > 0) {
      throw new Error(
        tr('Impossible de supprimer ce client : {apptCount} rendez-vous associé(s).', { apptCount })
      );
    }

    return new Promise((resolve, reject) => {
      db.run('DELETE FROM customers WHERE id = ?', [id], function(err) {
        if (err) {
          console.error('Error deleting customer:', err);
          reject(err);
        } else {
          db.run('DELETE FROM loyalty_movements WHERE customer_id = ?', [id]);
          // Their reservations keep the name and the phone.
          db.run('UPDATE table_reservations SET customer_id = NULL WHERE customer_id = ?', [id]);
          logAudit(0, 'System', 'CUSTOMER_DELETE', id, null, `Client #${id} supprimé`);
          console.log('✅ Customer deleted:', id);
          resolve({ success: true });
        }
      });
    });
  });

  // ── Get customer purchases ─────────────────────────────────────
  ipcMainInstance.handle('get-customer-purchases', async (event, customerId) => {
    try {
      return await new Promise((resolve, reject) => {
        db.all(
          `SELECT s.id, s.subtotal, s.total, s.tax, s.discount, s.payment_method,
                  s.created_at, s.user_id, s.notes,
                  u.full_name as cashier_name,
                  (SELECT COUNT(*) FROM sale_items si WHERE si.sale_id = s.id) as item_count,
                  (SELECT ROUND(SUM(si.quantity), 3) FROM sale_items si WHERE si.sale_id = s.id) as total_items
           FROM sales s
           LEFT JOIN users u ON u.id = s.user_id
           WHERE s.customer_id = ?
           ORDER BY s.created_at DESC LIMIT 100`,
          [customerId],
          (err, rows) => {
            if (err) { reject(err); }
            else { resolve(rows || []); }
          }
        );
      });
    } catch (error) {
      console.error('Error getting customer purchases:', error);
      return [];
    }
  });

  // ── Get customer stats (single source of truth: from sales) ───
  ipcMainInstance.handle('get-customer-stats', async (event, customerId) => {
    try {
      const stats = await recalculateStats(db, customerId);

      // Monthly spending (last 6 months)
      const monthlySpending = await new Promise((resolve, reject) => {
        db.all(
          `SELECT strftime('%Y-%m', created_at) as month, SUM(total) as total
           FROM sales WHERE customer_id = ? AND created_at >= datetime('now', '-6 months')
           GROUP BY month ORDER BY month ASC`,
          [customerId],
          (err, rows) => err ? reject(err) : resolve(rows || [])
        );
      });

      // Visit frequency
      const visitFrequency = await new Promise((resolve, reject) => {
        db.get(
          `SELECT
             ${saleCountSql()} as total_visits,
             MIN(created_at) as first_visit,
             MAX(created_at) as last_visit,
             CASE WHEN COUNT(*) > 1
               THEN ROUND(JULIANDAY('now') - JULIANDAY(MIN(created_at))) / COUNT(*)
               ELSE 0
             END as avg_days_between
           FROM sales WHERE customer_id = ? AND COALESCE(status, 'paid') != 'refund'`,
          [customerId],
          (err, row) => err ? reject(err) : resolve(row || { total_visits: 0, avg_days_between: 0 })
        );
      });

      return {
        visit_count: stats.visit_count,
        total_spent: stats.total_spent,
        average_ticket: stats.average_ticket,
        last_visit_date: stats.last_visit_date,
        monthly_spending: monthlySpending,
        visit_frequency: visitFrequency
      };
    } catch (error) {
      console.error('Error getting customer stats:', error);
      return { visit_count: 0, total_spent: 0, average_ticket: 0, last_visit_date: null, monthly_spending: [], visit_frequency: {} };
    }
  });

  // ── Get customer favorite products ─────────────────────────────
  ipcMainInstance.handle('get-customer-favorite-products', async (event, customerId) => {
    try {
      return await new Promise((resolve, reject) => {
        db.all(
          `SELECT p.id, p.name, p.price as current_price,
                  ROUND(SUM(si.quantity), 3) as total_qty,
                  COUNT(DISTINCT CASE WHEN si.quantity > 0 THEN si.sale_id END) as times_bought,
                  AVG(si.price) as avg_purchase_price,
                  MIN(si.price) as first_price,
                  MAX(s.created_at) as last_purchased_at
           FROM sale_items si
           JOIN products p ON p.id = si.product_id
           JOIN sales s ON s.id = si.sale_id
           WHERE s.customer_id = ?
           GROUP BY p.id, p.name, p.price
           ORDER BY total_qty DESC LIMIT 10`,
          [customerId],
          (err, rows) => {
            if (err) { reject(err); }
            else { resolve(rows || []); }
          }
        );
      });
    } catch (error) {
      console.error('Error getting favorite products:', error);
      return [];
    }
  });

  // ── Get customer activity timeline ─────────────────────────────
  ipcMainInstance.handle('get-customer-activity', async (event, customerId) => {
    try {
      const activities = await new Promise((resolve, reject) => {
        db.all(
          `SELECT CASE WHEN s.status = 'refund' THEN 'refund' ELSE 'purchase' END as type, s.id as ref_id, s.total as amount, s.payment_method,
                  NULL as service_name, s.created_at, s.notes
           FROM sales s WHERE s.customer_id = ?
           UNION ALL
           SELECT 'appointment' as type, a.id as ref_id, a.price as amount, NULL,
                  a.service_name, a.created_at, a.notes
           FROM appointments a WHERE a.customer_id = ?
           UNION ALL
           SELECT 'reservation', r.id, NULL, NULL,
                  'Le ' || strftime('%d/%m/%Y', r.reservation_date) || ' à ' || substr(r.reservation_time, 1, 5) || ', ' || r.guests || ' pers.'
                    || COALESCE(', table ' || t.table_number, '')
                    || CASE r.status WHEN 'cancelled' THEN ' (annulée)' WHEN 'no_show' THEN ' (client absent)' ELSE '' END,
                  r.created_at, r.notes
           FROM table_reservations r LEFT JOIN restaurant_tables t ON t.id = r.table_id WHERE r.customer_id = ?
           ORDER BY created_at DESC LIMIT 50`,
          [customerId, customerId, customerId],
          (err, rows) => err ? reject(err) : resolve(rows || [])
        );
      });
      return activities;
    } catch (error) {
      console.error('Error getting customer activity:', error);
      return [];
    }
  });

  // ── Detect duplicates ──────────────────────────────────────────
  ipcMainInstance.handle('find-customer-duplicates', async () => {
    try {
      const emailDupes = await new Promise((resolve) => {
        db.all(
          `SELECT email, GROUP_CONCAT(id) as ids, COUNT(*) as cnt
           FROM customers WHERE email IS NOT NULL AND email != ''
           GROUP BY email HAVING cnt > 1`,
          [],
          (err, rows) => err ? resolve([]) : resolve(rows || [])
        );
      });

      const phoneDupes = await new Promise((resolve) => {
        db.all(
          `SELECT phone, GROUP_CONCAT(id) as ids, COUNT(*) as cnt
           FROM customers WHERE phone IS NOT NULL AND phone != ''
           GROUP BY phone HAVING cnt > 1`,
          [],
          (err, rows) => err ? resolve([]) : resolve(rows || [])
        );
      });

      return { email_duplicates: emailDupes, phone_duplicates: phoneDupes };
    } catch (error) {
      console.error('Error finding duplicates:', error);
      return { email_duplicates: [], phone_duplicates: [] };
    }
  });

  // ── Toggle customer active status ──────────────────────────────
  ipcMainInstance.handle('toggle-customer-active', async (event, id, perms) => {
    if (!canWrite(perms, 'canUpdate')) {
      throw new Error(tr('Accès refusé : modification de clients non autorisée'));
    }
    try {
      const result = await new Promise((resolve, reject) => {
        db.run(
          `UPDATE customers SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END,
                  updated_at = datetime('now')
           WHERE id = ?`,
          [id],
          function(err) {
            if (err) reject(err);
            else resolve({ success: true, changes: this.changes });
          }
        );
      });
      if (result.changes > 0) {
        db.get('SELECT name, is_active FROM customers WHERE id = ?', [id], (sErr, row) => {
          if (!sErr && row) {
            logAudit(0, 'System', row.is_active ? 'CUSTOMER_ACTIVATE' : 'CUSTOMER_DEACTIVATE', id, null, `Client "${row.name}" ${row.is_active ? 'activé' : 'désactivé'}`);
          }
        });
      }
      return result;
    } catch (error) {
      console.error('Error toggling customer active:', error);
      throw error;
    }
  });

  console.log('✅ Customer IPC handlers registered');
}

module.exports = { registerCustomerHandlers };
