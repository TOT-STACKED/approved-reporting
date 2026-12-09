import { NextResponse } from 'next/server';
import { CORS, findPartner } from '@/lib/score-widget';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

// GET /api/widget/score?partner=<slug> — what the widget shows.
// Answers { ok: false } for unknown, unpublished or Lite partners, so the
// widget hides itself instead of rendering a broken badge.
export async function GET(request: Request) {
  const slug = new URL(request.url).searchParams.get('partner') || '';
  try {
    const p = await findPartner(slug);
    if (!p) return NextResponse.json({ ok: false }, { status: 404, headers: CORS });
    const { id: _id, domain: _domain, ...partner } = p; // record id and email domain stay server-side
    void _id; void _domain;
    return NextResponse.json(
      { ok: true, partner },
      // Browser-only caching. A shared (CDN) cache here keyed the response on
      // the path alone and served one partner's score for every partner.
      { headers: { ...CORS, 'Cache-Control': 'private, max-age=300', 'Netlify-Vary': 'query=partner' } },
    );
  } catch (e) {
    console.error('[widget/score]', e);
    return NextResponse.json({ ok: false }, { status: 500, headers: CORS });
  }
}
