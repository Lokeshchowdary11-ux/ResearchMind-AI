export interface CitationEntry {
  id: string;
  title: string;
  authors: string[];
  year?: number;
  venue?: string;
  doi?: string;
  url?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  type?: 'journal' | 'conference' | 'preprint' | 'book' | 'web';
}

export type CitationStyle = 'APA' | 'IEEE' | 'MLA' | 'Harvard' | 'Chicago' | 'Vancouver';

function fmtAuthorsAPA(authors: string[]): string {
  if (!authors.length) return 'Unknown Author';
  const norm = authors.map((a) => {
    const parts = a.trim().split(/\s+/);
    if (parts.length === 1) return parts[0];
    const last = parts[parts.length - 1];
    const initials = parts.slice(0, -1).map((p) => `${p[0]?.toUpperCase() ?? ''}.`).join(' ');
    return `${last}, ${initials}`;
  });
  if (norm.length === 1) return norm[0];
  if (norm.length === 2) return `${norm[0]}, & ${norm[1]}`;
  return `${norm.slice(0, -1).join(', ')}, & ${norm[norm.length - 1]}`;
}

function fmtAuthorsIEEE(authors: string[]): string {
  if (!authors.length) return 'Unknown Author';
  const norm = authors.map((a) => {
    const parts = a.trim().split(/\s+/);
    if (parts.length === 1) return parts[0];
    const last = parts[parts.length - 1];
    const initials = parts.slice(0, -1).map((p) => `${p[0]?.toUpperCase() ?? ''}.`).join(' ');
    return `${initials} ${last}`;
  });
  if (norm.length > 6) return `${norm.slice(0, 3).join(', ')}, et al.`;
  if (norm.length === 1) return norm[0];
  if (norm.length === 2) return `${norm[0]} and ${norm[1]}`;
  return `${norm.slice(0, -1).join(', ')}, and ${norm[norm.length - 1]}`;
}

export function formatCitation(entry: CitationEntry, style: CitationStyle, index = 1): string {
  const year = entry.year ? String(entry.year) : 'n.d.';
  const venue = entry.venue ? entry.venue : '';
  const doiPart = entry.doi ? `https://doi.org/${entry.doi.replace(/^https?:\/\/doi\.org\//i, '')}` : entry.url ?? '';
  const volIssue = entry.volume ? `${entry.volume}${entry.issue ? `(${entry.issue})` : ''}` : '';

  switch (style) {
    case 'APA':
      return `${fmtAuthorsAPA(entry.authors)} (${year}). ${entry.title}.${venue ? ` *${venue}*` : ''}${volIssue ? `, ${volIssue}` : ''}${entry.pages ? `, ${entry.pages}` : ''}.${doiPart ? ` ${doiPart}` : ''}`;
    case 'IEEE':
      return `[${index}] ${fmtAuthorsIEEE(entry.authors)}, "${entry.title},"${venue ? ` *${venue}*,` : ''}${entry.volume ? ` vol. ${entry.volume},` : ''}${entry.issue ? ` no. ${entry.issue},` : ''}${entry.pages ? ` pp. ${entry.pages},` : ''} ${year}.${doiPart ? ` [Online]. Available: ${doiPart}` : ''}`;
    case 'MLA': {
      const lead = entry.authors[0] ?? 'Unknown Author';
      const rest = entry.authors.length > 1 ? ', et al.' : '';
      return `${lead}${rest} "${entry.title}."${venue ? ` *${venue}*,` : ''} ${year}.${doiPart ? ` ${doiPart}.` : ''}`;
    }
    case 'Harvard':
      return `${fmtAuthorsAPA(entry.authors)} (${year}) '${entry.title}',${venue ? ` *${venue}*,` : ''}${volIssue ? ` ${volIssue},` : ''}${entry.pages ? ` pp. ${entry.pages}.` : ''}${doiPart ? ` Available at: ${doiPart}.` : ''}`;
    case 'Chicago':
      return `${entry.authors.join(', ') || 'Unknown Author'}. "${entry.title}."${venue ? ` *${venue}*` : ''} (${year})${entry.pages ? `: ${entry.pages}` : ''}.${doiPart ? ` ${doiPart}.` : ''}`;
    case 'Vancouver': {
      const short = entry.authors.slice(0, 6).join(', ') + (entry.authors.length > 6 ? ', et al' : '');
      return `${index}. ${short || 'Unknown Author'}. ${entry.title}.${venue ? ` ${venue}.` : ''} ${year}${entry.volume ? `;${volIssue}` : ''}${entry.pages ? `:${entry.pages}` : ''}.${doiPart ? ` Available from: ${doiPart}` : ''}`;
    }
  }
}

export function toBibTeX(entry: CitationEntry): string {
  const key = `${(entry.authors[0] ?? 'ref').split(/\s+/).pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'ref'}${entry.year ?? ''}`;
  const bibType = entry.type === 'conference' ? 'inproceedings' : entry.type === 'book' ? 'book' : 'article';
  const lines = [
    `@${bibType}{${key},`,
    `  title = {${entry.title}},`,
    `  author = {${entry.authors.join(' and ') || 'Unknown'}},`,
    entry.year ? `  year = {${entry.year}},` : '',
    entry.venue ? `  journal = {${entry.venue}},` : '',
    entry.volume ? `  volume = {${entry.volume}},` : '',
    entry.issue ? `  number = {${entry.issue}},` : '',
    entry.pages ? `  pages = {${entry.pages}},` : '',
    entry.doi ? `  doi = {${entry.doi}},` : '',
    entry.url ? `  url = {${entry.url}},` : '',
    `}`,
  ].filter(Boolean);
  return lines.join('\n');
}

export function toRIS(entry: CitationEntry): string {
  return [
    `TY  - ${entry.type === 'conference' ? 'CONF' : entry.type === 'book' ? 'BOOK' : 'JOUR'}`,
    ...entry.authors.map((a) => `AU  - ${a}`),
    `TI  - ${entry.title}`,
    entry.venue ? `JO  - ${entry.venue}` : '',
    entry.year ? `PY  - ${entry.year}` : '',
    entry.volume ? `VL  - ${entry.volume}` : '',
    entry.issue ? `IS  - ${entry.issue}` : '',
    entry.pages ? `SP  - ${entry.pages}` : '',
    entry.doi ? `DO  - ${entry.doi}` : '',
    entry.url ? `UR  - ${entry.url}` : '',
    `ER  -`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function parseBibTeX(raw: string): CitationEntry[] {
  const entries: CitationEntry[] = [];
  const blocks = raw.split(/@\w+\s*\{/).slice(1);
  for (const block of blocks) {
    const get = (field: string) => {
      const m = block.match(new RegExp(`${field}\\s*=\\s*[{"]?([^}",\\n]+(?:\\s+[^}",\\n]+)*)[}"]?`, 'i'));
      return m ? m[1].trim() : undefined;
    };
    const title = get('title');
    if (!title) continue;
    const authRaw = get('author') ?? '';
    const authors = authRaw ? authRaw.split(/\s+and\s+/i).map((a) => a.trim()).filter(Boolean) : [];
    const yr = get('year');
    entries.push({
      id: `cit_bib_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      authors,
      year: yr && /^\d{4}$/.test(yr) ? Number(yr) : undefined,
      venue: get('journal') || get('booktitle'),
      doi: get('doi'),
      url: get('url'),
      volume: get('volume'),
      issue: get('number'),
      pages: get('pages'),
    });
  }
  return entries;
}
