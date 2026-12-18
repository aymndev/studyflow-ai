// Subscription plans and usage limits (configurable by admins in the settings table).
import { db, getSetting, DEFAULT_PLANS } from '../db.js';

export function allPlans() { return getSetting('plans', DEFAULT_PLANS); }

export function planFor(userId) {
  const u = db.prepare('SELECT plan, role FROM users WHERE id = ?').get(userId);
  const plans = allPlans();
  // Administrators get the top plan so they can test every feature.
  const key = u?.role === 'admin' ? 'premium' : (u?.plan || 'free');
  const plan = plans[key] || plans.free || DEFAULT_PLANS.free;
  return { key, ...plan };
}

const period = (metric) => {
  const d = new Date().toISOString();
  return metric.endsWith('_per_day') ? d.slice(0, 10) : d.slice(0, 7);
};

export function usage(userId, metric) {
  const row = db.prepare('SELECT count FROM usage_counters WHERE user_id = ? AND metric = ? AND period = ?').get(userId, metric, period(metric));
  return row?.count || 0;
}

export class LimitError extends Error {
  constructor(message, code = 'limit_reached') { super(message); this.status = 402; this.code = code; }
}

/** Throws LimitError when the user's plan quota for `metric` is used up; otherwise counts one use. */
export function consume(userId, metric) {
  const plan = planFor(userId);
  const limit = plan.limits?.[metric];
  const used = usage(userId, metric);
  if (limit != null && used >= limit) {
    throw new LimitError(`Your ${plan.label} plan allows ${limit} ${metric.replace(/_/g, ' ')}. Upgrade or wait for the next period.`);
  }
  db.prepare(`INSERT INTO usage_counters(user_id, metric, period, count) VALUES (?,?,?,1)
              ON CONFLICT(user_id, metric, period) DO UPDATE SET count = count + 1`).run(userId, metric, period(metric));
}

export function requireFeature(userId, feature) {
  const plan = planFor(userId);
  if (!plan.features?.[feature]) {
    throw new LimitError(`This feature (${feature}) is not included in the ${plan.label} plan.`, 'feature_locked');
  }
}

export function usageSummary(userId) {
  const plan = planFor(userId);
  const out = {};
  for (const [k, v] of Object.entries(plan.limits || {})) {
    if (k === 'max_file_mb') continue;
    out[k] = { used: usage(userId, k), limit: v };
  }
  return { plan: plan.key, label: plan.label, features: plan.features, limits: out, max_file_mb: plan.limits?.max_file_mb };
}
