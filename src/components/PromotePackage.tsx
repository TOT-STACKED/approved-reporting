'use client';

// "Your Promote package" — every benefit a Promote partner pays for, each with
// the one thing they can do about it from here. Shown on Promote dashboards
// only. Keep the list in step with the Promote sales page and the Promote
// Partner Benefits section of wearestacked.io/terms.
//
// Benefits the team delivers by hand (Bite Size, newsletter, questions) open
// a short form here that emails the right person via /api/p/<token>/request.
// These used to be mailto: links, which do nothing at all on a computer with
// no email app set up.


import { useState } from 'react';
import { BADGE_FILES } from './PromoteHero';

const SITE = 'https://www.wearestacked.io';

type Kind = 'bitesize' | 'newsletter' | 'question';
type Link = { label: string; href: string; external?: boolean; download?: boolean };
type Action = (Link & { more?: Link[] }) | { label: string; note: true } | { label: string; request: Kind };

type Benefit = {
  amount: string; // "✓" or a number
  title: string;
  body: string;
  action: Action;
};

function benefits(slug: string): Benefit[] {
  return [
    {
      amount: '✓',
      title: 'Enhanced listing with enquiry capture',
      body: 'Your marketplace listing with logo, description, link and an enquiry form that sends operator enquiries straight to you.',
      action: { label: 'View your listing', href: `${SITE}/partners/${slug}`, external: true },
    },
    {
      amount: '✓',
      title: 'Stacked Promote Partner badge',
      body: 'Use the badge on your website and sales materials.',
      action: {
        label: 'Download badge',
        href: BADGE_FILES.png,
        download: true,
        more: [
          { label: 'SVG', href: BADGE_FILES.svg, download: true },
          { label: 'Wide strip', href: BADGE_FILES.strip, download: true },
          { label: 'Strip SVG', href: BADGE_FILES.stripSvg, download: true },
        ],
      },
    },
    {
      amount: '✓',
      title: 'Stacked Score widget for your website',
      body: 'Shows your Stacked Score with operator reviews built in.',
      action: { label: 'Get your widget', href: '#score-widget' },
    },
    {
      amount: '✓',
      title: 'Promote analytics page',
      body: 'Your full score breakdown, plus a score card your sales team can use.',
      action: { label: 'This page', href: '#' },
    },
    {
      amount: '60',
      title: 'Venues lookups a year',
      body: 'Up to 5 a month. See which UK venues use a product.',
      action: { label: 'Open Venues', href: '/venues' },
    },
    {
      amount: '1',
      title: 'Bite Size demo episode a year',
      body: 'Shared on YouTube, TikTok and LinkedIn.',
      action: { label: 'Book your episode', request: 'bitesize' },
    },
    {
      amount: '✓',
      title: 'Newsletter inclusion',
      body: 'At least 1 feature in the Stacked newsletter a year.',
      action: { label: 'Plan your feature', request: 'newsletter' },
    },
    {
      amount: '4',
      title: 'Stacked events a year',
      body: '1 place at each of 4 Stacked-owned events.',
      action: { label: 'See Stacked events', href: `${SITE}/events`, external: true },
    },
  ];
}

const PROMPTS: Record<Kind, { title: string; placeholder: string; to: string }> = {
  bitesize: { title: 'Book your Bite Size episode', placeholder: 'What would you like to demo, and any dates that suit?', to: 'Sara' },
  newsletter: { title: 'Plan your newsletter feature', placeholder: 'What news or story would you like featured?', to: 'Sara' },
  question: { title: 'Ask the Stacked team', placeholder: 'Your question about your Promote package', to: 'the Stacked team' },
};

