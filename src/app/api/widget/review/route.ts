import { NextResponse } from 'next/server';
import {
  REVIEW_CATEGORIES, alreadyRated, canonicalTool, findPartner, notifySlack, saveRating,
} from '@/lib/score-widget';

export const dynamic = 'force-dynamic';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// POST /api/widget/review — a quick review sent through a partner's widget or
// review link. Scored 0-10 exactly like the Intelligence review and saved as
// one nps_scores row, so it counts towards the Stacked Score the same way.
//
// Only accepted from our own origin: on partner sites the form runs in an
// iframe served from here, so the partner's page can't post or read reviews.
// No CORS headers on purpose.
export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  // On Netlify request.url can carry the function's internal host, so build
  // the list of our own origins from the forwarded host too.
  const fwdHost = request.headers.get('x-forwarded-host') || request.headers.get('host') || '';
  const ownOrigins = new Set(
    [
      new URL(request.url).origin,
      process.env.PUBLIC_BASE_URL?.replace(/\/$/, ''),
      process.env.URL?.replace(/\/$/, ''),
      'https://partners.wearestacked.io',
      'https://approvedreporting.netlify.app',
      fwdHost ? `https://${fwdHost}` : '',
      fwdHost ? `http://${fwdHost}` : '',
    ].filter(Boolean) as string[],
  );
  if (origin && !ownOrigins.has(origin)) {
    return NextResponse.json({ ok: false, error: 'Reviews must be sent from the Stacked review form.' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Bad request' }, { status: 400 });
  }

  const str = (k: string, max: number) => String(body[k] ?? '').trim().slice(0, max);
  const partnerSlug = str('partner', 80);
  const name = str('name', 120);
  const phone = str('phone', 30);
  const phoneDigits = phone.replace(/\D/g, '');
  const email = str('email', 160).toLowerCase();
  const company = str('company', 120);
  const comment = str('comment', 2000);
  const page = /^https?:\/\//.test(str('page', 500)) ? str('page', 500) : '';
  const rawScore = body.score;
  const score = typeof rawScore === 'number' ? rawScore : rawScore === '' || rawScore == null ? NaN : Number(rawScore);
  const optIn = body.opt_in === true;

  // Bots: the hidden "website" field filled in, or sent faster than a person
  // could. Answer as if it worked so they learn nothing.
  const elapsed = Number(body.elapsed);
  if (str('website', 200) || (Number.isFinite(elapsed) && elapsed < 2500)) {
    return NextResponse.json({ ok: true, duplicate: false });
  }

  // The tool: a known one is saved under its canonical name and category,
  // because the SOS groups ratings by vendor name.
  const known = canonicalTool(str('vendor', 120));
  const vendor = known?.name || str('vendor', 120);
  const category = known?.category || (REVIEW_CATEGORIES.includes(str('category', 60)) ? str('category', 60) : '');

  const errors: Record<string, string> = {};
  if (vendor.length < 2) errors.tool = 'Pick the tool you’re rating';
  else if (!category) errors.tool = 'Choose what kind of tool it is';
  if (!(Number.isInteger(score) && score >= 0 && score <= 10)) errors.score = 'Pick a score from 0 to 10';
  if (name.length < 2) errors.name = 'Add your name';
  if (phoneDigits.length < 10 || phoneDigits.length > 15) errors.phone = 'Add your mobile number';
  if (!EMAIL.test(email)) errors.email = 'Add a valid email';
  if (company.length < 2) errors.venue = 'Add your venue or business name';
  if (Object.keys(errors).length) return NextResponse.json({ ok: false, errors }, { status: 400 });

  try {
    const p = await findPartner(partnerSlug);
    if (!p) return NextResponse.json({ ok: false, error: 'This review link isn’t active.' }, { status: 404 });

    // Never from our own partner dashboard (where partners preview the widget).
    if (page) {
      try {
        const u = new URL(page);
        if (ownOrigins.has(u.origin) && !u.pathname.startsWith('/score/')) {
          return NextResponse.json({ ok: false, error: 'Reviews are switched off in this preview.' }, { status: 400 });
        }
      } catch { /* unparseable page: ignore */ }
    }

    // Stacked team tests: saved as test rows that never count anywhere.
    const isTeamTest = email.endsWith('@wearestacked.io');
    if (!isTeamTest && await alreadyRated(vendor, email, phoneDigits)) {
      return NextResponse.json({ ok: true, duplicate: true });
    }

    const review = {
      partnerSlug: p.slug, partnerName: p.name, vendor, category, score, comment,
      name, email, phone, phoneDigits, company, optIn, page,
    };
    const emailDomain = email.split('@')[1] || '';
    const fromPartner = Boolean(p.domain) && (emailDomain === p.domain || emailDomain.endsWith(`.${p.domain}`));
    const summary =
      `*${vendor}* (${category}) scored *${score}/10* by ${name}, ${company}` +
      `${comment ? `\n“${comment.slice(0, 300)}”` : ''}` +
      `\nSent via ${p.name}'s review link · ${email} · ${phone}` +
      `${optIn ? '\nWants the Intelligence reports' : ''}`;

    // Self-review check: someone at the partner's own email domain. Held back,
    // not saved, so it can never move the score. The team decides by hand.
    if (fromPartner) {
      await notifySlack(`:warning: Partner review HELD, not counted (email matches ${p.name}'s domain)\n${summary}`);
      return NextResponse.json({ ok: true, duplicate: false });
    }

    await saveRating(review, isTeamTest);
    await notifySlack(isTeamTest ? `:test_tube: TEST partner review (Stacked email, never counted)\n${summary}` : `New partner review\n${summary}`);
    return NextResponse.json({ ok: true, duplicate: false });
  } catch (e) {
    console.error('[widget/review]', e);
    return NextResponse.json({ ok: false, error: 'Something went wrong. Please try again.' }, { status: 500 });
  }
}
