/**
 * Centralized official branding configuration for ResearchMind AI.
 * Ordinary workspace users cannot modify these constants at runtime.
 */
export const BRANDING = Object.freeze({
  appName: 'ResearchMind AI',
  shortName: 'ResearchMind',
  projectTitle:
    'Multi-Agent Intelligent Research Operating System Using NLP, RAG and Generative AI',
  tagline: 'Discover. Analyze. Innovate.',
  developerName: 'LOKESH CHANNAMALLU',
  developerCreditPrefix: 'Powered by',
  developerCredit: 'Powered by LOKESH CHANNAMALLU',
  projectCategory:
    'Artificial Intelligence, Natural Language Processing, Multi-Agent Systems and Scientific Research',
  colors: Object.freeze({
    midnightNavy: '#080F20',
    deepBlue: '#102640',
    electricCyan: '#00D9FF',
    neuralViolet: '#8B5CF6',
    metallicSilver: '#C0C8D4',
    pureWhite: '#FFFFFF',
  }),
  assets: Object.freeze({
    faviconSvg: '/favicon.svg',
    faviconIco: '/favicon.ico',
    logoFull: '/branding/logo-full.svg',
    logoMonogram: '/branding/logo-monogram.svg',
    logoMonochrome: '/branding/logo-monochrome.svg',
    icon192: '/pwa-192x192.png',
    icon512: '/pwa-512x512.png',
    appleTouch: '/apple-touch-icon.png',
  }),
  copyrightYear: () => new Date().getFullYear(),
  copyrightLine: () => `© ${new Date().getFullYear()} ResearchMind AI. All rights reserved.`,
});
