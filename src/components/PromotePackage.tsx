// "Your Promote package" — every benefit a Promote partner pays for, each with
// the one thing they can do about it from here. Shown on Promote dashboards
// only. Keep the list in step with the Promote sales page and the Promote
// Partner Benefits section of wearestacked.io/terms.
//
// Benefits the team delivers by hand (badge, Bite Size, newsletter, events)
// open an email to the team with the partner's name already in the subject,
// so a request always arrives saying who it's from.

import { BADGE_FILES } from './PromoteHero';

const CONTACT = 'hello@wearestacked.io';
const MEDIA = 'sara@wearestacked.io'; // Sara runs Bite Size and the newsletter
const SITE = 'https://www.wearestacked.io';

type Link = { label: string; href: string; external?: boolean; download?: boolean };
type Action = (Link & { more?: Link[] }) | { label: string; note: true };

type Benefit = {
  amount: string; // "✓" or a number
  title: string;
  body: string;
  action: Action;
};

function ask(partnerName: string, what: string, to: string = CONTACT): string {
  const subject = `${partnerName}: ${what}`;
  return `mailto:${to}?subject=${encodeURIComponent(subject)}`;
}

function benefits(partnerName: string, slug: string): Benefit[] {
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
      action: { label: 'Book your episode', href: ask(partnerName, 'Bite Size episode', MEDIA) },
    },
    {
      amount: '✓',
      title: 'Newsletter inclusion',
      body: 'At least 1 feature in the Stacked newsletter a year.',
      action: { label: 'Plan your feature', href: ask(partnerName, 'newsletter feature', MEDIA) },
    },
    {
      amount: '4',
      title: 'Stacked events a year',
      body: '1 place at each of 4 Stacked-owned events.',
      action: { label: 'See Stacked events', href: `${SITE}/events`, external: true },
    },
  ];
}

export default function PromotePackage({ partnerName, slug }: { partnerName: string; slug: string }) {
  const list = benefits(partnerName, slug);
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
        <a href={`mailto:${CONTACT}?subject=${encodeURIComponent(`${partnerName}: Promote package`)}`}
           className="text-sm font-medium text-brand-orange hover:underline">
          Questions? Email the team
        </a>
      </div>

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
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
