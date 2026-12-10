// Server side of the Stacked Score widget (public/score/widget.js).
//
// Partners embed the widget on their own sites. The score card is public and
// answers cross-origin. The review form itself always runs on our own origin
// (in an iframe on partner sites), and /api/widget/review only accepts posts
// from it, so a partner's page can never read or fake what a customer sends.
//
// Reviews are scored exactly like the full Intelligence review: one 0-10
// "would you recommend" rating per tool, saved as one row in StackCollect's
// nps_scores table. The SOS sync, league table and partner dashboards then
// count it the same way as every other rating (SOS = average / 2, shown once a
// tool has 2+ ratings). Do NOT write widget reviews to the marketplace Reviews
// table: its 1-5 star rollup replaces the whole SOS for a partner once any
// review there counts.

import { partnerSlugAliases } from './airtable';
import TOOLS from './review-tools.json';

const BASE = process.env.MARKETPLACE_AIRTABLE_BASE_ID;
const KEY = process.env.MARKETPLACE_AIRTABLE_KEY;
const PARTNERS = 'tblXlpcleNOMVUAlI';
const SITE = 'https://wearestacked.io';

// Lite partners are listed only; the widget is a Promote-and-up benefit.
const ELIGIBLE = new Set(['promote', 'approved', 'approved+', 'approved plus', 'retained', 'breakthrough']);

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export type WidgetPartner = {
  id: string;
  name: string;
  category: string;
  domain: string;
  slug: string;
  approved: boolean;
  score: number | null;
  reviews: number;
  showScore: boolean;
  profileUrl: string;
  stackUrl: string;
};

