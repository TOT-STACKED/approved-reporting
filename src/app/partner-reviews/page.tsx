import { partnerReviewRows } from '@/lib/score-widget';

export const metadata = {
  title: 'Partner reviews - Stacked',
};
export const dynamic = 'force-dynamic';

// Team-only (the proxy gates every page not on its public list). Every review
// that came in through a partner's widget or review link: who sent the link,
// what was rated, and who rated it. Partners never see this.

type Row = Awaited<ReturnType<typeof partnerReviewRows>>[number];

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const meta = (r: Row, k: string) => (r.meta && typeof r.meta[k] === 'string' ? (r.meta[k] as string) : '');

export default async function PartnerReviewsPage() {
  let rows: Row[] = [];
  let failed = false;
  try {
    rows = await partnerReviewRows();
  } catch (e) {
    console.error('[partner-reviews]', e);
    failed = true;
  }

  const byPartner = new Map<string, { name: string; scores: number[]; last: string }>();
  for (const r of rows) {
    const key = meta(r, 'sent_by_partner') || 'unknown';
    const name = meta(r, 'sent_by_partner_name') || key;
    const e = byPartner.get(key) || { name, scores: [], last: r.created_at };
    e.scores.push(r.score);
    if (r.created_at > e.last) e.last = r.created_at;
    byPartner.set(key, e);
  }
  const partners = Array.from(byPartner.values()).sort((a, b) => b.scores.length - a.scores.length);
  const optIns = rows.filter(r => r.meta?.intelligence_reports_opt_in === true);

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-4xl sm:text-6xl tracking-tight leading-[0.95] text-brand-green">Partner reviews</h1>
        <p className="text-gray-500 mt-1 max-w-3xl text-sm">
          Reviews sent in through a partner&apos;s widget or review link. Each one is a 0–10 rating saved alongside
          the Intelligence ratings, so it already counts towards the Stacked Score (average ÷ 2, shown out of 5 at
          the next sync). Reviews from a partner&apos;s own email domain are held back and only posted to Slack.
        </p>
      </div>

      {failed && (
        <p className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Couldn&apos;t load reviews from StackCollect. Try again in a minute.
        </p>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-8">
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs text-gray-500">Reviews</p>
          <p className="font-display text-3xl text-brand-green">{rows.length}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs text-gray-500">Partners sending</p>
          <p className="font-display text-3xl text-brand-green">{partners.length}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4 col-span-2 sm:col-span-1">
          <p className="text-xs text-gray-500">Want the Intelligence reports</p>
          <p className="font-display text-3xl text-brand-green">{optIns.length}</p>
        </div>
      </div>

      <section aria-labelledby="by-partner" className="mb-8">
        <h2 id="by-partner" className="font-display text-xl text-brand-green uppercase mb-3">By partner</h2>
        {partners.length === 0 ? (
          <p className="text-sm text-gray-500">No partner reviews yet.</p>
        ) : (
          <div className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-100">
            {partners.map(p => (
              <div key={p.name} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 p-4">
                <span className="font-semibold text-brand-green min-w-0 flex-1">{p.name}</span>
                <span className="text-sm text-gray-600 whitespace-nowrap">{p.scores.length} {p.scores.length === 1 ? 'review' : 'reviews'}</span>
                <span className="text-sm text-gray-600 whitespace-nowrap">avg {avg(p.scores).toFixed(1)}/10</span>
                <span className="text-xs text-gray-400 whitespace-nowrap">last {fmtDate(p.last)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="all-reviews">
        <h2 id="all-reviews" className="font-display text-xl text-brand-green uppercase mb-3">Every review</h2>
        <div className="space-y-3">
          {rows.map(r => (
            <article key={r.id} className="bg-white rounded-xl border border-gray-200 p-4">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-semibold text-brand-green">{r.vendor}</span>
                {r.category && <span className="text-xs rounded-full bg-brand-cream-soft px-2 py-0.5 text-brand-green">{r.category}</span>}
                <span className="ml-auto font-display text-2xl text-brand-green whitespace-nowrap">{r.score}/10</span>
              </div>
              {r.comment && <p className="mt-2 text-sm text-gray-700">“{r.comment}”</p>}
              <p className="mt-2 text-sm text-gray-600 break-words">
                {r.respondent_name} · {r.company} · {r.respondent_email} · {meta(r, 'phone')}
              </p>
              <p className="mt-1 text-xs text-gray-400">
                {fmtDate(r.created_at)} · via {meta(r, 'sent_by_partner_name') || meta(r, 'sent_by_partner')}
                {r.meta?.intelligence_reports_opt_in === true ? ' · wants the Intelligence reports' : ''}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
