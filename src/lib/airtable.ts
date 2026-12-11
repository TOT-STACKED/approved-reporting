import { isRemovedPartner, isHiddenFromTeam } from './partner-exclusions';
import { bulkWriteSeconds, lastTouched, groupByBusiness, withChase, type GroupTouch } from './last-touched';

const BASE_ID = process.env.AIRTABLE_BASE_ID!;
const API_KEY = process.env.AIRTABLE_API_KEY!;
const BASE_URL = `https://api.airtable.com/v0/${BASE_ID}`;

const TABLES = {
  masterView: 'tblUkL8xKL4ZNUFKV',
  partnerPages: 'tblHtBcEu0GWNk9lU',
  partnerMetrics: 'tblotAHqTQ1h6WlcA',
  slackData: 'tbljpVFH4rhrtaOoO',
  supplierFeedback: 'tblPKK0x9fnhlTN3b',
  weeklySpread: 'tblq7oZa1B5n6wktP',
  marketingActivity: 'tblN0KgGlA3bjPlnd',
  // One row per partner per stage, dated when their Slack notification went
  // out. Written by the MQL Slack automation; backfilled from Slack to May 2026.
  stageLog: 'tblb1R2TrsfPPyVO2',
};

const STAGE_LOG_FIELDS = {
  lead: 'fldj5aP3yJbGem9F3',
  partner: 'fldrsrnBMZlqStsOY',
  stage: 'fld3dJClJT45PsZmA',
  date: 'fldICWiyPgLV0m02p',
  // Who made the move, written by the "Stage Log: record who made the move"
  // automation from the lead's "<stage> changed by" field.
  movedBy: 'fldm12Cn7S22cq9yO',
};

// Stage fields are MULTI-SELECTS containing partner names. A single lead can
// be at different stages for different partners (e.g. SQL for Lightspeed,
// MAL for Square). Highest-stage-wins when computing the lead's "current
// status" for a given partner.
const STAGE_FIELDS = {
  MAL:           'fldeqDBBIEBrTCUz7',
  MQL:           'fldwsJvK2OXEMnqZv',
  SQL:           'fldX3oJVfCPqBaB2E',
  'Closed Won':  'fldvWQ5uF7AovgfFo',
  'Closed Lost': 'fld0D3InAxjneoAYe',
} as const;

// Order from earliest to latest pipeline stage. Used to determine a lead's
// current status for a given partner — later stages override earlier.
const STAGE_ORDER = ['MAL', 'MQL', 'SQL', 'Closed Lost', 'Closed Won'] as const;
type Stage = typeof STAGE_ORDER[number];

const FIELDS = {
  masterView: {
    businessName: 'fldaIprcZqrPGRxen',
    leadStatus: 'fldf4TNAglyB9s2gP', // legacy — kept temporarily for fallback
    source: 'fldMgrGbR7iFwSxij',
    leadOwner: 'fldVDhPPUQuW4OTJY',
    stage: 'fldbNGUCnii13HcIm',
    lastModified: 'fldAqG8dAXFX3bdFd',
    // Filled by the daily chase check from Slack and Gmail (see last-touched.ts).
    lastChased: 'fldkxcTLMj4HFntwl',
    // Who last changed each stage column, and when (Airtable "Last modified
    // by/time" fields, filled from history back to May 2026). Used to credit a
    // move to the person who made it — see moverFor().
    mqlChangedBy: 'fldIgrRQix1yXaMY6',
    mqlChangedAt: 'fldtDLxOiHhYWsA2J',
    sqlChangedBy: 'fldIVpL5oKjADnOGT',
    sqlChangedAt: 'fldq6q8L6yt51ZGkE',
    wonChangedBy: 'fldzYnW8xUm2DO02I',
    wonChangedAt: 'fldM2dxYGuNCtSFCB',
    size: 'fldwUdKgqSG6E2JZ1',
    location: 'fldTwzHji3JbrvHPU',
    date: 'fldRND3uaiduLQouI',
    // Lead-level stamps the old status automations set. Only used as a fallback
    // for a partner's SQL / Won date when Stage Log has no row for that step.
    sqlStamp: 'fldgRl9xPawSjjK4b',
    wonStamp: 'fld33MIbVZZWU0q5H',
    // Contact fields — gated per stage on the partner-facing /p/[token] page.
    // MQL rows only expose position (Stacked handles MQL outreach).
    // SQL rows expose full contact + notes for the partner to take forward.
    firstName: 'fld26qV2h9PnWZpKD',
    lastName: 'fldnMvs9tjp2RHVeY',
    position: 'fldZNL4IH2olRr66g',
    contactEmail: 'fldRdQUlKtkwn6eHK',
    contactNumber: 'fldmNvuo4hUotbcjY',
    totNotes: 'fldMl5guDipzNfYkN',
  },
  partnerMetrics: {
    partnerName: 'fldriMb2tvbkFVdU3',
    weekStarting: 'fldTSgVYZrmDzm0rf',
    sessions: 'fld8alYKpCw39XNdO',
    users: 'fldLkzHmCogd1J0hL',
    pageViews: 'fld6AbGP7zuusTAeK',
    bounceRate: 'fldSlrwqHQ0dNEpIg',
  },
  slackData: {
    partner: 'fldeZnbjQq04Wbjcj',
    channelId: 'fldylxILkUIZHJrIN',
  },
  weeklySpread: {
    editionTitle: 'fld6x2zYDydTSp5wI',
    weekStarting: 'fldnD95ST5FCoMHjK',
    summary: 'fld6prjJMRld3ejtt',
    keyHighlights: 'fldSsJhoHESYWpWTY',
    linkedinUrl: 'flds0SGyxOSKpYkus',
    author: 'fldwoPeEUvp7ZhCRl',
  },
  marketingActivity: {
    activityTitle: 'fldl4Ag6BUdWti0vJ',
    activityType: 'fldKjiEvBleYLBiDR',
    date: 'fldC4ZH0M4Qnm5qos',
    partnersFeatured: 'fldMcsiw2fcG8NRj6',
    impressions: 'fldv1NTK6HZWjg1hH',
    engagements: 'fldFKBnFwd4fhzSh7',
    clickThroughs: 'fldLUlzHi8yCH7ffK',
    leadsGenerated: 'fldBsoOukGuKRicLY',
    pipelineValue: 'fld8cuyMjmxnqHSL1',
    url: 'fldJ7zsj94vxzRSn5',
    notes: 'flduZmkBDperlVt3Z',
  },
};

