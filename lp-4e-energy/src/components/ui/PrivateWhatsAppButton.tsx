"use client";

import { WhatsAppIcon } from "@/components/ui/icons";
import { buildWhatsAppUrl, openWhatsApp } from "@/lib/whatsapp";

interface PrivateWhatsAppButtonProps {
  label: string;
  /** Mensagem com as respostas do formulário (nome, cidade, capital) */
  message: string;
}

/**
 * WhatsApp com dado pessoal na mensagem. É um <button>, e não um link, porque as tags do GTM (clique de
 * saída do GA4, clique automático do Pixel) leem o href: nome e cidade iriam parar nas ferramentas de anúncio.
 * O endereço só é montado no clique.
 *
 * Sem data-cta de propósito: o lead já foi contado em form_complete, que dispara a MESMA conversão do
 * Google Ads que click_whatsapp. Com data-cta, cada lead que usasse este botão contaria duas vezes.
 */
export function PrivateWhatsAppButton({ label, message }: PrivateWhatsAppButtonProps) {
  return (
    <button
      type="button"
      onClick={() => openWhatsApp(buildWhatsAppUrl(message))}
      className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full bg-wa px-6 font-semibold text-navy-deep"
    >
      <WhatsAppIcon className="size-5" />
      {label}
    </button>
  );
}
