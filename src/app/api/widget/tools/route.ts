import { NextResponse } from 'next/server';
import { reviewTools } from '@/lib/score-widget';

// GET /api/widget/tools — the tools the review form suggests as someone types,
// as [name, category, isPartner] rows. Same list for everyone, so it caches.
export function GET() {
  return NextResponse.json(reviewTools(), {
    headers: { 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' },
  });
}