async function airtableFetch(tableId: string, params: Record<string, string> = {}) {
  const url = new URL(`${BASE_URL}/${tableId}`);
  url.searchParams.set('returnFieldsByFieldId', 'true');
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${API_KEY}` },
    // no-store: see leads.ts. Airtable pagination offsets are ephemeral
    // and any mixed-freshness cache truncates or duplicates results.
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Airtable error: ${res.status} ${await res.text()}`);
  }

  return res.json();
}

async function fetchAllRecords(tableId: string, fields: string[], filterFormula?: string) {
  const allRecords: any[] = [];
  let offset: string | undefined;

  do {
    const params: Record<string, string> = {};
    fields.forEach((f, i) => { params[`fields[${i}]`] = f; });
    if (filterFormula) params['filterByFormula'] = filterFormula;
    if (offset) params['offset'] = offset;
    params['pageSize'] = '100';

    const data = await airtableFetch(tableId, params);
    allRecords.push(...(data.records || []));
    offset = data.offset;
  } while (offset);

  return allRecords;
}

function normalizePartnerName(name: string): string {
  return name.trim().toLowerCase();
}

/** A stage tag as a slug: "Planday by Xero" -> "planday-by-xero". */
function partnerTagSlug(name: string): string {
  return normalizePartnerName(name).replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '');
}

export interface Partner {
  name: string;
  slug: string;
  leadCount: number;
  statusBreakdown: Record<string, number>;
}

export interface PartnerDetail extends Partner {
  leads: Lead[];
  stageBreakdown: Record<string, number>;
  sourceBreakdown: Record<string, number>;
  ownerBreakdown: Record<string, number>;
  recentLeads: Lead[];
}

// What the browser actually gets. Two things are stripped on the way out:
//
//   • `recentLeads` — the client only ever read its `.length`, but the full
//     array was ~100 KB of leads already present in `leads`. Now a count.
//   • `Lead.location` — in the payload for every lead, rendered by nothing.
//
// The server-side shape (PartnerDetail) keeps both, because the report
// generator in /api/report walks the real recentLeads rows.
export type ClientLead = Omit<Lead, 'location'>;

export interface ClientPartnerDetail extends Partner {
  leads: ClientLead[];
  stageBreakdown: Record<string, number>;
  sourceBreakdown: Record<string, number>;
  ownerBreakdown: Record<string, number>;
  recentLeadCount: number;
}

export function toClientPartner(detail: PartnerDetail): ClientPartnerDetail {
  const { recentLeads, leads, ...rest } = detail;
  return {
    ...rest,
    leads: leads.map(({ location: _location, ...lead }) => lead),
    recentLeadCount: recentLeads.length,
  };
}

/** Stages where the introduction has already been made, so the operator
 *  knows the partner has their details. Everything else is Stacked-side. */
const SHARED_WITH_OPERATOR = new Set(['sql', 'closed won', 'closed lost']);

/**
 * What a partner may see of their own pipeline.
 *
 *   MAL  — dropped entirely. This is Stacked's own prospecting; the partner
 *          gets the headline count from statusBreakdown and nothing else.
 *   MQL  — the brand only. We have told them there is interest, but no
 *          introduction has been made, so no person is attached.
 *   SQL+ — full detail, because by then we have shared it with the operator.
 *
 * Anything with an unrecognised or missing stage is treated as MQL, so a new
 * or mistyped stage fails closed rather than leaking contacts.
 *
 * This runs on the server on purpose. The UI already varied by stage, but the
 * API sent every field regardless — so the whole book, 1,100-odd operators
 * with emails, phone numbers and internal notes, was one fetch away from
 * anyone holding a partner link.
 */
