import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PrivateWhatsAppButton } from "@/components/ui/PrivateWhatsAppButton";
import { buildLeadMessage } from "@/lib/lead";
import { buildWhatsAppUrl } from "@/lib/whatsapp";

const MESSAGE = buildLeadMessage(
  { name: "Maria Souza", phone: "(62) 99999-0000", city: "Rio Verde", capitalRange: "150k_500k", investorType: "empresa", hasLand: "sim" },
  { utm_source: "google", utm_campaign: "pesquisa-investidor" },
);
const PROPS = { label: "Abrir o WhatsApp", message: MESSAGE };

const click = () => (PrivateWhatsAppButton(PROPS) as ReactElement<{ onClick: () => void }>).props.onClick();

afterEach(() => vi.unstubAllGlobals());

describe("PrivateWhatsAppButton", () => {
  it("não deixa resposta do lead nem endereço do WhatsApp no HTML", () => {
    const html = renderToStaticMarkup(createElement(PrivateWhatsAppButton, PROPS));
    expect(html).toMatch(/^<button type="button"/);
    expect(html).toContain("Abrir o WhatsApp");
    expect(decodeURIComponent(html)).not.toMatch(/Maria|Souza|Rio Verde|R\$|href|wa\.me/);
  });

  it("não leva data-cta: o lead já contou em form_complete, que dispara a mesma conversão", () => {
    expect(renderToStaticMarkup(createElement(PrivateWhatsAppButton, PROPS))).not.toMatch(/data-/);
  });

  it("o clique abre o WhatsApp em nova aba, uma vez, com a mensagem completa", () => {
    const opened = { opener: {} as unknown };
    const open = vi.fn(() => opened);
    const location = { href: "https://site.teste/" };
    vi.stubGlobal("window", { open, location });
    click();
    expect(open.mock.calls).toEqual([[buildWhatsAppUrl(MESSAGE), "_blank"]]);
    expect(opened.opener).toBeNull();
    expect(location.href).toBe("https://site.teste/");
  });

  it("com a nova aba bloqueada, abre na mesma aba para não perder o lead", () => {
    const location = { href: "https://site.teste/" };
    vi.stubGlobal("window", { open: () => null, location });
    click();
    expect(location.href).toBe(buildWhatsAppUrl(MESSAGE));
  });
});