export function quote(s: string): string {
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

async function airtable(path: string, init?: RequestInit) {
  if (!BASE || !KEY) throw new Error('Airtable not configured');
  const res = await fetch(`https://api.airtable.com/v0/${BASE}/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', ...(init?.headers || {}) },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Airtable ${res.status}: ${await res.text()}`);
  return res.json();
}

const cache = new Map<string, { at: number; value: WidgetPartner | null }>();
const TTL = 5 * 60 * 1000;

/** The partner a widget slug points at, or null when it shouldn't show. */
export async function findPartner(rawSlug: string): Promise<WidgetPartner | null> {
  const slug = rawSlug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (!slug) return null;
  const hit = cache.get(slug);
  if (hit && Date.now() - hit.at < TTL) return hit.value;

  const candidates = partnerSlugAliases(slug);
  const formula = `OR(${candidates.map(c => `LOWER({Slug})=${quote(c)}`).join(',')})`;
  const params = new URLSearchParams({ filterByFormula: formula, maxRecords: '1' });
  for (const f of ['Name', 'Slug', 'Package', 'Published', 'Approved Partner', 'SOS Score', 'SOS Reviews', 'Website']) {
    params.append('fields[]', f);
  }
  const json = await airtable(`${PARTNERS}?${params}`);
  const rec = json.records?.[0];
  let value: WidgetPartner | null = null;
  if (rec) {
    const f = rec.fields || {};
    const pkg = String(f.Package || '').trim().toLowerCase();
    if (f.Published && ELIGIBLE.has(pkg)) {
      const reviews = Number(f['SOS Reviews']) || 0;
      const raw = Number(f['SOS Score']);
      const score = Number.isFinite(raw) && raw > 0 ? Math.round(raw * 10) / 10 : null;
      const realSlug = String(f.Slug || slug).toLowerCase();
      value = {
        id: rec.id,
        name: String(f.Name || realSlug),
        category: canonicalTool(String(f.Name || ''))?.category || '',
        domain: domainOf(String(f.Website || '')),
        slug: realSlug,
        approved: Boolean(f['Approved Partner']),
        score,
        reviews,
        // Same rule as the marketplace: a score needs at least 2 reviews.
        showScore: score !== null && reviews >= 2,
        profileUrl: `${SITE}/partners/${realSlug}`,
        stackUrl: `${SITE}/intelligence?utm_source=score-widget&utm_campaign=${encodeURIComponent(realSlug)}`,
      };
    }
  }
  cache.set(slug, { at: Date.now(), value });
  return value;
}

// ---------- 0-10 reviews into nps_scores ----------


const SC_URL = process.env.STACKCOLLECT_SUPABASE_URL;
const SC_KEY = process.env.STACKCOLLECT_SUPABASE_KEY;
export const REVIEW_TOUCHPOINT = 'partner-review';
// Reviews from @wearestacked.io: saved, but excluded from every score.
export const REVIEW_TEST_TOUCHPOINT = 'partner-review-test';

type Tool = [name: string, category: string, isPartner: 0 | 1];
const TOOL_LIST = TOOLS as Tool[];
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Tool names and categories the review form suggests. */
export function reviewTools(): Tool[] {
  return TOOL_LIST;
}

/** The canonical name and category for a tool, if we know it. The SOS groups
 *  ratings by vendor name, so "tevalis " must be saved as "Tevalis". */
export function canonicalTool(name: string): { name: string; category: string } | null {
  const key = norm(name);
  if (!key) return null;
  const hit = TOOL_LIST.find(t => norm(t[0]) === key);
  return hit ? { name: hit[0], category: hit[1] } : null;
}

export const REVIEW_CATEGORIES = Array.from(new Set(TOOL_LIST.map(t => t[1]))).sort();

function sc(path: string, init?: RequestInit) {
  if (!SC_URL || !SC_KEY) throw new Error('StackCollect not configured');
  return fetch(`${SC_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SC_KEY, Authorization: `Bearer ${SC_KEY}`, 'Content-Type': 'application/json', ...(init?.headers || {}) },
    cache: 'no-store',
  });
}

/** One review per person per tool: same email or same mobile already rated it. */
export async function alreadyRated(vendor: string, email: string, phone: string): Promise<boolean> {
  const params = new URLSearchParams({
    select: 'id',
    touchpoint: `eq.${REVIEW_TOUCHPOINT}`,
    vendor: `ilike.${vendor.replace(/[%_*,()"\\]/g, '')}`,
    or: `(respondent_email.eq."${email.replace(/["\\]/g, '')}",meta->>phone_digits.eq."${phone.replace(/\D/g, '')}")`,
    limit: '1',
  });
  const res = await sc(`nps_scores?${params}`);
  if (!res.ok) throw new Error(`nps_scores read ${res.status}: ${await res.text()}`);
  return ((await res.json()) as unknown[]).length > 0;
}

export type PartnerReview = {
  partnerSlug: string;
  partnerName: string;
  vendor: string;
  category: string;
  score: number;
  comment: string;
  name: string;
  email: string;
  phone: string;
  phoneDigits: string;
  company: string;
  optIn: boolean;
  page: string;
};

export async function saveRating(r: PartnerReview, test = false) {
  const res = await sc('nps_scores', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      // 'techstackreview' is the source the Intelligence form uses; the table
      // only allows it and 'toast-support-bot'. touchpoint tells them apart.
      source: 'techstackreview',
      touchpoint: test ? REVIEW_TEST_TOUCHPOINT : REVIEW_TOUCHPOINT,
      score: r.score,
      comment: r.comment || null,
      vendor: r.vendor,
      category: r.category,
      respondent_name: r.name,
      respondent_email: r.email,
      company: r.company,
      meta: {
        sent_by_partner: r.partnerSlug,
        sent_by_partner_name: r.partnerName,
        phone: r.phone,
        phone_digits: r.phoneDigits,
        intelligence_reports_opt_in: r.optIn,
        page: r.page,
      },
    }),
  });
  if (!res.ok) throw new Error(`nps_scores insert ${res.status}: ${await res.text()}`);
}

/** Partner-review ratings for the team tracker, newest first. */
export async function partnerReviewRows(): Promise<Array<{
  id: string; created_at: string; score: number; comment: string | null; vendor: string | null; category: string | null;
  respondent_name: string | null; respondent_email: string | null; company: string | null; meta: Record<string, unknown>;
}>> {
  const res = await sc(`nps_scores?select=id,created_at,score,comment,vendor,category,respondent_name,respondent_email,company,meta&touchpoint=eq.${REVIEW_TOUCHPOINT}&order=created_at.desc&limit=1000`);
  if (!res.ok) throw new Error(`nps_scores read ${res.status}: ${await res.text()}`);
  return res.json();
}

/** The partner's own email domain, from their website, to catch self-reviews. */
export function domainOf(url: string): string {
  try {
    return new URL(/^https?:/.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

export async function notifySlack(text: string) {
  // Falls back to the Intelligence/Field channel webhook (internal channel).
  const url = process.env.WIDGET_SLACK_WEBHOOK_URL || process.env.FIELD_SLACK_WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
  } catch {
    // An alert failing must never lose the review.
  }
}