export function redactLeadsForPartner(leads: ClientLead[]): ClientLead[] {
  const visible: ClientLead[] = [];
  for (const raw of leads) {
    // Other records for the same business are a team-only hint; they can name
    // a business the partner was never tagged on, so they never leave.
    // TOT Notes are Stacked-internal (merged contacts, email threads, other
    // partners) and never go to a partner at any stage.
    const { alsoAs: _alsoAs, totNotes: _notes, ...lead } = raw as ClientLead & { alsoAs?: string[] };
    // Which Stacked person made each move is team-only too.
    if (lead.moves) lead.moves = lead.moves.map(({ by: _by, ...m }) => m);
    const stage = (lead.stage || lead.status || '').trim().toLowerCase();
    if (stage === 'mal') continue;
    if (SHARED_WITH_OPERATOR.has(stage)) {
      visible.push(lead);
      continue;
    }
    const {
      firstName: _firstName,
      lastName: _lastName,
      position: _position,
      contactEmail: _contactEmail,
      contactNumber: _contactNumber,
      ...brandOnly
    } = lead;
    visible.push(brandOnly);
  }
  return visible;
}

export interface Lead {
  id: string;
  businessName: string;
  status: string;
  source: string;
  owner: string;
  stage: string;
  lastModified: string;
  size: string;
  location: string;
  date: string;
  /** When this partner was first told about the lead (Stage Log: their first
   *  MQL or SQL Slack alert), if known. More accurate than `date`, which is
   *  when the lead was first added. */
  mqlDate?: string;
  /** Every step forward this partner saw on the lead (MQL, SQL, Won, Lost),
   *  dated when it happened. Drives Partner Health, the league and streaks. */
  moves?: StageMove[];
  /** Other lead records for the same business (a later enquiry, say). */
  alsoAs?: string[];
  // Contact info — populated on every lead but exposed by the UI per stage.
  // The partner-facing page shows position only at MQL, full details at SQL+.
  firstName?: string;
  lastName?: string;
  position?: string;
  contactEmail?: string;
  contactNumber?: string;
  totNotes?: string;
}

export interface MetricsEntry {
  id?: string;
  partnerName: string;
  weekStarting: string;
  sessions: number;
  users: number;
  pageViews: number;
  bounceRate: number;
}

function extractValue(field: any): string {
  if (!field) return 'N/A';
  if (typeof field === 'string') return field;
  if (field.name) return field.name;
  return String(field);
}

function extractMultiValues(field: any): string[] {
  if (!field) return [];
  if (!Array.isArray(field)) return [extractValue(field)];
  return field.map((f: any) => (typeof f === 'string' ? f : f.name || '').trim()).filter(Boolean);
}

// Returns all { partner -> highest stage } pairs for a given record.
function getRecordPartnerStages(fields: any): Map<string, { name: string; stage: Stage }> {
  const result = new Map<string, { name: string; stage: Stage }>();
  for (const stage of STAGE_ORDER) {
    const partners = extractMultiValues(fields[STAGE_FIELDS[stage]]);
    for (const p of partners) {
      // Removed partners' tags are ignored everywhere (see partner-exclusions).
      if (isRemovedPartner(canonicalPartnerSlug(partnerTagSlug(p)))) continue;
      const key = normalizePartnerName(p);
      const existing = result.get(key);
      const existingIdx = existing ? STAGE_ORDER.indexOf(existing.stage) : -1;
      const newIdx = STAGE_ORDER.indexOf(stage);
      if (newIdx > existingIdx) {
        result.set(key, { name: p.trim(), stage });
      }
    }
  }
  return result;
}

// Pass `prefetched` (from fetchPartnerLeadRecords) to reuse one Airtable read.
export async function getPartnerList(prefetched?: any[]): Promise<Partner[]> {
  const records = prefetched ?? await fetchAllRecords(
    TABLES.masterView,
    [
      FIELDS.masterView.businessName,
      ...Object.values(STAGE_FIELDS),
    ]
  );

  // Count each lead once per partner, at that partner's highest stage, with
  // every spelling of the partner (alias group) folded together first. A lead
  // tagged "Planday by Xero" at MAL and "Planday " at SQL is one Planday SQL,
  // not one MAL plus one SQL.
  const merged = new Map<string, Partner>();
  for (const r of records) {
    const perSlug = new Map<string, { name: string; stage: Stage }>();
    for (const { name, stage } of getRecordPartnerStages(r.fields || {}).values()) {
      const slug = canonicalPartnerSlug(partnerTagSlug(name));
      const prev = perSlug.get(slug);
      if (!prev || STAGE_ORDER.indexOf(stage) > STAGE_ORDER.indexOf(prev.stage)) {
        perSlug.set(slug, { name, stage });
      }
    }
    for (const [slug, { name, stage }] of perSlug) {
      // This list feeds only team views; partners on a separate deal stay off it.
      if (isHiddenFromTeam(slug)) continue;
      let entry = merged.get(slug);
      if (!entry) {
        const group = PARTNER_ALIAS_GROUPS[slug];
        entry = { name: group ? group.displayName : name, slug, leadCount: 0, statusBreakdown: {} };
        merged.set(slug, entry);
      }
      entry.leadCount++;
      entry.statusBreakdown[stage] = (entry.statusBreakdown[stage] || 0) + 1;
    }
  }

  return Array.from(merged.values()).sort((a, b) => b.leadCount - a.leadCount);
}

