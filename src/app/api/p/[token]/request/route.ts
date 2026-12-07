import { NextResponse } from 'next/server';
import { slugForToken } from '@/lib/partner-auth';
import { partnerDisplayNameForSlug } from '@/lib/airtable';

export const dynamic = 'force-dynamic';

// A request from the Promote package panel (Bite Size, newsletter, a
// question). Sent as an email to the right person at Stacked, with the
// partner's address as reply-to, so it works whether or not the partner's
// computer has an email app set up (a mailto: link silently does nothing
// when it hasn't).

const KINDS: Record<string, { to: string; subject: string }> = {
  bitesize: { to: 'sara@wearestacked.io', subject: 'Bite Size episode request' },
  newsletter: { to: 'sara@wearestacked.io', subject: 'Newsletter feature request' },
  question: { to: 'hello@wearestacked.io', subject: 'Promote package question' },
};

const FROM = process.env.LOGIN_FROM || process.env.DIGEST_FROM || 'Stacked <onboarding@resend.dev>';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function esc(s: string) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const slug = slugForToken(token);
  if (!slug) return NextResponse.json({ error: 'Invalid or expired link' }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const kind = KINDS[String(body.kind || '')];
  const name = String(body.name || '').trim().slice(0, 100);
  const email = String(body.email || '').trim().slice(0, 160);
  const message = String(body.message || '').trim().slice(0, 3000);
  const partnerName = String(body.partnerName || '').trim().slice(0, 100) || partnerDisplayNameForSlug(slug);

  if (!kind) return NextResponse.json({ error: 'Unknown request' }, { status: 400 });
  if (name.length < 2) return NextResponse.json({ error: 'Add your name' }, { status: 400 });
  if (!EMAIL.test(email)) return NextResponse.json({ error: 'Add a valid work email' }, { status: 400 });

  const key = process.env.RESEND_API_KEY;
  if (!key) return NextResponse.json({ error: 'Email is not set up. Contact hello@wearestacked.io.' }, { status: 503 });

  const html = `
    <p><strong>${esc(partnerName)}</strong> (Promote partner) sent a ${esc(kind.subject.toLowerCase())} from their dashboard.</p>
    <p><strong>From:</strong> ${esc(name)} &lt;${esc(email)}&gt;</p>
    ${message ? `<p><strong>Message:</strong><br>${esc(message).replace(/\n/g, '<br>')}</p>` : '<p>No message added.</p>'}
    <p>Reply to this email to answer them directly.</p>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: FROM,
      to: [kind.to],
      reply_to: email,
      subject: `${partnerName}: ${kind.subject}`,
      html,
    }),
  });
  if (!res.ok) {
    console.error('[partner request] resend', res.status, await res.text().catch(() => ''));
    return NextResponse.json({ error: `Couldn't send that. Email ${kind.to} instead.` }, { status: 502 });
  }
  return NextResponse.json({ ok: true, to: kind.to });
}
