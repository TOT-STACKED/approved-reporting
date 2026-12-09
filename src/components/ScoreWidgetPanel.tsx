'use client';

// The Stacked Score widget, live, on a partner's dashboard: what it looks like
// with their real score, the two lines to paste on their site, and a review
// link to send customers. The widget itself is public/score/widget.js; its
// data comes from /api/widget/*.

import { useEffect, useRef, useState } from 'react';

const ORIGIN = 'https://partners.wearestacked.io';

type Theme = 'light' | 'dark';
type Layout = 'card' | 'compact';

function snippet(slug: string, theme: Theme, layout: Layout) {
  let attrs = `class="stacked-score" data-partner="${slug}"`;
  if (layout !== 'card') attrs += ` data-layout="${layout}"`;
  if (theme !== 'light') attrs += ` data-theme="${theme}"`;
  return `<div ${attrs}></div>\n<script src="${ORIGIN}/score/widget.js" async></script>`;
}

export default function ScoreWidgetPanel({ slug, partnerName }: { slug: string; partnerName: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState<Theme>('light');
  const [layout, setLayout] = useState<Layout>('card');
  const [state, setState] = useState<'loading' | 'ok' | 'hidden'>('loading');
  const [copied, setCopied] = useState('');

  const reviewLink = `${ORIGIN}/score/review.html?partner=${slug}`;
  const code = snippet(slug, theme, layout);

  useEffect(() => {
    const host = stage.current;
    if (!host) return;
    host.innerHTML = '';
    const el = document.createElement('div');
    el.className = 'stacked-score';
    el.setAttribute('data-preview', ''); // partners can't review themselves from here
    el.setAttribute('data-partner', slug);
    if (layout !== 'card') el.setAttribute('data-layout', layout);
    if (theme !== 'light') el.setAttribute('data-theme', theme);
    el.addEventListener('stackedscore:load', (e: Event) => {
      setState((e as CustomEvent).detail?.ok ? 'ok' : 'hidden');
    });
    host.appendChild(el);

    const w = window as unknown as { StackedScore?: { render: (n: Element) => void } };
    if (w.StackedScore) {
      w.StackedScore.render(el);
    } else if (!document.getElementById('stacked-score-js')) {
      const s = document.createElement('script');
      s.id = 'stacked-score-js';
      s.src = '/score/widget.js';
      s.async = true;
      document.body.appendChild(s);
    }
  }, [slug, theme, layout]);

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(''), 2000);
    } catch {
      // Clipboard blocked: the text is on screen to select by hand.
    }
  }

  const pill = (on: boolean) =>
    `px-3 py-1.5 rounded-full text-sm font-medium ${on ? 'bg-brand-green text-brand-cream-soft' : 'bg-white border border-gray-200 text-brand-green hover:bg-gray-50'}`;

  return (
    <section
      id="score-widget"
      aria-labelledby="score-widget-title"
      className="bg-white rounded-xl border border-gray-200 p-5 sm:p-6 mb-6 sm:mb-8"
    >
      <h2 id="score-widget-title" className="font-display text-lg text-brand-green uppercase">
        Your Stacked Score widget
      </h2>
      <p className="text-sm text-gray-500 mt-1 max-w-2xl">
        Put your Stacked Score on your own website, or send customers your review link. They rate {partnerName} from
        0 to 10, the same question every operator answers in a full Intelligence review. Reviews go straight to
        Stacked: you never see who reviewed you or what they wrote, and reviews from your own team don&apos;t count.
      </p>

      <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Widget style">
            <button type="button" className={pill(layout === 'card')} onClick={() => setLayout('card')} aria-pressed={layout === 'card'}>Card</button>
            <button type="button" className={pill(layout === 'compact')} onClick={() => setLayout('compact')} aria-pressed={layout === 'compact'}>Slim bar</button>
            <span className="w-px bg-gray-200 mx-1" aria-hidden="true" />
            <button type="button" className={pill(theme === 'light')} onClick={() => setTheme('light')} aria-pressed={theme === 'light'}>Light</button>
            <button type="button" className={pill(theme === 'dark')} onClick={() => setTheme('dark')} aria-pressed={theme === 'dark'}>Dark</button>
          </div>
          <div className={`rounded-xl p-5 min-h-[200px] flex items-center justify-center ${theme === 'dark' ? 'bg-brand-green' : 'bg-brand-cream-soft'}`}>
            <div ref={stage} className="w-full max-w-sm" />
            {state === 'hidden' && (
              <p className={`text-sm text-center ${theme === 'dark' ? 'text-tile-lavender' : 'text-gray-500'}`}>
                Your widget isn&apos;t showing yet. It appears once your marketplace listing is published on Promote.
                Email hello@wearestacked.io if this looks wrong.
              </p>
            )}
          </div>
        </div>

        <div className="space-y-5">
          <div>
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold text-brand-green">Paste this on your website</p>
              <button type="button" onClick={() => copy(code, 'code')} className="text-sm font-medium text-brand-orange hover:underline">
                {copied === 'code' ? 'Copied' : 'Copy code'}
              </button>
            </div>
            <pre className="mt-2 text-xs bg-brand-cream-soft border border-gray-200 rounded-lg p-3 overflow-x-auto whitespace-pre-wrap break-all font-mono text-brand-green">{code}</pre>
            <p className="text-xs text-gray-500 mt-1">Works on any site: WordPress, Webflow, Framer, Squarespace or your own.</p>
          </div>

          <div>
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold text-brand-green">Review link for your customers</p>
              <button type="button" onClick={() => copy(reviewLink, 'link')} className="text-sm font-medium text-brand-orange hover:underline">
                {copied === 'link' ? 'Copied' : 'Copy link'}
              </button>
            </div>
            <p className="mt-2 text-xs bg-brand-cream-soft border border-gray-200 rounded-lg p-3 font-mono text-brand-green break-all">{reviewLink}</p>
            <p className="text-xs text-gray-500 mt-1">Send it to happy customers or add it to your email signature.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
