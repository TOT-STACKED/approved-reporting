// Server side of the Stacked Score widget (public/score/widget.js).
//
// Partners embed the widget on their own sites, so both routes are public and
// answer cross-origin. Scores come from the marketplace Partners table (TOT
// Website base), the same table the marketplace reads. Reviews land in the
// Reviews table with Source = Widget and Approved unticked: the Counted score
// formula ignores them until the team ticks Approved.

import { partnerSlugAliases } from './airtable';

const BASE = process.env.MARKETPLACE_AIRTABLE_BASE_ID;
const KEY = process.env.MARKETPLACE_AIRTABLE_KEY;
const PARTNERS = 'tblXlpcleNOMVUAlI';
const REVIEWS = 'tbligRQMjR6cy2aAy';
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
  for (const f of ['Name', 'Slug', 'Package', 'Published', 'Approved Partner', 'SOS Score', 'SOS Reviews']) {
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

export async function alreadyReviewed(partnerName: string, email: string): Promise<boolean> {
  const formula = `AND(LOWER({Work email})=${quote(email.toLowerCase())}, FIND(${quote(partnerName)}, ARRAYJOIN({Partner})))`;
  const params = new URLSearchParams({ filterByFormula: formula, maxRecords: '1' });
  params.append('fields[]', 'Work email');
  const json = await airtable(`${REVIEWS}?${params}`);
  return (json.records || []).length > 0;
}

export async function saveReview(r: {
  partnerId: string;
  score: number;
  review: string;
  venue: string;
  role: string;
  email: string;
  page: string;
}) {
  await airtable(REVIEWS, {
    method: 'POST',
    body: JSON.stringify({
      typecast: true,
      records: [{
        fields: {
          'Venue or operator': r.venue,
          Partner: [r.partnerId],
          Score: r.score,
          Review: r.review,
          'Work email': r.email,
          Approved: false,
          Source: 'Widget',
          'Submitted on': new Date().toISOString(),
          Role: r.role,
          ...(r.page ? { Page: r.page } : {}),
        },
      }],
    }),
  });
}

export async function notifySlack(text: string) {
  const url = process.env.WIDGET_SLACK_WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
  } catch {
    // An alert failing must never lose the review.
  }
}