function RequestForm({ kind, token, partnerName, onClose }: { kind: Kind; token: string; partnerName: string; onClose: () => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const prompt = PROMPTS[kind];

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/p/${encodeURIComponent(token)}/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, name, email, message, partnerName }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not send that. Try again.');
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send that. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="mt-3 rounded-lg bg-white border border-gray-200 p-3 text-sm" role="status">
        <p className="font-semibold text-brand-green">Sent to {prompt.to}.</p>
        <p className="text-gray-500 mt-0.5">They&apos;ll reply to {email}.</p>
        <button type="button" onClick={onClose} className="mt-2 text-brand-orange font-medium hover:underline">Close</button>
      </div>
    );
  }

  const field = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/30';
  return (
    <form onSubmit={send} className="mt-3 rounded-lg bg-white border border-gray-200 p-3 space-y-2">
      <p className="text-sm font-semibold text-brand-green">{prompt.title}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="text-xs text-gray-500">Your name
          <input className={field} value={name} onChange={e => setName(e.target.value)} required autoComplete="name" />
        </label>
        <label className="text-xs text-gray-500">Work email
          <input className={field} type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" />
        </label>
      </div>
      <label className="block text-xs text-gray-500">Message (optional)
        <textarea className={field} rows={3} value={message} onChange={e => setMessage(e.target.value)} placeholder={prompt.placeholder} />
      </label>
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className="rounded-full bg-brand-orange text-brand-green font-semibold text-sm px-4 py-2 disabled:opacity-60">
          {busy ? 'Sending…' : `Send to ${prompt.to}`}
        </button>
        <button type="button" onClick={onClose} className="text-sm text-gray-500 hover:underline">Cancel</button>
      </div>
    </form>
  );
}

export default function PromotePackage({ partnerName, slug, token }: { partnerName: string; slug: string; token: string }) {
  const list = benefits(slug);
  const [open, setOpen] = useState<Kind | null>(null);
  return (
    <section
      id="your-package"
      aria-labelledby="your-package-title"
      className="bg-white rounded-xl border border-gray-200 p-5 sm:p-6 mb-6 sm:mb-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 mb-4">
        <div>
          <h2 id="your-package-title" className="font-display text-lg text-brand-green uppercase">
            Your Promote package
          </h2>
          <p className="text-sm text-gray-500">Everything in Lite, plus:</p>
        </div>
        <button type="button" onClick={() => setOpen(open === 'question' ? null : 'question')}
           className="text-sm font-medium text-brand-orange hover:underline" aria-expanded={open === 'question'}>
          Questions? Ask the team
        </button>
      </div>
      {open === 'question' && (
        <div className="mb-4"><RequestForm kind="question" token={token} partnerName={partnerName} onClose={() => setOpen(null)} /></div>
      )}

      <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {list.map(b => (
          <li key={b.title} className="flex gap-3 rounded-xl bg-brand-cream-soft border border-gray-200 p-4">
            <span
              className="flex-none w-10 h-10 rounded-xl bg-brand-green text-brand-cream-soft font-bold flex items-center justify-center tabular-nums"
              aria-hidden={b.amount === '✓'}
            >
              {b.amount}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-brand-green leading-snug">{b.title}</p>
              <p className="text-sm text-gray-500 mt-0.5">{b.body}</p>
              <p className="mt-2 text-sm">
                {'note' in b.action ? (
                  <span className="text-gray-400">{b.action.label}</span>
                ) : 'request' in b.action ? (
                  <button
                    type="button"
                    onClick={() => { const k = (b.action as { request: Kind }).request; setOpen(open === k ? null : k); }}
                    aria-expanded={open === b.action.request}
                    className="font-medium text-brand-orange hover:underline"
                  >
                    {b.action.label} →
                  </button>
                ) : (
                  <span className="flex flex-wrap gap-x-3 gap-y-1">
                    {[b.action, ...(b.action.more || [])].map((l, i) => (
                      <a
                        key={l.href}
                        href={l.href}
                        {...(l.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                        {...(l.download ? { download: '' } : {})}
                        className={i === 0 ? 'font-medium text-brand-orange hover:underline' : 'text-gray-500 hover:underline'}
                      >
                        {l.label}{i === 0 ? ' →' : ''}
                      </a>
                    ))}
                  </span>
                )}
              </p>
              {'request' in b.action && open === b.action.request && (
                <RequestForm kind={b.action.request} token={token} partnerName={partnerName} onClose={() => setOpen(null)} />
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
