import type { CitationStyle, SourceItem } from '../types';

function formatAuthorsApa(authors?: string[]): string {
  if (!authors || authors.length === 0) return 'Unknown Author';
  const mapped = authors.slice(0, 7).map((full) => {
    const parts = full.trim().split(/\s+/);
    if (parts.length === 1) return parts[0];
    const last = parts.pop()!;
    const initials = parts.map((p) => `${p[0]?.toUpperCase() || ''}.`).join(' ');
    return `${last}, ${initials}`;
  });
  if (authors.length > 7) return `${mapped.slice(0, 6).join(', ')}, ... ${mapped[6]}`;
  if (mapped.length === 1) return mapped[0];
  if (mapped.length === 2) return `${mapped[0]}, & ${mapped[1]}`;
  return `${mapped.slice(0, -1).join(', ')}, & ${mapped[mapped.length - 1]}`;
}

function formatAuthorsIeee(authors?: string[]): string {
  if (!authors || authors.length === 0) return 'Unknown Author';
  const mapped = authors.slice(0, 6).map((full) => {
    const parts = full.trim().split(/\s+/);
    if (parts.length === 1) return parts[0];
    const last = parts.pop()!;
    const initials = parts.map((p) => `${p[0]?.toUpperCase() || ''}.`).join(' ');
    return `${initials} ${last}`;
  });
  return authors.length > 6 ? `${mapped[0]} et al.` : mapped.join(', ');
}

function formatAuthorsMla(authors?: string[]): string {
  if (!authors || authors.length === 0) return 'Unknown Author';
  const first = authors[0].trim().split(/\s+/);
  const firstFmt = first.length > 1 ? `${first[first.length - 1]}, ${first.slice(0, -1).join(' ')}` : first[0];
  if (authors.length === 1) return firstFmt;
  if (authors.length === 2) return `${firstFmt}, and ${authors[1]}`;
  return `${firstFmt}, et al.`;
}

function formatAuthorsHarvard(authors?: string[]): string {
  if (!authors || authors.length === 0) return 'Unknown Author';
  if (authors.length > 3) {
    const first = authors[0].trim().split(/\s+/);
    const last = first[first.length - 1];
    const init = first.slice(0, -1).map((p) => `${p[0]?.toUpperCase()}.`).join('');
    return `${last}, ${init} et al.`;
  }
  return formatAuthorsApa(authors).replace(', &', ' and');
}

export function formatCitation(source: SourceItem, style: CitationStyle, index = 1): string {
  const year = source.year ? String(source.year) : 'n.d.';
  const venue = source.venue || (source.origin === 'web' ? 'Web Resource' : source.origin);
  const link = source.doi ? `https://doi.org/${source.doi}` : source.url || '';

  if (style === 'APA') {
    const authors = formatAuthorsApa(source.authors);
    return `${authors} (${year}). ${source.title}. ${venue}.${link ? ` ${link}` : ''}`;
  }
  if (style === 'IEEE') {
    const authors = formatAuthorsIeee(source.authors);
    return `[${index}] ${authors}, "${source.title}," ${venue}, ${year}.${source.doi ? ` doi: ${source.doi}.` : link ? ` [Online]. Available: ${link}` : ''}`;
  }
  if (style === 'MLA') {
    const authors = formatAuthorsMla(source.authors);
    return `${authors}. "${source.title}." ${venue}, ${year}.${link ? ` ${link}.` : ''}`;
  }
  // Harvard
  const authors = formatAuthorsHarvard(source.authors);
  return `${authors} (${year}) '${source.title}', ${venue}.${link ? ` Available at: ${link}` : ''}`;
}

export function formatBibtex(source: SourceItem, index = 1): string {
  const firstAuthor = source.authors?.[0]?.split(/\s+/).pop()?.replace(/[^a-zA-Z]/g, '') || 'source';
  const key = `${firstAuthor.toLowerCase()}${source.year || 'nd'}_${index}`;
  const entryType = source.origin === 'arxiv' ? 'misc' : source.venue ? 'article' : 'online';
  const lines = [
    `@${entryType}{${key},`,
    `  title = {${source.title}},`,
    source.authors?.length ? `  author = {${source.authors.join(' and ')}},` : '',
    source.year ? `  year = {${source.year}},` : '',
    source.venue ? `  journal = {${source.venue}},` : '',
    source.doi ? `  doi = {${source.doi}},` : '',
    source.url ? `  url = {${source.url}},` : '',
    `}`,
  ].filter(Boolean);
  return lines.join('\n');
}

export function formatReferencesBlock(sources: SourceItem[], style: CitationStyle): string {
  return sources
    .filter((s) => !s.isDuplicate)
    .map((s, i) => (style === 'IEEE' ? formatCitation(s, style, i + 1) : `${i + 1}. ${formatCitation(s, style, i + 1)}`))
    .join('\n');
}

export function detectDuplicatesInList(sources: SourceItem[]): {
  duplicates: Array<{ primary: SourceItem; duplicate: SourceItem; reason: string }>;
} {
  const byDoi = new Map<string, SourceItem>();
  const byTitle = new Map<string, SourceItem>();
  const byUrl = new Map<string, SourceItem>();
  const duplicates: Array<{ primary: SourceItem; duplicate: SourceItem; reason: string }> = [];

  for (const s of sources) {
    const doi = s.doi?.toLowerCase().trim();
    const title = s.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);
    const url = s.url?.toLowerCase().replace(/\/+$/, '').trim();

    if (doi && byDoi.has(doi)) {
      duplicates.push({ primary: byDoi.get(doi)!, duplicate: s, reason: `Matching DOI (${doi})` });
      continue;
    }
    if (title.length > 14 && byTitle.has(title)) {
      duplicates.push({ primary: byTitle.get(title)!, duplicate: s, reason: 'Normalized title match' });
      continue;
    }
    if (url && byUrl.has(url)) {
      duplicates.push({ primary: byUrl.get(url)!, duplicate: s, reason: 'Matching URL' });
      continue;
    }
    if (doi) byDoi.set(doi, s);
    if (title.length > 14) byTitle.set(title, s);
    if (url) byUrl.set(url, s);
  }
  return { duplicates };
}
