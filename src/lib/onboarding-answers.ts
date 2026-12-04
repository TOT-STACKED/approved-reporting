// Staff onboarding answers from the Intelligence check form: "How do you
// train new staff?" (training_method) and "How long until a new starter is
// fully competent?" (time_to_competence). Added to the form late Nov 2026.
//
// Read straight from `submissions` in kohnakdevwfudzgfjmab (the form's own
// table, via the same server-only service-role connection Stacked Field
// uses), not from the StackCollect copy: the StackCollect project is managed
// by Lovable and has no columns for these answers, so they would be dropped
// on the way across. Server only — never import this into a client component.

import { allRows, fieldConfigured } from './field-db';
import { isTestSubmission } from './stackcollect';

export interface OnboardingVenue {
  id: string;
  created_at: string;
  businessName: string;
  contactName: string | null;
  contactEmail: string | null;
  phoneNumber: string | null;
  location: string | null;
  numberOfLocations: string | null;
  vertical: string | null;
  trainingMethod: string | null;
  timeToCompetence: string | null;
}

export interface OnboardingBucket {
  answer: string;
  venues: OnboardingVenue[];
}

export interface OnboardingSummary {
  trainingMethod: OnboardingBucket[];
  timeToCompetence: OnboardingBucket[];
  totalAnswered: number;
  /** Every answering venue, newest first — used to tag the per-venue drilldown. */
  venues: OnboardingVenue[];
}

const VERTICAL: Record<string, string> = {
  indie: 'Independent restaurant',
  group: 'Multi-site restaurant group',
  bar: 'Bar / pub',
  qsr: 'QSR / fast casual',
  hotel: 'Hotel F&B',
  other: 'Other',
};

// Shortest to longest, so the bars read in order. Unknown answers sort last.
const TIME_ORDER = ['Under 2 weeks', '2–4 weeks', '1–3 months', 'Over 3 months', 'Not sure'];

interface Row {
  id: string;
  created_at: string;
  company: string | null;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone_number: string | null;
  location: string | null;
  site_count: number | null;
  sites: string | null;
  venue_type: string | null;
  training_method: string | null;
  time_to_competence: string | null;
}

function bucket(venues: OnboardingVenue[], pick: (v: OnboardingVenue) => string | null, order?: string[]) {
  const map = new Map<string, OnboardingVenue[]>();
  for (const v of venues) {
    const a = pick(v);
    if (!a) continue;
    if (!map.has(a)) map.set(a, []);
    map.get(a)!.push(v);
  }
  const out = Array.from(map.entries()).map(([answer, vs]) => ({ answer, venues: vs }));
  if (order) {
    const rank = (a: string) => {
      const i = order.indexOf(a);
      return i === -1 ? order.length : i;
    };
    out.sort((a, b) => rank(a.answer) - rank(b.answer) || b.venues.length - a.venues.length);
  } else {
    out.sort((a, b) => b.venues.length - a.venues.length);
  }
  return out;
}

export async function getOnboardingResponses(): Promise<OnboardingSummary> {
  const empty: OnboardingSummary = { trainingMethod: [], timeToCompetence: [], totalAnswered: 0, venues: [] };
  if (!fieldConfigured()) return empty;

  const rows = await allRows<Row>(
    'submissions?select=id,created_at,company,first_name,last_name,email,phone_number,location,site_count,sites,venue_type,training_method,time_to_competence' +
      '&or=(training_method.not.is.null,time_to_competence.not.is.null)&order=created_at.desc',
  );

  const venues: OnboardingVenue[] = [];
  for (const r of rows) {
    if (isTestSubmission(r.company)) continue;
    const name = [r.first_name, r.last_name].filter(Boolean).join(' ').trim();
    venues.push({
      id: r.id,
      created_at: r.created_at,
      businessName: r.company ?? '',
      contactName: name || null,
      contactEmail: r.email ?? null,
      phoneNumber: r.phone_number ?? null,
      location: r.location ?? null,
      numberOfLocations: r.site_count != null ? String(r.site_count) : r.sites ?? null,
      vertical: (r.venue_type && VERTICAL[r.venue_type]) || r.venue_type || null,
      trainingMethod: r.training_method?.trim() || null,
      timeToCompetence: r.time_to_competence?.trim() || null,
    });
  }

  return {
    trainingMethod: bucket(venues, v => v.trainingMethod),
    timeToCompetence: bucket(venues, v => v.timeToCompetence, TIME_ORDER),
    totalAnswered: venues.length,
    venues,
  };
}
