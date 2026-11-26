import { PROMO } from "@/lib/content/home";

// Cada metade da faixa repete a mensagem para cobrir telas largas (a animação anda -50%)
const REPEAT_PER_HALF = 3;

interface PromoStripProps {
  /** Âncora da seção #promocao (muda conforme a página) */
  href: string;
}

function GiftDot() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className="shrink-0">
      <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="7" cy="7" r="1.6" fill="currentColor" />
    </svg>
  );
}

/**
 * Faixa rodando no topo, acima do menu, com a promoção "Comprou, Ganhou!": visível na
 * primeira dobra para quem chega dos anúncios. Leva para a seção #promocao.
 */
export function PromoStrip({ href }: PromoStripProps) {
  const half = Array.from({ length: REPEAT_PER_HALF }, () => PROMO.ticker).flat();
  const items = [...half, ...half];

  return (
    <a
      href={href}
      data-track="click_cta"
      data-cta-id="cta_faixa_promocao"
      data-section="faixa-promocao"
      aria-label={PROMO.tickerLabel}
      className="group block h-(--promo-h) overflow-hidden bg-cyan text-navy-deep"
    >
      <span
        aria-hidden="true"
        className="marquee-track flex h-full w-max items-center text-[13px] font-bold tracking-[0.04em] uppercase group-hover:[animation-play-state:paused] sm:text-sm"
        style={{ animationDuration: "45s" }}
      >
        {items.map((item, index) => (
          <span key={`${item}-${index}`} className="flex items-center gap-4 pr-4 whitespace-nowrap">
            {item}
            <GiftDot />
          </span>
        ))}
      </span>
    </a>
  );
}
