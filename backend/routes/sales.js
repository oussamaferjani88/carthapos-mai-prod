/**
 * Sales of CarthaPOS, commissions and rates (admin). Access: security/routeRules.js.
 * The rules are in services/affiliate.js; no money moves here.
 */
const express = require('express');
const affiliate = require('../services/affiliate');

const router = express.Router();

const handle = (work) => async (req, res) => {
  try {
    res.json(await work(req, res));
  } catch (error) {
    if (error instanceof affiliate.AffiliateError) return res.status(error.status).json({ error: error.message, code: error.code });
    console.error('[SALES] failed:', error);
    return res.status(500).json({ error: 'The request failed' });
  }
  return undefined;
};

router.get('/', handle(() => affiliate.overview()));

router.post('/', handle(async (req, res) => {
  const { clientId, amount, soldAt, note } = req.body || {};
  const sale = await affiliate.recordSale({ clientId, amount, soldAt, note, recordedById: req.user.id });
  res.locals.auditDetails = { clientId, amount, commission: sale.commission };
  res.status(201);
  return sale;
}));

router.post('/:id/cancel', handle(async (req) => {
  await affiliate.cancelSale(req.params.id);
  return { success: true };
}));

router.put('/commission-rate', handle(async (req, res) => {
  const rate = await affiliate.setGeneralRate(req.body && req.body.rate);
  res.locals.auditDetails = { rate };
  return { rate };
}));

router.put('/affiliates/:id/rate', handle(async (req, res) => {
  const body = req.body || {};
  const rate = await affiliate.setAffiliateRate(req.params.id, body.rate === undefined ? 'missing' : body.rate);
  res.locals.auditDetails = { rate };
  return { rate };
}));

router.post('/commissions/:id/paid', handle(async (req) => {
  await affiliate.setCommissionPaid(req.params.id, true);
  return { success: true };
}));

router.post('/commissions/:id/unpaid', handle(async (req) => {
  await affiliate.setCommissionPaid(req.params.id, false);
  return { success: true };
}));

module.exports = router;