// Parent-company groupings. A request for the parent slug pulls in leads
// tagged with any of the sub-brand names too, and the page renders as the
// parent regardless of which sub-brand the first matched lead happened to
// use. Add a new entry here when a partner acquires/owns another partner.
interface PartnerAliasGroup {
  displayName: string;
  slugs: string[]; // accepted partner-name slugs (lowercase + hyphens)
}
const PARTNER_ALIAS_GROUPS: Record<string, PartnerAliasGroup> = {
  clearcourse: {
    displayName: 'Clearcourse',
    // The lead sheet also carries a combined "Clearcourse / Giftpro / Tissl"
    // option, which slugifies to clearcourse-giftpro-tissl. Without it listed
    // here that tag became its own partner row, so Clearcourse appeared twice
    // on the internal list with their leads split between the two.
    slugs: ['clearcourse', 'clearcourse-giftpro-tissl', 'tissl', 'giftpro', 'rezcontrol'],
  },
  // Airtable's select option is "Revvue ai" (slug `revvue-ai`), but the
  // partner link uses the tidy `revvue`. Accept both so the page resolves
  // whichever spelling a lead was tagged with.
  revvue: {
    displayName: 'Revvue',
    slugs: ['revvue', 'revvue-ai'],
  },
  // Below: partners whose lead-sheet spelling, marketplace slug and issued
  // link slug disagree. Each was serving a Promote dashboard because the
  // Package lookup missed. Listing every spelling as a member fixes the tier
  // and keeps the existing link working.
  sky: {
    displayName: 'Sky Business',
    slugs: ['sky', 'sky-business'],
  },
  workforce: {
    displayName: 'Workforce.com',
    slugs: ['workforce', 'workforce-com'],
  },
  cinchio: {
    displayName: 'Cinchio Solutions',
    slugs: ['cinchio', 'cinchio-solutions'],
  },
  // "Feedality" is the older spelling and still appears in the lead sheet.
  feedelity: {
    displayName: 'Feedelity',
    slugs: ['feedelity', 'feedality'],
  },
  rye: {
    displayName: 'RYE',
    slugs: ['rye', 'rye-energy'],
  },
  // Cocentric renamed to Connect Frontline. The marketplace record and the
  // partner link are both on the new name, but every lead in the Master Lead
  // Sheet is still tagged with the old select option "Cocentric" — so without
  // this their dashboard renders a zero state over a live pipeline.
  'connect-frontline': {
    displayName: 'Connect Frontline',
    slugs: ['connect-frontline', 'cocentric'],
  },
  // Lead sheet says "Market Man", the marketplace says "MarketMan".
  marketman: {
    displayName: 'MarketMan',
    slugs: ['marketman', 'market-man'],
  },
  // Lead sheet says "Seven Rooms", the marketplace says "SevenRooms".
  sevenrooms: {
    displayName: 'SevenRooms',
    slugs: ['sevenrooms', 'seven-rooms'],
  },
  // Planday was acquired by Xero and appears under three spellings: the
  // marketplace record is "Planday from Xero", the Master Lead Sheet has both
  // a legacy "Planday " option and "Planday by Xero", and their partner link
  // was issued on the bare `planday` slug. All one partner.
  'planday-from-xero': {
    displayName: 'Planday From Xero',
    slugs: ['planday-from-xero', 'planday', 'planday-by-xero'],
  },
  // Lead sheet tags them "Wolverton Solutions", the marketplace row is just
  // "wolverton". Without this the Package lookup found no row and failed
  // closed to Promote, so an Approved partner was being served the gated
  // view — the same way Planday, Sky and five others were.
  wolverton: {
    displayName: 'Wolverton Solutions',
    slugs: ['wolverton', 'wolverton-solutions'],
  },
  // Lead sheet tags them "flock x", the marketplace slug is "flockx". Without
  // this the Package lookup missed, so an Approved partner read as Promote
  // and dropped off the Approved-only dashboard (found 12 Nov 2026).
  flockx: {
    displayName: 'Flock X',
    slugs: ['flockx', 'flock-x'],
  },
  // Purchase Warrior is tagged "Trisaas" in the lead sheet and in Slack_Data
  // (whose channel is #sta-purchase-warrior); the marketplace row is
  // "purchase-warrior". Same company, so one partner.
  'purchase-warrior': {
    displayName: 'Purchase Warrior',
    slugs: ['purchase-warrior', 'trisaas'],
  },
  // HSG and Opsyte are one partner (shared #sta-hsg-opsyte channel). Leads are
  // tagged "Opsyte"; the marketplace has a row for each and both have their
  // own partner link, so both spellings resolve here.
  opsyte: {
    displayName: 'HSG / Opsyte',
    slugs: ['opsyte', 'hsg'],
  },
  // Leads are tagged "Trifft" (#sta-trifft-loyalty); the marketplace row,
  // added when they went Approved on 23 Nov 2026, is "trifft-loyalty".
  trifft: {
    displayName: 'Trifft',
    slugs: ['trifft', 'trifft-loyalty'],
  },
  // Leads are tagged "Edify System" (#sta-edify); the marketplace row, added
  // when they went Approved on 24 Nov 2026, is "edify-systems", and their
  // partner link was issued on `edify`.
  edify: {
    displayName: 'Edify Systems',
    slugs: ['edify', 'edify-systems', 'edify-system'],
  },
  // Signed Breakthrough on 1 Dec 2026 (#sta-brandpay); marketplace page is
  // /partners/brandpay. Lead-sheet spelling may come in either way.
  brandpay: {
    displayName: 'BrandPay',
    slugs: ['brandpay', 'brand-pay'],
  },
};

