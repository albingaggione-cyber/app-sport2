import { strFromU8, unzipSync } from 'fflate';

// Lecture minimale d'un fichier Excel (.xlsx) en texte, feuille par feuille, pour le coach.
// Un .xlsx est un zip de fichiers XML : on lit les textes partagés, les feuilles et les formats de date.

const decode = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&');

function texts(xml: string): string {
  // Concatène tous les <t>…</t> (textes enrichis compris)
  return Array.from(xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g))
    .map((m) => decode(m[1]))
    .join('');
}

function colIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '');
  let n = 0;
  for (const c of letters) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

/** Numéro de série Excel → AAAA-MM-JJ (avec l'heure si besoin) */
function excelDate(serial: number): string {
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  const iso = d.toISOString();
  return serial % 1 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

function dateStyles(stylesXml: string | undefined): Set<number> {
  const out = new Set<number>();
  if (!stylesXml) return out;
  const custom = new Map<number, string>();
  for (const m of stylesXml.matchAll(/<numFmt\s+numFmtId="(\d+)"\s+formatCode="([^"]*)"/g)) custom.set(Number(m[1]), decode(m[2]));
  const xfs = stylesXml.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1] ?? '';
  Array.from(xfs.matchAll(/<xf\b[^>]*?numFmtId="(\d+)"/g)).forEach((m, i) => {
    const id = Number(m[1]);
    const code = custom.get(id)?.replace(/"[^"]*"|\[[^\]]*\]/g, '') ?? '';
    if (BUILTIN_DATE_FORMATS.has(id) || /[dy]/i.test(code)) out.add(i);
  });
  return out;
}

export function xlsxToText(bytes: Uint8Array, maxChars = 150_000): string {
  const files = unzipSync(bytes);
  const read = (path: string) => (files[path] ? strFromU8(files[path]) : undefined);
  const shared = Array.from((read('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)).map((m) => texts(m[1]));
  const dates = dateStyles(read('xl/styles.xml'));
  const workbook = read('xl/workbook.xml') ?? '';
  const rels = read('xl/_rels/workbook.xml.rels') ?? '';
  const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
  const target = new Map(
    Array.from(rels.matchAll(/<Relationship\b[^>]*>/g)).map((m) => [attr(m[0], 'Id') ?? '', attr(m[0], 'Target') ?? '']),
  );
  const sheets = Array.from(workbook.matchAll(/<sheet\b[^>]*>/g)).map((m) => {
    const t = (target.get(attr(m[0], 'r:id') ?? '') ?? '').replace(/^\/?xl\//, '');
    return { name: decode(attr(m[0], 'name') ?? ''), path: `xl/${t}` };
  });

  let out = '';
  for (const sheet of sheets) {
    const xml = read(sheet.path);
    if (!xml) continue;
    out += `## Feuille « ${sheet.name} »\n`;
    for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells: string[] = [];
      for (const c of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1];
        const body = c[2] ?? '';
        const ref = attrs.match(/r="([A-Z]+\d+)"/)?.[1];
        const type = attrs.match(/t="([^"]+)"/)?.[1];
        const style = Number(attrs.match(/s="(\d+)"/)?.[1] ?? -1);
        const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        let value = '';
        if (type === 's' && v !== undefined) value = shared[Number(v)] ?? '';
        else if (type === 'inlineStr') value = texts(body);
        else if (type === 'str' || type === 'b' || type === 'e') value = v !== undefined ? decode(v) : '';
        else if (v !== undefined) value = dates.has(style) && !isNaN(Number(v)) ? excelDate(Number(v)) : v;
        const idx = ref ? colIndex(ref) : cells.length;
        cells[idx] = value.replace(/\s+/g, ' ').trim();
      }
      const line = Array.from(cells, (x) => x ?? '').join(' | ').replace(/(\s\|\s)+$/, '');
      if (line.replace(/[\s|]/g, '')) out += line + '\n';
      if (out.length > maxChars) return out.slice(0, maxChars) + '\n[… fichier tronqué]';
    }
    out += '\n';
  }
  return out.trim();
}
