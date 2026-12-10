import { NextResponse, type NextRequest } from 'next/server';
import OpenAI from 'openai';
import { SESSION_COOKIE, isTeamSession } from '@/lib/session';
import { PARTNER_SESSION_COOKIE, slugForToken, verifySessionCookie } from '@/lib/partner-auth';
import { canSeeLeadDetail } from '@/lib/partner-tier';
import { tierForSlug } from '@/lib/partner-package';
import { getPartnerList } from '@/lib/airtable';
import { getAllLeads } from '@/lib/leads';
import { getTechStackEntries, getBusinessSubmissions, getToolUsageStats, getPOSMarketShare, getNpsScores, excludeTestNpsRows, rollupNpsByVendor, matchTermsForPartner } from '@/lib/stackcollect';

// Lazy-init so a missing/misconfigured OPENAI_API_KEY surfaces as a clean
// JSON error from the handler rather than crashing the whole route module on
// import (which Next serves as an opaque HTML 500).
let _openai: OpenAI | null = null;
function getOpenAI(): OpenAI {
  if (!_openai) _openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return _openai;
}

export async function POST(request: NextRequest) {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json({ error: 'AI is not configured' }, { status: 503 });
    }

    const { question, partnerSlug, token } = await request.json();

    if (!question || typeof question !== 'string') {
      return NextResponse.json({ error: 'Question is required' }, { status: 400 });
    }

    // This route is public (the box lives on token-gated partner pages), so
    // it has to establish who's asking rather than trust the slug in the body.
    // A signed-in team member may ask across everything or name any partner.
    // A partner is pinned to the slug their /p/<token> or partner session
    // resolves to — the unscoped, all-partners mode is team-only.
    const teamMember = await isTeamSession(request.cookies.get(SESSION_COOKIE)?.value);
    let requestedSlug: string | null;
    if (teamMember) {
      requestedSlug = typeof partnerSlug === 'string' && partnerSlug ? partnerSlug : null;
    } else {
      requestedSlug =
        (typeof token === 'string' && token ? slugForToken(token) : null) ||
        verifySessionCookie(request.cookies.get(PARTNER_SESSION_COOKIE)?.value)?.slug ||
        null;
      if (!requestedSlug) {
        return NextResponse.json({ error: 'Not authorised' }, { status: 401 });
      }
    }

    // A partner's answers follow their tier, same as /api/p/<token>: Promote
    // gets pipeline counts but not who the leads are. The team sees it all.
    const withLeadDetail = teamMember || canSeeLeadDetail(await tierForSlug(requestedSlug!));

    // Fetch all portal data in parallel (including individual leads + stack data)
    const [partners, allLeadsRaw, stackEntries, businesses, toolUsage, posMarketShare, npsScores] = await Promise.all([
      getPartnerList(),
      getAllLeads(),
      getTechStackEntries(),
      getBusinessSubmissions(),
      getToolUsageStats(),
      getPOSMarketShare(),
      getNpsScores().then(excludeTestNpsRows),
    ]);

    // Resolve partner from slug (if provided) — used to scope answers
    let scopedPartner: { name: string; slug: string } | null = null;
    if (requestedSlug) {
      const found = partners.find(p => p.slug === requestedSlug);
      if (found) scopedPartner = { name: found.name, slug: found.slug };
    }
    // A partner whose slug isn't in the list must not fall through to the
    // unscoped context — that's every partner's pipeline.
    if (!scopedPartner && !teamMember) {
      return NextResponse.json({ error: 'Partner not found' }, { status: 404 });
    }

    // When scoped to a partner, only include leads where that partner appears
    // in any of the stage fields, and tag each lead with its stage for that partner.
    const partnerLower = scopedPartner ? scopedPartner.name.trim().toLowerCase() : '';
    const filteredLeads = scopedPartner
      ? allLeadsRaw
          .filter((l: any) =>
            (l.partners || []).some((p: string) => (p || '').trim().toLowerCase() === partnerLower)
          )
          .map((l: any) => {
            // Highest-stage-wins for this specific partner
            const stages = l.stages || {};
            const ORDER = ['MAL', 'MQL', 'SQL', 'Closed Lost', 'Closed Won'];
            let stageForPartner = '';
            for (const stage of ORDER) {
              const list: string[] = stages[stage] || [];
              if (list.some(p => (p || '').trim().toLowerCase() === partnerLower)) {
                stageForPartner = stage;
              }
            }
            return { ...l, status: stageForPartner || l.status };
          })
      : allLeadsRaw;

    const leads = filteredLeads;

    // Process stack data into submission-level summaries
    const stackSubmissions: Record<string, { created_at: string; tools: { category: string; tool_name: string }[] }> = {};
    for (const e of stackEntries) {
      if (!stackSubmissions[e.submission_id]) {
        stackSubmissions[e.submission_id] = { created_at: e.created_at, tools: [] };
      }
      stackSubmissions[e.submission_id].tools.push({ category: e.category, tool_name: e.tool_name });
    }
    const stackReviews = Object.values(stackSubmissions).sort((a, b) => b.created_at.localeCompare(a.created_at));

    // Top tools from stack
    const toolCounts: Record<string, number> = {};
    const catCounts: Record<string, number> = {};
    for (const e of stackEntries) {
      const key = e.tool_name.toLowerCase().trim();
      toolCounts[key] = (toolCounts[key] || 0) + 1;
      catCounts[e.category] = (catCounts[e.category] || 0) + 1;
    }
    const stackTopTools = Object.entries(toolCounts).sort(([, a], [, b]) => b - a).slice(0, 20).map(([name, count]) => ({ name, count }));
    const stackCategories = Object.entries(catCounts).sort(([, a], [, b]) => b - a).map(([category, count]) => ({ category, count }));

    // Build a concise data summary for the AI
    const allStatuses: Record<string, number> = {};
    partners.forEach(p => {
      Object.entries(p.statusBreakdown).forEach(([status, count]) => {
        allStatuses[status] = (allStatuses[status] || 0) + count;
      });
    });

    // Slim lead representation — keep only fields the AI actually needs.
    // Sort so that, if we have to trim to fit the token budget, we keep the
    // most useful leads: active pipeline stages first, then most recent.
    const STAGE_RANK: Record<string, number> = {
      'Closed Won': 0, SQL: 1, MQL: 2, 'Closed Lost': 3, MAL: 4,
    };
    const slimLeads = leads
      .slice()
      .sort((a: any, b: any) => {
        const ra = STAGE_RANK[a.status] ?? 5;
        const rb = STAGE_RANK[b.status] ?? 5;
        if (ra !== rb) return ra - rb;
        return (b.lastModified || '').localeCompare(a.lastModified || '');
      })
      .map((l: any) => ({
        name: l.businessName,
        status: l.status,
        ...(scopedPartner ? {} : { partners: l.partners }),
        source: l.source,
        location: l.location,
        lastModified: l.lastModified ? l.lastModified.split('T')[0] : '',
      }));

    // NPS — compact per-vendor rollup (one row per vendor, cheap on tokens).
    // When scoped to a partner, only include that partner's vendor(s).
    const allVendorNps = rollupNpsByVendor(npsScores);
    const npsForContext = scopedPartner
      ? (() => {
          const terms = matchTermsForPartner(scopedPartner.name).map(t => t.toLowerCase());
          return allVendorNps.filter(v => {
            const vn = v.vendor.toLowerCase();
            return terms.some(t => vn.includes(t) || t.includes(vn));
          });
        })()
      : allVendorNps;
    const npsScoreVals = npsScores.map(s => s.score);
    const overallPromoters = npsScoreVals.filter(s => s >= 9).length;
    const overallDetractors = npsScoreVals.filter(s => s <= 6).length;
    const overallNps = npsScoreVals.length
      ? Math.round(((overallPromoters - overallDetractors) / npsScoreVals.length) * 100)
      : null;

    // GPT-4o-mini caps at 128k tokens. Keep the data context well under that
    // (the system-prompt wrapper, the question and the response also count).
    // Rough heuristic: ~4 chars per token. Trim the leads array — by far the
    // biggest contributor — until the serialised context fits.
    const MAX_CONTEXT_CHARS = 90_000 * 4; // ~90k tokens of data

    const buildContext = (leadSlice: typeof slimLeads) =>
      JSON.stringify({
        ...(scopedPartner ? {} : {
          partners: partners.map(p => ({
            name: p.name,
            leadCount: p.leadCount,
            statusBreakdown: p.statusBreakdown,
          })),
          overallStatusTotals: allStatuses,
          totalPartners: partners.length,
        }),
        ...(scopedPartner ? {
          scopedPartner: scopedPartner.name,
          partnerLeadCount: leads.length,
        } : {}),
        ...(withLeadDetail ? { leads: leadSlice } : {
          leadsNote: 'Individual lead names are not included on this plan — only pipeline counts. If asked who the leads are, say that lead detail is part of the Approved plan.',
          leadStatusCounts: leads.reduce((acc: Record<string, number>, l: any) => {
            acc[l.status] = (acc[l.status] || 0) + 1;
            return acc;
          }, {}),
        }),
        totalLeads: leads.length,
        ...(withLeadDetail && leadSlice.length < slimLeads.length
          ? { leadsNote: `Showing the ${leadSlice.length} highest-priority leads of ${leads.length} total (trimmed to fit). Counts/totals above still reflect ALL leads.` }
          : {}),
        stackCollect: {
          totalReviews: stackReviews.length,
          totalToolEntries: stackEntries.length,
          topTools: stackTopTools.slice(0, 15),
          categories: stackCategories.slice(0, 15),
        },
        nps: {
          ...(scopedPartner ? {} : { overall: overallNps }),
          totalResponses: scopedPartner
            ? npsForContext.reduce((s, v) => s + v.count, 0)
            : npsScores.length,
          // Per-vendor: nps is -100..100, avg is mean score /10, count is #responses
          byVendor: npsForContext,
        },
        ...(scopedPartner ? {} : {
          recentSubmissions: businesses.slice(0, 50).map((b: any) => ({
            name: b.business_name,
            industry: b.industry,
            location: b.location,
            locations: b.number_of_locations,
            date: b.created_at?.split('T')[0],
          })),
          totalBusinessSubmissions: businesses.length,
        }),
        toolUsageAnalytics: toolUsage.slice(0, 20).map((t: any) => ({
          tool: t.tool_name,
          category: t.category,
          usageCount: t.usage_count,
        })),
        posMarketShare: posMarketShare.map((p: any) => ({
          tool: p.tool_name,
          usageCount: p.usage_count,
          marketShare: p.market_share_percentage,
        })),
      });

    let leadCap = slimLeads.length;
    let dataContext = buildContext(slimLeads);
    while (dataContext.length > MAX_CONTEXT_CHARS && leadCap > 50) {
      leadCap = Math.floor(leadCap * 0.7);
      dataContext = buildContext(slimLeads.slice(0, leadCap));
    }

    const completion = await getOpenAI().chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: scopedPartner
            ? `You are a helpful data assistant for ${scopedPartner.name}, a partner of Stacked (a hospitality tech community).

You answer questions about ${scopedPartner.name}'s leads ONLY — the data below has already been filtered to leads where ${scopedPartner.name} is involved at any pipeline stage. Each lead's "status" is its current stage for ${scopedPartner.name} specifically (MAL, MQL, SQL, Closed Won, or Closed Lost). Do not reveal data about other partners or other partners' specific leads.

Be concise, specific, and use actual numbers from the data. Use bullet points for lists. Keep answers to 2-4 sentences unless a detailed breakdown is needed.

Pipeline stages: MAL → MQL → SQL → Closed Won / Closed Lost.

The data also includes ${scopedPartner.name}'s NPS under "nps": byVendor lists each matching vendor with nps (-100 to 100), avg (mean score out of 10), and count (number of responses). When asked about NPS, quote the nps value and the response count.

Here is ${scopedPartner.name}'s lead data and the marketplace context:
${dataContext}`
            : `You are a helpful data assistant for Stacked, a hospitality tech community. You answer questions about partner performance, leads, marketing activities, and metrics based on the data provided.

Be concise, specific, and use actual numbers from the data. If you list items, use bullet points. Keep answers to 2-4 sentences unless the question requires a detailed breakdown.

The data includes every individual lead/client with their business name, status, partner, source, owner, and location. Use this to answer questions about specific businesses or clients.

Lead statuses in the pipeline: MAL (Marketing Accepted Lead) → MQL → SQL → In Conversation → Opportunity → Live Closed (won) / Lost / nurture

"Partners" are the tech companies (e.g. Lightspeed, Sona, Square). "Leads" are the hospitality businesses/restaurants/clients being referred to those partners.

The data also includes Intelligence review data (the stackCollect key; "Intelligence" is what we now call what used to be StackCollect / tech stack reviews — always use the word "Intelligence" in your answers, never "StackCollect" or "stack review"). Each "review" is a submission from a hospitality venue showing which tech tools they use. The businessSubmissions array contains every venue that submitted a review — with their business name, industry, location, size, and number of locations. You can answer questions about specific venues, the most popular tools, POS market share, categories, and review counts. The toolUsageAnalytics and posMarketShare arrays contain pre-aggregated usage statistics.

The "nps" object holds Net Promoter Score data: "overall" is the blended NPS across all touchpoints, "totalResponses" the response count, and "byVendor" lists each product/vendor with its nps (-100 to 100), avg (mean score out of 10), and count (number of responses). When asked something like "what is <vendor>'s NPS?", find that vendor in nps.byVendor and quote its nps value and response count. If a vendor isn't listed, say there are no NPS responses for it yet.

Here is the current portal data:
${dataContext}`,
        },
        {
          role: 'user',
          content: question,
        },
      ],
      temperature: 0.3,
      max_tokens: 500,
    });

    const answer = completion.choices[0]?.message?.content || 'Sorry, I couldn\'t generate an answer.';

    return NextResponse.json({ answer });
  } catch (error: any) {
    console.error('Ask API error:', error);
    return NextResponse.json({ error: error.message || 'Failed to process question' }, { status: 500 });
  }
}
