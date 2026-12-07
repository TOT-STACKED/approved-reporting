// Top of a Promote partner's dashboard. Mirrors the Promote card on
// wearestacked.io/choose-character/for-tech-partners: indigo panel, cream
// Chunko, lavender tag. Chunko is always set in upper case.

export const BADGE_FILES = {
  png: '/badges/stacked-promote-partner-badge.png',
  svg: '/badges/stacked-promote-partner-badge.svg',
  strip: '/badges/stacked-promote-partner-strip.png',
  stripSvg: '/badges/stacked-promote-partner-strip.svg',
};

export default function PromoteHero({ partnerName }: { partnerName: string }) {
  return (
    <section
      aria-labelledby="promote-hero-title"
      className="bg-brand-green text-brand-cream-soft rounded-3xl p-6 sm:p-8 mb-6 sm:mb-8 flex flex-col-reverse sm:flex-row sm:items-center gap-6 sm:gap-10"
    >
      <div className="flex-1 min-w-0">
        <p className="inline-block bg-tile-lavender text-brand-green rounded-full px-3 py-1 font-display uppercase text-xs tracking-wide">
          Stacked partner
        </p>
        <h1 id="promote-hero-title" className="font-display uppercase text-5xl sm:text-6xl leading-none mt-4">
          Promote
        </h1>
        <p className="mt-3 text-base sm:text-lg opacity-90">
          {partnerName}, this is your Promote dashboard: your Stacked Score, what operators say about you,
          and everything your package includes.
        </p>
        <p className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          <a href="#your-package" className="font-semibold text-brand-orange hover:underline">
            See your package →
          </a>
          <a href={BADGE_FILES.png} download className="font-semibold text-tile-lavender hover:underline">
            Download your badge
          </a>
        </p>
      </div>
      <img
        src={BADGE_FILES.png}
        alt="Stacked Promote Partner badge"
        width={160}
        height={160}
        className="w-28 h-28 sm:w-40 sm:h-40 flex-none rounded-[28px] ring-2 ring-tile-lavender/40"
      />
    </section>
  );
}