// Reverse index: any member slug -> the group it belongs to. Without this a
// request for a member slug (their live link is /p/<token> -> `planday`)
// misses the group entirely and the partner splits back into two.
const SLUG_TO_GROUP: Record<string, string> = Object.entries(PARTNER_ALIAS_GROUPS)
  .reduce((acc, [groupSlug, group]) => {
    for (const s of group.slugs) acc[s] = groupSlug;
    return acc;
  }, {} as Record<string, string>);

/**
 * The one slug a partner is known by, whatever spelling came in. Everything
 * keyed on a partner — leads, the Package tier, the dashboard — must go
 * through this, or the same company shows up twice with the data split
 * between them.
 */
export function canonicalPartnerSlug(slug: string): string {
  const key = slug.trim().toLowerCase();
  return SLUG_TO_GROUP[key] || key;
}

/**
 * Every slug this partner is known by, the asked-for one first.
 *
 * The marketplace row, the lead-sheet option and the issued link can each use
 * a different spelling — Sky's link is `sky`, their Package row is
 * `sky-business`. Anything looking a partner up in another system should walk
 * this list rather than assume one spelling wins.
 */
export function partnerSlugAliases(slug: string): string[] {
  const key = slug.trim().toLowerCase();
  const group = PARTNER_ALIAS_GROUPS[canonicalPartnerSlug(key)];
  const all = group ? [key, ...group.slugs] : [key];
  return Array.from(new Set(all));
}

// Human-readable name for a slug, used when we have no lead data to read a
// name off. Prefers an alias group's display name, else title-cases the slug.
export function partnerDisplayNameForSlug(slug: string): string {
  const group = PARTNER_ALIAS_GROUPS[canonicalPartnerSlug(slug)];
  if (group) return group.displayName;
  return slug
    .split('-')
    .map(w => (w.length <= 1 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

// A newly onboarded partner has a live /p/<token> link before any lead is
// tagged to them in Airtable. Serve them an empty dashboard rather than
// "Partner not found", which reads like a broken link.
export function emptyPartnerDetail(slug: string): PartnerDetail {
  return {
    name: partnerDisplayNameForSlug(slug),
    slug,
    leadCount: 0,
    statusBreakdown: {},
    stageBreakdown: {},
    sourceBreakdown: {},
    ownerBreakdown: {},
    leads: [],
    recentLeads: [],
  };
}

// Every lead-sheet record with the fields a partner page needs. Read once and
// pass to buildPartnerDetail to build many partners from one Airtable pass.
export async function fetchPartnerLeadRecords(): Promise<any[]> {
  return fetchAllRecords(
    TABLES.masterView,
    [
      ...Object.values(FIELDS.masterView),
      ...Object.values(STAGE_FIELDS),
    ]
  );
}

export type MoveStage = 'MQL' | 'SQL' | 'Closed Won' | 'Closed Lost';
/** `by`: the Airtable user who made the move, when known (else credit falls back to the lead owner). */
export interface StageMove { stage: MoveStage; date: string; by?: string }

/** "<lead record id>|<partner tag, lowercased>" -> every Stage Log row for that
 *  partner on that lead (one per Slack alert: MQL, SQL, Won, Lost). Empty if the
 *  Stage Log can't be read, so callers fall back to the lead's own dates. */
export type StageEventMap = Map<string, StageMove[]>;

/** The same stage alerted again this long after the last one counts as a new move. */
export const REPEAT_GAP_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

const MOVE_STAGES = new Set<MoveStage>(['MQL', 'SQL', 'Closed Won', 'Closed Lost']);

export async function fetchStageEvents(): Promise<StageEventMap> {
  const map: StageEventMap = new Map();
  try {
    const rows = await fetchAllRecords(TABLES.stageLog, Object.values(STAGE_LOG_FIELDS));
    for (const r of rows) {
      const f = r.fields || {};
      const stage = extractValue(f[STAGE_LOG_FIELDS.stage]) as MoveStage;
      const date = f[STAGE_LOG_FIELDS.date] as string | undefined;
      const partner = (f[STAGE_LOG_FIELDS.partner] as string | undefined) || '';
      const leads = (f[STAGE_LOG_FIELDS.lead] as string[] | undefined) || [];
      if (!date || !partner || !MOVE_STAGES.has(stage)) continue;
      const by = ((f[STAGE_LOG_FIELDS.movedBy] as string | undefined) || '').trim() || undefined;
      for (const leadId of leads) {
        const key = `${leadId}|${normalizePartnerName(partner)}`;
        const list = map.get(key) || [];
        list.push({ stage, date, by });
        map.set(key, list);
      }
    }
  } catch (e) {
    console.warn('[stage-log] could not read stage events:', e instanceof Error ? e.message : e);
  }
  return map;
}

export async function getPartnerDetail(slug: string): Promise<PartnerDetail | null> {
  if (isRemovedPartner(canonicalPartnerSlug(slug))) return null;
  const [records, stageEvents] = await Promise.all([fetchPartnerLeadRecords(), fetchStageEvents()]);
  return buildPartnerDetail(records, slug, stageEvents);
}

/**
 * One partner's leads and counts from already-fetched records. This is the
 * single definition of "a partner's numbers": the internal partner page, the
 * partner's own /p page, the PDF report and the dashboard's Partner Health
 * boxes all go through it, so they can't disagree.
 */
/** Latest Stage Log move per lead, across every partner. */
export function latestMoveByLead(stageEvents?: StageEventMap): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, moves] of stageEvents || []) {
    const leadId = key.split('|')[0];
    for (const m of moves) if (m.date > (out.get(leadId) || '')) out.set(leadId, m.date);
  }
  return out;
}

