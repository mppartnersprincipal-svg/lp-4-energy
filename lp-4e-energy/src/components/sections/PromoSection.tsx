import Image from "next/image";
import { Reveal } from "@/components/motion/Reveal";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { Highlight } from "@/components/ui/SectionHeading";
import { WhatsAppButton } from "@/components/ui/WhatsAppButton";
import { PROMO } from "@/lib/content/home";
import { photo } from "@/lib/images";

const PROMO_PHOTO = photo(PROMO.photo);

/**
 * Promoção "Comprou, Ganhou!" logo depois do hero (segunda dobra), para o tráfego pago.
 * No celular a arte fica entre o título e os passos; no desktop, numa coluna à direita.
 */
export function PromoSection() {
  return (
    <section id="promocao" aria-labelledby="promocao-title" className="section-y cv-auto grao navy-glow relative isolate overflow-hidden bg-navy-deep">
      <div aria-hidden="true" className="telemetry-line absolute inset-x-0 top-0 h-px" />
      <div aria-hidden="true" className="tick-grid absolute -bottom-20 left-[-10%] -z-10 h-[420px] w-[560px] opacity-40" />
      <div className="container-site grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:grid-rows-[auto_auto] lg:gap-x-16 lg:gap-y-8">
        <Reveal className="lg:col-start-1 lg:row-start-1 lg:self-end">
          <Eyebrow onDark>{PROMO.eyebrow}</Eyebrow>
          <h2
            id="promocao-title"
            className="text-display mt-4 text-[clamp(2rem,1.2rem+3.2vw,3.6rem)] leading-[1.04] font-bold text-balance text-white"
          >
            {PROMO.title} <Highlight onDark>{PROMO.titleHighlight}</Highlight>
          </h2>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-pretty text-mist sm:text-lg">{PROMO.description}</p>
        </Reveal>

        <Reveal delay={120} className="mx-auto w-full max-w-[320px] sm:max-w-[360px] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:max-w-none">
          <figure className="relative">
            <div aria-hidden="true" className="absolute -inset-6 -z-10 rounded-[40px] bg-cyan/25 blur-3xl" />
            <div className="relative aspect-[9/16] overflow-hidden rounded-[28px] border border-cyan/40 shadow-[0_30px_80px_-30px_rgb(40_199_242/0.55)]">
              <Image
                src={PROMO_PHOTO.src}
                alt={PROMO.photoAlt}
                fill
                sizes="(min-width: 1024px) 400px, (min-width: 640px) 360px, 320px"
                placeholder="blur"
                blurDataURL={PROMO_PHOTO.blurDataURL}
                className="object-cover"
              />
            </div>
          </figure>
        </Reveal>

        <Reveal delay={200} className="lg:col-start-1 lg:row-start-2 lg:self-start">
          <ol className="grid gap-3">
            {PROMO.steps.map((step, index) => (
              <li key={step} className="flex items-center gap-4 rounded-[20px] border border-white/10 bg-navy-soft/70 px-5 py-4">
                <span className="text-display text-2xl font-bold text-cyan tabular-nums">{String(index + 1).padStart(2, "0")}</span>
                <span className="text-base leading-snug text-white">{step}</span>
              </li>
            ))}
          </ol>
          <div className="mt-8">
            <WhatsAppButton ctaId="cta_whatsapp_promocao" label={PROMO.cta} message={PROMO.ctaMessage} size="lg" />
          </div>
          <p className="mt-5 text-sm leading-relaxed text-mist">{PROMO.notice}</p>
        </Reveal>
      </div>
    </section>
  );
}
