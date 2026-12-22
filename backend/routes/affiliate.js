/** The signed-in client's own affiliate page (portal). Rules: services/affiliate.js. */
const express = require('express');
const affiliate = require('../services/affiliate');

const router = express.Router();

router.get('/me', async (req, res) => {
  try {
    res.json({ success: true, data: await affiliate.mine(req.user.id) });
  } catch (error) {
    console.error('[AFFILIATE] failed:', error);
    res.status(500).json({ error: 'The request failed' });
  }
});

module.exports = router;
