"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import { Globals } from "@react-spring/web";

const SCROLL_LERP = 0.1;
const IDLE_FALLBACK_MS = 1200;
const RENDER_ALL_CLASS = "secoes-renderizadas";

let lenisInstance: Lenis | null = null;

/** Acesso ao Lenis para pausar a rolagem (ex.: menu mobile aberto). */
export function getLenis(): Lenis | null {
  return lenisInstance;
}

/**
 * As seções .cv-auto têm altura estimada (720px) até chegarem perto da tela. Rolando até
 * uma âncora, elas renderizam no caminho, mudam de altura e o destino escapa. Antes de rolar,
 * todas passam a renderizar (classe no <html>) e o layout é recalculado com as alturas reais.
 */
function renderAllSections(): void {
  const root = document.documentElement;
  if (root.classList.contains(RENDER_ALL_CLASS)) return;
  root.classList.add(RENDER_ALL_CLASS);
  void root.offsetHeight;
}

/** Rola até a seção descontando o cabeçalho fixo (scroll-padding-top do <html>, que o Lenis também usa). */
function scrollToSection(target: HTMLElement, isReduced: boolean, isInstant = false): void {
  renderAllSections();
  const lenis = lenisInstance;
  if (lenis && !lenis.isStopped) {
    // O Lenis guarda a altura da página: atualiza depois que as seções ganharam a altura real
    lenis.resize();
    lenis.scrollTo(target, { immediate: isInstant });
    return;
  }
  target.scrollIntoView({ behavior: isReduced || isInstant ? "auto" : "smooth", block: "start" });
}

function sectionFromHash(hash: string): HTMLElement | null {
  if (hash.length < 2) return null;
  return document.getElementById(decodeURIComponent(hash.slice(1)));
}

/** Smooth scroll iniciado no tempo ocioso (fora do caminho da primeira pintura); desligado com reduced-motion. */
export function SmoothScroll(): null {
  useEffect(() => {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Respeita o sistema: desliga todas as molas do react-spring
    Globals.assign({ skipAnimation: prefersReducedMotion });

    // Links para seções da mesma página (menu, faixa da promoção, botões de diagnóstico)
    function handleAnchorClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest("a[href*='#']");
      if (!(link instanceof HTMLAnchorElement)) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin || url.pathname !== window.location.pathname) return;
      const target = sectionFromHash(url.hash);
      if (!target) return;
      event.preventDefault();
      // replaceState (não pushState): não conta como troca de página no GTM/Pixel
      window.history.replaceState(window.history.state, "", url.hash);
      // Espera o menu mobile fechar e devolver a rolagem antes de rolar
      requestAnimationFrame(() => requestAnimationFrame(() => scrollToSection(target, prefersReducedMotion)));
    }
    document.addEventListener("click", handleAnchorClick);

    // Entrada direto numa seção (URLs dos anúncios, ex.: /#investimento): reposiciona com as alturas reais
    const initialTarget = sectionFromHash(window.location.hash);
    if (initialTarget) scrollToSection(initialTarget, prefersReducedMotion, true);

    if (prefersReducedMotion) {
      return () => document.removeEventListener("click", handleAnchorClick);
    }

    let lenis: Lenis | null = null;
    let cancelled = false;
    function start() {
      if (cancelled) return;
      lenis = new Lenis({ autoRaf: true, lerp: SCROLL_LERP });
      lenisInstance = lenis;
    }
    const idle = "requestIdleCallback" in window ? window.requestIdleCallback(start, { timeout: IDLE_FALLBACK_MS }) : null;
    const timer = idle === null ? window.setTimeout(start, IDLE_FALLBACK_MS) : null;

    return () => {
      cancelled = true;
      document.removeEventListener("click", handleAnchorClick);
      if (idle !== null) window.cancelIdleCallback(idle);
      if (timer !== null) window.clearTimeout(timer);
      lenis?.destroy();
      lenisInstance = null;
    };
  }, []);

  return null;
}