// When each lead was last really touched: bulk-script stamps ignored, and
// records for the same business sharing the latest touch (see last-touched.ts).
// Worked out once per fetched record set, not once per partner.
const touchCache = new WeakMap<any[], Map<string, GroupTouch>>();
function touchesFor(records: any[], stageEvents?: StageEventMap): Map<string, GroupTouch> {
  let map = touchCache.get(records);
  if (!map) {
    const bulk = bulkWriteSeconds(records.map(r => (r.fields?.[FIELDS.masterView.lastModified] as string) || ''));
    const latest = latestMoveByLead(stageEvents);
    map = groupByBusiness(records.map(r => {
      const f = r.fields || {};
      return {
        id: r.id,
        name: (f[FIELDS.masterView.businessName] as string) || '',
        email: (f[FIELDS.masterView.contactEmail] as string) || '',
        touched: withChase(
          lastTouched(
            (f[FIELDS.masterView.lastModified] as string) || '',
            bulk,
            [latest.get(r.id), f[FIELDS.masterView.date], r.createdTime],
          ),
          f[FIELDS.masterView.lastChased] as string | undefined,
        ),
      };
    }));
    touchCache.set(records, map);
  }
  return map;
}

// ── Who made a move ──
// Stage Log rows written since Dec 2026 carry "Moved by". For older moves we
// use the lead's "<stage> changed by/at" fields: if the column was last
// changed within MOVER_MATCH_MIN of the move, that person made it. Changes
// where BULK_MIN_LEADS or more leads changed in the same second were an
// import or a script, not a person, and credit nobody.
const MOVER_MATCH_MIN = 15;
const BULK_MIN_LEADS = 5;
const CHANGED: Partial<Record<MoveStage, { by: string; at: string }>> = {
  MQL: { by: FIELDS.masterView.mqlChangedBy, at: FIELDS.masterView.mqlChangedAt },
  SQL: { by: FIELDS.masterView.sqlChangedBy, at: FIELDS.masterView.sqlChangedAt },
  'Closed Won': { by: FIELDS.masterView.wonChangedBy, at: FIELDS.masterView.wonChangedAt },
};
const bulkCache = new WeakMap<any[], Set<string>>();
/** "<stage>|<second>" keys where a bulk change happened. */
function bulkSeconds(records: any[]): Set<string> {
  let set = bulkCache.get(records);
  if (!set) {
    const counts = new Map<string, number>();
    for (const r of records) {
      for (const [stage, f] of Object.entries(CHANGED)) {
        const at = (r.fields?.[f!.at] as string | undefined)?.slice(0, 19);
        if (at) counts.set(`${stage}|${at}`, (counts.get(`${stage}|${at}`) || 0) + 1);
      }
    }
    set = new Set(Array.from(counts).filter(([, n]) => n >= BULK_MIN_LEADS).map(([k]) => k));
    bulkCache.set(records, set);
  }
  return set;
}
function moverFor(fields: any, move: StageMove, bulk: Set<string>): string | undefined {
  if (move.by) return move.by;
  const f = CHANGED[move.stage];
  if (!f) return undefined;
  const at = fields[f.at] as string | undefined;
  const who = fields[f.by] as { name?: string; email?: string } | undefined;
  if (!at || !who?.name) return undefined;
  if (bulk.has(`${move.stage}|${at.slice(0, 19)}`)) return undefined;
  const gap = Math.abs(Date.parse(at) - Date.parse(move.date));
  return gap <= MOVER_MATCH_MIN * 60 * 1000 ? who.name : undefined;
}

