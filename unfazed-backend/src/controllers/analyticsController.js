const { fromZonedTime, formatInTimeZone } = require('date-fns-tz');
const Payment = require('../models/Payment');
const Client = require('../models/Client');
const Session = require('../models/Session');
const { assertAccess, getLimit } = require('../services/entitlementService');

const TZ = 'Asia/Kolkata';
const DEFAULT_MONTHS = 6;

/** ["2026-07", ..., "2026-12"] ending with the current month. Pure calendar arithmetic. */
function monthKeys(count, now = new Date()) {
  const [y, m] = formatInTimeZone(now, TZ, 'yyyy-MM').split('-').map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (count - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}

/** Works out how far back to look and checks the plan allows that much history. */
async function resolveWindow(req) {
  const asked = Number(req.query.months);
  const limit = await getLimit(req.therapist._id, 'analyticsHistory');
  const months = Number.isInteger(asked) && asked >= 1 && asked <= 24 ? asked : (limit === null ? DEFAULT_MONTHS : Math.min(limit, DEFAULT_MONTHS));
  await assertAccess(req.therapist._id, 'analyticsHistory', { requested: months });
  const keys = monthKeys(months);
  return { months, keys, start: fromZonedTime(`${keys[0]}-01T00:00:00`, TZ), limit };
}

const monthOf = (field) => ({ $dateToString: { format: '%Y-%m', date: field, timezone: TZ } });
const fill = (keys, rows, empty) => keys.map((month) => ({ month, ...empty, ...(rows.find((r) => r._id === month) || {}), _id: undefined }));

/** All numbers below come from MongoDB aggregation pipelines, not from loops over fetched documents. */
exports.overview = async (req, res) => {
  const { months, keys, start, limit } = await resolveWindow(req);
  const therapist = req.therapist._id;
  const now = new Date();
  const paid = { therapist, status: 'paid', purpose: { $ne: 'subscription' }, paidAt: { $gte: start } };

  const [revenueRows, clientStatus, newClientRows, seenRows, outcomeRows] = await Promise.all([
    Payment.aggregate([
      { $match: paid },
      { $group: { _id: monthOf('$paidAt'), grossPaise: { $sum: '$amountPaise' }, feesPaise: { $sum: '$platformFeePaise' }, netPaise: { $sum: '$netAmountPaise' }, count: { $sum: 1 } } },
    ]),
    Client.aggregate([{ $match: { therapist } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Client.aggregate([{ $match: { therapist, createdAt: { $gte: start } } }, { $group: { _id: monthOf('$createdAt'), n: { $sum: 1 } } }]),
    Session.aggregate([
      { $match: { therapist, startAt: { $gte: start, $lte: now }, status: { $in: ['completed', 'confirmed'] } } },
      { $group: { _id: '$client' } },
      { $count: 'n' },
    ]),
    Session.aggregate([
      { $match: { therapist, startAt: { $gte: start, $lte: now }, status: { $in: ['completed', 'no_show'] } } },
      { $group: { _id: '$status', n: { $sum: 1 } } },
    ]),
  ]);

  const series = fill(keys, revenueRows, { grossPaise: 0, feesPaise: 0, netPaise: 0, count: 0 });
  const totals = revenueRows.reduce((t, r) => ({ grossPaise: t.grossPaise + r.grossPaise, feesPaise: t.feesPaise + r.feesPaise, netPaise: t.netPaise + r.netPaise, count: t.count + r.count }), { grossPaise: 0, feesPaise: 0, netPaise: 0, count: 0 });
  const byStatus = Object.fromEntries(clientStatus.map((r) => [r._id, r.n]));
  const outcome = Object.fromEntries(outcomeRows.map((r) => [r._id, r.n]));
  const held = (outcome.completed || 0) + (outcome.no_show || 0);

  res.json({
    success: true,
    months, historyLimitMonths: limit,
    revenue: { series, totals },
    clients: {
      active: byStatus.active || 0, inactive: byStatus.inactive || 0, seenInWindow: seenRows[0]?.n || 0,
      newByMonth: fill(keys, newClientRows.map((r) => ({ _id: r._id, count: r.n })), { count: 0 }),
    },
    noShow: { completed: outcome.completed || 0, noShow: outcome.no_show || 0, rate: held ? (outcome.no_show || 0) / held : null },
  });
};

/** Deeper reports. The route is guarded by the "advancedAnalytics" feature. */
exports.advanced = async (req, res) => {
  const { months, keys, start } = await resolveWindow(req);
  const therapist = req.therapist._id;
  const now = new Date();

  const [byService, byWeekday, noShowRows, perClient] = await Promise.all([
    Payment.aggregate([
      { $match: { therapist, status: 'paid', purpose: 'session', paidAt: { $gte: start } } },
      { $lookup: { from: 'sessions', localField: 'session', foreignField: '_id', as: 's' } },
      { $unwind: '$s' },
      { $group: { _id: '$s.service.name', grossPaise: { $sum: '$amountPaise' }, netPaise: { $sum: '$netAmountPaise' }, count: { $sum: 1 } } },
      { $sort: { grossPaise: -1 } },
    ]),
    Session.aggregate([
      { $match: { therapist, startAt: { $gte: start, $lte: now }, status: { $in: ['completed', 'confirmed', 'no_show'] } } },
      { $group: { _id: { $dayOfWeek: { date: '$startAt', timezone: TZ } }, count: { $sum: 1 } } },
    ]),
    Session.aggregate([
      { $match: { therapist, startAt: { $gte: start, $lte: now }, status: { $in: ['completed', 'no_show'] } } },
      { $group: { _id: { month: monthOf('$startAt'), status: '$status' }, n: { $sum: 1 } } },
    ]),
    Session.aggregate([
      { $match: { therapist, startAt: { $gte: start, $lte: now }, status: 'completed' } },
      { $group: { _id: '$client', sessions: { $sum: 1 } } },
      { $group: { _id: null, clients: { $sum: 1 }, returning: { $sum: { $cond: [{ $gte: ['$sessions', 2] }, 1, 0] } } } },
    ]),
  ]);

  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  res.json({
    success: true, months,
    revenueByService: byService.map((r) => ({ service: r._id, grossPaise: r.grossPaise, netPaise: r.netPaise, count: r.count })),
    sessionsByWeekday: days.map((day, i) => ({ day, count: byWeekday.find((r) => r._id === i + 1)?.count || 0 })),
    noShowByMonth: keys.map((month) => {
      const c = noShowRows.find((r) => r._id.month === month && r._id.status === 'completed')?.n || 0;
      const n = noShowRows.find((r) => r._id.month === month && r._id.status === 'no_show')?.n || 0;
      return { month, completed: c, noShow: n, rate: c + n ? n / (c + n) : null };
    }),
    retention: { clientsSeen: perClient[0]?.clients || 0, returning: perClient[0]?.returning || 0, rate: perClient[0]?.clients ? perClient[0].returning / perClient[0].clients : null },
  });
};
