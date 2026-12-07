import { NextResponse } from 'next/server';
import { CORS, alreadyReviewed, findPartner, notifySlack, saveReview } from '@/lib/score-widget';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

const ROLES = new Set(['Owner or founder', 'GM or ops', 'Head office', 'Frontline team', 'Other']);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// POST /api/widget/review — a quick review from the widget. Saved unapproved;
// it only counts towards the score once the team ticks Approved in Airtable.
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Bad request' }, { status: 400, headers: CORS });
  }

  const str = (k: string, max: number) => String(body[k] ?? '').trim().slice(0, max);
  const partnerSlug = str('partner', 80);
  const venue = str('venue', 120);
  const email = str('email', 160).toLowerCase();
  const review = str('review', 2000);
  const role = ROLES.has(str('role', 40)) ? str('role', 40) : '';
  const page = /^https?:\/\//.test(str('page', 500)) ? str('page', 500) : '';
  const score = Math.round(Number(body.score));

  // Bots: the hidden "website" field filled in, or sent faster than a person
  // could. Answer as if it worked so they learn nothing.
  const elapsed = Number(body.elapsed);
  if (str('website', 200) || (Number.isFinite(elapsed) && elapsed < 2500)) {
    return NextResponse.json({ ok: true, duplicate: false }, { headers: CORS });
  }

  const errors: Record<string, string> = {};
  if (!(score >= 1 && score <= 5)) errors.score = 'Pick a score from 1 to 5';
  if (venue.length < 2) errors.venue = 'Add your venue or business name';
  if (!EMAIL.test(email)) errors.email = 'Add a valid work email';
  if (Object.keys(errors).length) return NextResponse.json({ ok: false, errors }, { status: 400, headers: CORS });

  try {
    const p = await findPartner(partnerSlug);
    if (!p) return NextResponse.json({ ok: false, error: 'This partner can’t take reviews here.' }, { status: 404, headers: CORS });

    if (await alreadyReviewed(p.name, email)) {
      return NextResponse.json({ ok: true, duplicate: true, stackUrl: p.stackUrl }, { headers: CORS });
    }

    await saveReview({ partnerId: p.id, score, review, venue, role, email, page });
    await notifySlack(
      `New widget review for *${p.name}*: ${'★'.repeat(score)}${'☆'.repeat(5 - score)} from ${venue}` +
      `${review ? ` — “${review.slice(0, 200)}”` : ''}\nNeeds approving in Airtable (Reviews, Source = Widget).`,
    );
    return NextResponse.json({ ok: true, duplicate: false, stackUrl: p.stackUrl }, { headers: CORS });
  } catch (e) {
    console.error('[widget/review]', e);
    return NextResponse.json({ ok: false, error: 'Something went wrong. Please try again.' }, { status: 500, headers: CORS });
  }
}