export function buildPartnerDetail(records: any[], slug: string, stageEvents?: StageEventMap): PartnerDetail | null {

  // Resolve the requested slug to its accepted partner-name slugs. For a
  // standalone partner (no alias group), this is just the slug itself.
  const aliasGroup = PARTNER_ALIAS_GROUPS[canonicalPartnerSlug(slug)];
  const acceptedSlugs = new Set(aliasGroup ? aliasGroup.slugs : [slug]);

  const partnerLeads: Lead[] = [];
  let partnerName: string | null = null;
  const touches = touchesFor(records, stageEvents);
  const bulk = bulkSeconds(records);

  for (const r of records) {
    const fields = r.fields || {};

    // Every spelling of this partner on the lead, and the highest stage any
    // of them is at. Taking only the first spelling found (often the MAL tag)
    // undercounted leads tagged under two spellings — Planday's SQL read as MAL.
    let leadStageForPartner: Stage | null = null;
    const spellings = new Set<string>();
    for (const s of STAGE_ORDER) {
      for (const p of extractMultiValues(fields[STAGE_FIELDS[s]])) {
        if (!acceptedSlugs.has(partnerTagSlug(p))) continue;
        spellings.add(p.trim());
        leadStageForPartner = s; // STAGE_ORDER is ascending, so the last hit is highest
      }
    }
    if (!leadStageForPartner) continue;
    const matchedName = Array.from(spellings)[0];
    if (!partnerName) partnerName = matchedName;

    // Every Stage Log step for this partner on this lead, across spellings,
    // earliest per stage. A lead that went MQL in June and SQL today has two
    // moves, so moving it up counts as activity today.
    // A stage alerted again after a real gap is a new move too: a quiet lead
    // re-sent to the partner (Time Out went SQL for Leat in September and was
    // re-sent as a fresh RFP in November). Repeats inside REPEAT_GAP_DAYS are
    // the same move logged twice (backfill + automation) and are dropped.
    const events: StageMove[] = [];
    for (const sp of spellings) {
      events.push(...(stageEvents?.get(`${r.id}|${normalizePartnerName(sp)}`) || []));
    }
    events.sort((a, b) => a.date.localeCompare(b.date));
    const kept: StageMove[] = [];
    const lastKept = new Map<MoveStage, number>();
    for (const m of events) {
      const ts = Date.parse(m.date);
      const prev = lastKept.get(m.stage);
      if (prev != null && ts - prev < REPEAT_GAP_DAYS * DAY_MS) continue;
      kept.push(m);
      lastKept.set(m.stage, ts);
    }
    // No Stage Log row for the step the lead is at now (e.g. the automation
    // wasn't logging yet): fall back to the lead-level stamp if there is one.
    const sqlStamp = fields[FIELDS.masterView.sqlStamp] as string | undefined;
    const wonStamp = fields[FIELDS.masterView.wonStamp] as string | undefined;
    const atOrPast = (st: Stage) => STAGE_ORDER.indexOf(leadStageForPartner!) >= STAGE_ORDER.indexOf(st);
    if (atOrPast('SQL') && leadStageForPartner !== 'Closed Lost' && !lastKept.has('SQL') && sqlStamp) kept.push({ stage: 'SQL', date: sqlStamp });
    if (leadStageForPartner === 'Closed Won' && !lastKept.has('Closed Won') && wonStamp) kept.push({ stage: 'Closed Won', date: wonStamp });
    const moves: StageMove[] = kept
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(m => ({ ...m, by: moverFor(fields, m, bulk) }));
    // When the partner was first told about the lead (earliest move).
    const mqlDate = moves[0]?.date;

    partnerLeads.push({
      id: r.id,
      businessName: fields[FIELDS.masterView.businessName] || 'Unknown',
      // status now reflects the lead's stage for THIS partner specifically
      status: leadStageForPartner || extractValue(fields[FIELDS.masterView.leadStatus]),
      source: extractValue(fields[FIELDS.masterView.source]),
      owner: extractValue(fields[FIELDS.masterView.leadOwner]),
      stage: leadStageForPartner || extractValue(fields[FIELDS.masterView.stage]),
      // Last real touch: bulk-script stamps ignored, and a newer record for
      // the same business revives this one (see last-touched.ts).
      lastModified: touches.get(r.id)?.touched ?? (fields[FIELDS.masterView.lastModified] || ''),
      alsoAs: touches.get(r.id)?.otherNames ?? [],
      size: fields[FIELDS.masterView.size] || '',
      location: fields[FIELDS.masterView.location] || '',
      // Fall back to Airtable's record-level createdTime when the
      // user-entered Date field is empty (it's a common data-quality gap
      // and otherwise the dashboard would show "N/A" + flag stale wrongly).
      date: fields[FIELDS.masterView.date] || r.createdTime || '',
      mqlDate,
      moves,
      firstName:     (fields[FIELDS.masterView.firstName]     as string | undefined) || '',
      lastName:      (fields[FIELDS.masterView.lastName]      as string | undefined) || '',
      position:      (fields[FIELDS.masterView.position]      as string | undefined) || '',
      contactEmail:  (fields[FIELDS.masterView.contactEmail]  as string | undefined) || '',
      contactNumber: (fields[FIELDS.masterView.contactNumber] as string | undefined) || '',
      totNotes:      (fields[FIELDS.masterView.totNotes]      as string | undefined) || '',
    });
  }

  if (partnerLeads.length === 0) return null;

  const statusBreakdown: Record<string, number> = {};
  const stageBreakdown: Record<string, number> = {};
  const sourceBreakdown: Record<string, number> = {};
  const ownerBreakdown: Record<string, number> = {};

  for (const lead of partnerLeads) {
    statusBreakdown[lead.status] = (statusBreakdown[lead.status] || 0) + 1;
    if (lead.stage !== 'N/A') stageBreakdown[lead.stage] = (stageBreakdown[lead.stage] || 0) + 1;
    if (lead.source !== 'N/A') sourceBreakdown[lead.source] = (sourceBreakdown[lead.source] || 0) + 1;
    if (lead.owner !== 'N/A') ownerBreakdown[lead.owner] = (ownerBreakdown[lead.owner] || 0) + 1;
  }

  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const recentLeads = partnerLeads
    .filter(l => l.lastModified >= ninetyDaysAgo)
    .sort((a, b) => b.lastModified.localeCompare(a.lastModified));

  return {
    // For an alias group, always render the parent's display name even if the
    // first matched lead was tagged with a sub-brand.
    name: aliasGroup?.displayName || partnerName || slug,
    slug,
    leadCount: partnerLeads.length,
    statusBreakdown,
    stageBreakdown,
    sourceBreakdown,
    ownerBreakdown,
    leads: partnerLeads,
    recentLeads,
  };
}

