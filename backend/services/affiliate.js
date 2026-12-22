/**
 * Sales of CarthaPOS and the affiliate programme.
 *
 *  - A sale (client_purchases) is recorded by the admin when a client has paid; the money
 *    itself (from the client, and to the affiliate) changes hands outside the app.
 *  - Anyone with a sale that stands has bought: they get a code (users.affiliatecode) and earn.
 *  - Sign-up keeps the code used (users.referredby). The first sale of a referred client earns
 *    its affiliate one commission (referrals) at the rate of that day: the affiliate's own
 *    rate, else the general one. A later change of rate never touches it.
 *  - Commission status: APPROVED = owed, PAID, CANCELLED (the sale was cancelled).
 *    What is owed or paid in total is always summed from the rows, never stored.
 */
const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const RATE_KEY = 'affiliate.commissionRate';
const DEFAULT_RATE = 10; // percent, until the admin sets one
const MAX_AMOUNT = 1000000;
// No 0/O or 1/I/L: the code is also read aloud and typed.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

class AffiliateError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const round3 = (n) => Math.round((n + Number.EPSILON) * 1000) / 1000; // a dinar has 1000 millimes
const commissionOf = (amount, rate) => round3((amount * rate) / 100);
const cleanCode = (code) => String(code || '').trim().toUpperCase().slice(0, 20);
const newCode = () => Array.from({ length: 8 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

/** A percentage from 0 to 100, or an error. */
function readRate(value) {
  const rate = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new AffiliateError(400, 'BAD_RATE', 'The rate must be between 0 and 100');
  return Math.round(rate * 100) / 100;
}

async function generalRate(db = prisma) {
  const row = await db.appSetting.findUnique({ where: { key: RATE_KEY } });
  return row && typeof row.value === 'number' ? row.value : DEFAULT_RATE;
}

async function setGeneralRate(value) {
  const rate = readRate(value);
  await prisma.appSetting.upsert({ where: { key: RATE_KEY }, update: { value: rate }, create: { key: RATE_KEY, value: rate } });
  return rate;
}

/** The affiliate's own rate; null (or "") goes back to the general one. */
async function setAffiliateRate(userId, value) {
  const rate = value === null || value === '' ? null : readRate(value);
  const { count } = await prisma.user.updateMany({ where: { id: userId, role: 'CLIENT' }, data: { commissionRate: rate } });
  if (!count) throw new AffiliateError(404, 'NOT_FOUND', 'Affiliate not found');
  return rate;
}

const BOUGHT = { client: { is: { deletedAt: null, purchases: { some: { cancelledAt: null } } } } };

/** The account a code belongs to, if it may earn: active, and has bought. */
async function affiliateOf(code, db = prisma) {
  const clean = cleanCode(code);
  if (!clean) return null;
  return db.user.findFirst({ where: { affiliateCode: clean, isActive: true, ...BOUGHT }, select: { id: true, affiliateCode: true, commissionRate: true } });
}

/** The code typed at sign-up, checked: null when empty, an error when it is nobody's. */
async function signupCode(code) {
  if (!cleanCode(code)) return null;
  const affiliate = await affiliateOf(code);
  if (!affiliate) throw new AffiliateError(400, 'REFERRAL_UNKNOWN', 'This referral code does not exist');
  return affiliate.affiliateCode;
}

/** Gives the account its code once (the same one for ever). */
async function ensureCode(userId, db = prisma) {
  for (let i = 0; i < 5; i += 1) {
    const user = await db.user.findUnique({ where: { id: userId }, select: { affiliateCode: true } });
    if (!user) return null;
    if (user.affiliateCode) return user.affiliateCode;
    const code = newCode();
    if (!(await db.user.findUnique({ where: { affiliateCode: code }, select: { id: true } }))) {
      await db.user.updateMany({ where: { id: userId, affiliateCode: null }, data: { affiliateCode: code } });
    }
  }
  throw new Error('could not find a free affiliate code');
}

/** Records a sale and, for the first one of a referred client, the commission it earns. */
async function recordSale({ clientId, amount, soldAt, note, recordedById }) {
  const value = round3(Number(amount));
  if (!Number.isFinite(value) || value <= 0 || value > MAX_AMOUNT) throw new AffiliateError(400, 'BAD_AMOUNT', 'The amount must be above zero');
  const date = soldAt ? new Date(soldAt) : new Date();
  if (Number.isNaN(date.getTime()) || date.getTime() > Date.now() + 864e5) throw new AffiliateError(400, 'BAD_DATE', 'Invalid date');

  return prisma.$transaction(async (tx) => {
    // One sale at a time per client: a double click must not earn two commissions.
    await tx.$queryRaw`SELECT id FROM clients WHERE id = ${String(clientId || '')} FOR UPDATE`;
    const client = await tx.client.findUnique({ where: { id: String(clientId || '') }, include: { user: { select: { id: true, referredBy: true } } } });
    if (!client || client.deletedAt) throw new AffiliateError(404, 'NOT_FOUND', 'Client not found');
    const earlier = await tx.clientPurchase.count({ where: { clientId: client.id, cancelledAt: null } });
    const purchase = await tx.clientPurchase.create({
      data: { clientId: client.id, amount: value, soldAt: date, note: note ? String(note).trim().slice(0, 300) || null : null, recordedById: recordedById || null },
    });
    if (client.user) await ensureCode(client.user.id, tx);

    let commission = null;
    if (!earlier && client.user && client.user.referredBy) {
      const affiliate = await affiliateOf(client.user.referredBy, tx);
      if (affiliate && affiliate.id !== client.user.id) {
        const rate = affiliate.commissionRate ?? await generalRate(tx);
        commission = await tx.referral.create({
          data: {
            affiliateUserId: affiliate.id, referredUserId: client.user.id, purchaseId: purchase.id,
            purchaseAmount: value, commissionRate: rate, commissionAmount: commissionOf(value, rate), status: 'APPROVED',
          },
        });
      }
    }
    return { id: purchase.id, commission: commission ? commission.commissionAmount : null };
  });
}

/** A sale recorded by mistake, or refunded. Its commission goes too, unless already paid out. */
async function cancelSale(id) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM client_purchases WHERE id = ${String(id)} FOR UPDATE`;
    const sale = await tx.clientPurchase.findUnique({ where: { id: String(id) }, include: { commission: { select: { id: true } } } });
    if (!sale || sale.cancelledAt) throw new AffiliateError(404, 'NOT_FOUND', 'Sale not found');
    if (sale.commission) {
      const { count } = await tx.referral.updateMany({ where: { id: sale.commission.id, status: { not: 'PAID' } }, data: { status: 'CANCELLED' } });
      if (!count) throw new AffiliateError(409, 'COMMISSION_PAID', 'The commission of this sale is already paid');
    }
    await tx.clientPurchase.update({ where: { id: sale.id }, data: { cancelledAt: new Date() } });
  });
}

/** The admin handed the money over (or marked it by mistake). */
async function setCommissionPaid(id, paid) {
  const { count } = await prisma.referral.updateMany({
    where: { id: String(id), status: paid ? 'APPROVED' : 'PAID' },
    data: paid ? { status: 'PAID', paidAt: new Date() } : { status: 'APPROVED', paidAt: null },
  });
  if (!count) throw new AffiliateError(404, 'NOT_FOUND', 'Commission not found');
}

const sum = (rows, status) => round3(rows.filter((r) => r.status === status).reduce((t, r) => t + r.commissionAmount, 0));

/** Everything the admin page shows. */
async function overview() {
  const [rate, clients, sales, commissions, referred] = await Promise.all([
    generalRate(),
    prisma.client.findMany({
      where: { deletedAt: null }, orderBy: { name: 'asc' },
      select: { id: true, name: true, email: true, user: { select: { id: true, accountType: true, affiliateCode: true, commissionRate: true, referredBy: true, isActive: true } }, purchases: { where: { cancelledAt: null }, select: { id: true } } },
    }),
    prisma.clientPurchase.findMany({ orderBy: [{ soldAt: 'desc' }, { createdAt: 'desc' }], include: { client: { select: { name: true } }, commission: { select: { commissionAmount: true, status: true } } } }),
    prisma.referral.findMany({ orderBy: { createdAt: 'desc' }, include: { affiliateUser: { select: { username: true, client: { select: { name: true } } } }, referredUser: { select: { username: true, client: { select: { name: true } } } } } }),
    prisma.user.groupBy({ by: ['referredBy'], where: { referredBy: { not: null } }, _count: { _all: true } }),
  ]);
  const signups = new Map(referred.map((r) => [r.referredBy, r._count._all]));
  const owner = new Map(clients.filter((c) => c.user && c.user.affiliateCode).map((c) => [c.user.affiliateCode, c]));
  const nameOf = (u) => (u ? (u.client && u.client.name) || u.username : null);
  return {
    rate,
    clients: clients.map((c) => {
      const sponsor = c.user && c.user.referredBy ? owner.get(c.user.referredBy) : null;
      const earns = sponsor && sponsor.user.isActive && sponsor.purchases.length > 0 && !c.purchases.length;
      return { id: c.id, name: c.name, email: c.email, bought: c.purchases.length > 0, sponsor: sponsor ? sponsor.name : null, sponsorRate: earns ? sponsor.user.commissionRate ?? rate : null };
    }),
    sales: sales.map((s) => ({ id: s.id, clientName: s.client.name, amount: s.amount, soldAt: s.soldAt, note: s.note, cancelled: !!s.cancelledAt, commission: s.commission ? s.commission.commissionAmount : null, commissionStatus: s.commission ? s.commission.status : null })),
    commissions: commissions.map((r) => ({ id: r.id, affiliate: nameOf(r.affiliateUser), referred: nameOf(r.referredUser), purchaseAmount: r.purchaseAmount, rate: r.commissionRate, amount: r.commissionAmount, status: r.status, createdAt: r.createdAt, paidAt: r.paidAt })),
    affiliates: clients.filter((c) => c.user && c.user.affiliateCode).map((c) => {
      const mine = commissions.filter((r) => r.affiliateUserId === c.user.id);
      return { userId: c.user.id, name: c.name, reseller: c.user.accountType === 'RESELLER', code: c.user.affiliateCode, ownRate: c.user.commissionRate, signups: signups.get(c.user.affiliateCode) || 0, buyers: mine.filter((r) => r.status !== 'CANCELLED').length, owed: sum(mine, 'APPROVED'), paid: sum(mine, 'PAID') };
    }),
  };
}

/** What an affiliate sees: their code, who used it (shop names only) and what they earned. */
async function mine(userId) {
  const user = await prisma.user.findFirst({ where: { id: userId, ...BOUGHT }, select: { commissionRate: true } });
  if (!user) return { eligible: false };
  const code = await ensureCode(userId);
  const [rate, people, commissions] = await Promise.all([
    generalRate(),
    prisma.user.findMany({ where: { referredBy: code }, orderBy: { createdAt: 'desc' }, select: { id: true, username: true, createdAt: true, client: { select: { name: true } } } }),
    prisma.referral.findMany({ where: { affiliateUserId: userId }, orderBy: { createdAt: 'desc' } }),
  ]);
  const live = commissions.filter((r) => r.status !== 'CANCELLED');
  const byUser = new Map(live.filter((r) => r.referredUserId).map((r) => [r.referredUserId, r]));
  const row = (r) => (r ? { amount: r.commissionAmount, status: r.status, paidAt: r.paidAt } : { amount: null, status: null, paidAt: null });
  return {
    eligible: true, code, rate: user.commissionRate ?? rate,
    owed: sum(commissions, 'APPROVED'), paid: sum(commissions, 'PAID'),
    referrals: [
      ...people.map((p) => ({ id: p.id, name: (p.client && p.client.name) || p.username, joinedAt: p.createdAt, ...row(byUser.get(p.id)) })),
      // A buyer whose account no longer exists: the money earned stays visible.
      ...live.filter((r) => !people.some((p) => p.id === r.referredUserId)).map((r) => ({ id: r.id, name: null, joinedAt: r.createdAt, ...row(r) })),
    ],
  };
}

module.exports = { AffiliateError, commissionOf, readRate, newCode, signupCode, setGeneralRate, setAffiliateRate, recordSale, cancelSale, setCommissionPaid, overview, mine, DEFAULT_RATE };