// --- Weekly Spread ---

export interface SpreadEntry {
  id?: string;
  editionTitle: string;
  weekStarting: string;
  summary: string;
  keyHighlights: string;
  linkedinUrl: string;
  author: string;
}

export async function getSpreads(): Promise<SpreadEntry[]> {
  const records = await fetchAllRecords(
    TABLES.weeklySpread,
    Object.values(FIELDS.weeklySpread)
  );

  return records
    .map((r: any) => ({
      id: r.id,
      editionTitle: r.fields?.[FIELDS.weeklySpread.editionTitle] || '',
      weekStarting: r.fields?.[FIELDS.weeklySpread.weekStarting] || '',
      summary: r.fields?.[FIELDS.weeklySpread.summary] || '',
      keyHighlights: r.fields?.[FIELDS.weeklySpread.keyHighlights] || '',
      linkedinUrl: r.fields?.[FIELDS.weeklySpread.linkedinUrl] || '',
      author: r.fields?.[FIELDS.weeklySpread.author] || '',
    }))
    .sort((a, b) => b.weekStarting.localeCompare(a.weekStarting));
}

export async function getLatestSpread(): Promise<SpreadEntry | null> {
  const spreads = await getSpreads();
  return spreads.length > 0 ? spreads[0] : null;
}

export async function writeSpread(entry: Omit<SpreadEntry, 'id'>): Promise<void> {
  const res = await fetch(`${BASE_URL}/${TABLES.weeklySpread}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      records: [
        {
          fields: {
            [FIELDS.weeklySpread.editionTitle]: entry.editionTitle,
            [FIELDS.weeklySpread.weekStarting]: entry.weekStarting,
            [FIELDS.weeklySpread.summary]: entry.summary,
            [FIELDS.weeklySpread.keyHighlights]: entry.keyHighlights,
            [FIELDS.weeklySpread.linkedinUrl]: entry.linkedinUrl,
            [FIELDS.weeklySpread.author]: entry.author,
          },
        },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Failed to write spread: ${res.status} ${await res.text()}`);
  }
}

// --- Marketing Activity ---

export interface MarketingActivity {
  id?: string;
  activityTitle: string;
  activityType: string;
  date: string;
  partnersFeatured: string;
  impressions: number;
  engagements: number;
  clickThroughs: number;
  leadsGenerated: number;
  pipelineValue: number;
  url: string;
  notes: string;
}

export async function getMarketingActivities(): Promise<MarketingActivity[]> {
  // Marketing activity logging has been removed. Return empty array so
  // any callers (reports, analytics, AI context) keep working without it.
  return [];
}

export function getActivitiesForPartner(activities: MarketingActivity[], partnerName: string): MarketingActivity[] {
  const lower = partnerName.trim().toLowerCase();
  return activities.filter(a =>
    a.partnersFeatured.toLowerCase().includes(lower)
  );
}

export async function writeMarketingActivity(entry: Omit<MarketingActivity, 'id'>): Promise<void> {
  const res = await fetch(`${BASE_URL}/${TABLES.marketingActivity}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      records: [
        {
          fields: {
            [FIELDS.marketingActivity.activityTitle]: entry.activityTitle,
            [FIELDS.marketingActivity.activityType]: entry.activityType,
            [FIELDS.marketingActivity.date]: entry.date,
            [FIELDS.marketingActivity.partnersFeatured]: entry.partnersFeatured,
            [FIELDS.marketingActivity.impressions]: entry.impressions,
            [FIELDS.marketingActivity.engagements]: entry.engagements,
            [FIELDS.marketingActivity.clickThroughs]: entry.clickThroughs,
            [FIELDS.marketingActivity.leadsGenerated]: entry.leadsGenerated,
            [FIELDS.marketingActivity.pipelineValue]: entry.pipelineValue,
            [FIELDS.marketingActivity.url]: entry.url,
            [FIELDS.marketingActivity.notes]: entry.notes,
          },
        },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Failed to write activity: ${res.status} ${await res.text()}`);
  }
}
