import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [folder, output] = process.argv.slice(2);
if (!folder || !output) throw new Error('Podaj katalog ze źródłami oraz plik wynikowy.');
const input = new URL('../Miejscowosci.json', import.meta.url);
const database = JSON.parse(readFileSync(input, 'utf8'));
const languages = JSON.parse(readFileSync(new URL('../Dane/jezyki-nazw.json', import.meta.url), 'utf8'));
const key = name => name.normalize('NFC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
  .replace(/[’‘ʼ]/g, "'").trim().toLowerCase();
const placesById = new Map(database.miejscowosci.filter(p => p.geonames_id).map(p => [String(p.geonames_id), p]));
const read = file => readFileSync(join(folder, file), 'utf8');
const decode = html => html.replace(/&(?:amp|nbsp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, entity => {
  const named = { '&amp;':'&', '&nbsp;':' ', '&lt;':'<', '&gt;':'>', '&quot;':'"', '&apos;':"'" };
  return named[entity] ?? String.fromCodePoint(entity[2] === 'x'
    ? Number.parseInt(entity.slice(3, -1), 16) : Number(entity.slice(2, -1)));
}).trim();

const polish = new Map();
for (const file of readdirSync(folder).filter(name => /^[A-Z]{2}\.txt$/.test(name))) {
  for (const line of read(file).split('\n')) {
    const [, id, language, name, preferred, , colloquial, historical, from, to] = line.trimEnd().split('\t');
    const place = placesById.get(id);
    if (!place || !name || !['pl', 'de', 'csb'].includes(language)) continue;
    const nameKey = key(name);
    if (language === 'pl' && colloquial !== '1' && /\p{Script=Latin}/u.test(name)) {
      const historicalName = historical === '1' || /^\d{4}/.test(to ?? '');
      const date = Number((historicalName ? to || from : from)?.slice(0, 4)) || 0;
      const rank = historicalName ? 10000 + date : 20000 + (preferred === '1' ? 10000 : 0) + date;
      if (!polish.has(place)) polish.set(place, new Map());
      const names = polish.get(place);
      if ((names.get(nameKey)?.rank ?? 0) < rank) names.set(nameKey, { name, rank, date, historicalName });
    }
    if (place.nazwa !== name && !place.inne_nazwy.some(alias => key(alias) === nameKey)) continue;
    const record = (languages[id] ??= {});
    record[nameKey] = [...new Set([...(record[nameKey] ?? []), language])].sort();
  }
}

function isInPoland(place) {
  return place.kraj === 'PL' || /^woj\./i.test(place.lokalizacja);
}

function hasPolishSource(place) {
  const source = place.podstawa_nazwy?.zrodlo ?? '';
  return /^(?:ksng-|wig-sgkp$|sgkp$|wikidata-pl$|geonames-pl(?:-historyczna)?$|zbior-reczny$|https:\/\/pl\.wikisource\.org\/|https:\/\/www\.gov\.pl\/)/.test(source)
    || place.zrodla_atlasowe?.some(row => row.zrodlo === 'ahp-xvi' && key(row.nazwy[0] ?? '') === key(place.nazwa));
}

let named = 0, unverified = 0;
for (const place of database.miejscowosci) {
  const choices = [...(polish.get(place)?.values() ?? [])].sort((a, b) => b.rank - a.rank);
  const current = choices.find(candidate => key(candidate.name) === key(place.nazwa));
  const best = choices[0];
  const established = hasPolishSource(place);
  const codes = languages[place.geonames_id]?.[key(place.nazwa)] ?? [];
  const mainDefinitelyForeign = codes.some(code => ['de', 'csb'].includes(code)) && !codes.includes('pl');
  const newer = best && current && best.date && current.date && best.date > current.date && current.historicalName;
  const shouldChange = best && choices[1]?.rank !== best.rank && key(best.name) !== key(place.nazwa) &&
    (newer && !place.podstawa_nazwy?.zrodlo?.startsWith('ksng-') ||
      !established && !current && (!isInPoland(place) || mainDefinitelyForeign && !place.gmina_prng && !place.prng_id));
  if (shouldChange) {
    place.inne_nazwy = [place.nazwa, ...place.inne_nazwy.filter(alias => key(alias) !== key(best.name))];
    place.nazwa = best.name;
    place.podstawa_nazwy = { nazwa: best.name, zrodlo: best.historicalName ? 'geonames-pl-historyczna' : 'geonames-pl' };
    named++;
  }
  if (!shouldChange && !established && !current &&
    (!isInPoland(place) || mainDefinitelyForeign && !place.gmina_prng && !place.prng_id)) {
    place.brak_polskiej_nazwy = true;
    unverified++;
  } else delete place.brak_polskiej_nazwy;
}

function recordLanguage(place, alias, language, add = false) {
  const label = key(alias);
  if (key(place.nazwa) === label) return false;
  if (!place.inne_nazwy.some(name => key(name) === label)) {
    if (!add) return false;
    place.inne_nazwy.push(alias);
  }
  const record = (place.jezyki_nazw ??= {});
  record[label] = language;
  return true;
}

const governmentLanguages = { kaszubski:'csb', niemiecki:'de' };
const byPolishName = new Map();
for (const place of database.miejscowosci.filter(isInPoland)) {
  const label = key(place.nazwa);
  if (!byPolishName.has(label)) byPolishName.set(label, []);
  byPolishName.get(label).push(place);
}
const shared = [...read('xl/sharedStrings.xml').matchAll(/<si>(.*?)<\/si>/gs)].map(entry =>
  decode([...entry[1].matchAll(/<t(?: [^>]*)?>(.*?)<\/t>/gs)].map(text => text[1]).join('')));
const official = { csb: 0, de: 0 };
for (const row of read('xl/worksheets/sheet1.xml').matchAll(/<row\b[^>]*>(.*?)<\/row>/gs)) {
  const cells = {};
  for (const [, attributes, body] of row[1].matchAll(/<c\b([^>]*?)(?<!\/)>(.*?)<\/c>/gs)) {
    const column = / r="([A-Z]+)/.exec(attributes)?.[1];
    const value = /<v>(.*?)<\/v>/s.exec(body)?.[1];
    if (column && value) cells[column] = attributes.includes('t="s"') ? shared[Number(value)] : value;
  }
  const language = governmentLanguages[key(cells.O ?? '')];
  if (!language || !cells.M || !cells.N) continue;
  const name = key(cells.M.split(',')[0]);
  const gmina = key((cells.F ?? '').replace(/\(gm\.[^)]*\)/gi, '').split(/\r?\n/)[0]);
  const candidates = byPolishName.get(name) ?? [];
  const exactId = candidates.filter(place => cells.C && String(place.prng_id ?? place.gmina_prng?.prng_id) === cells.C);
  const region = candidates.filter(place => key(place.lokalizacja).startsWith('woj. ' + key(cells.D ?? '') + ',')
    && new Set([key(cells.E ?? ''), 'miasto ' + key(cells.E ?? '')]).has(/^woj\.[^,]+,\s*(?:pow\.|powiat)\s+([^,]+)/i.exec(key(place.lokalizacja))?.[1])
    && (!place.gmina || key(place.gmina) === gmina));
  const matches = exactId.length ? exactId : region;
  if (matches.length === 1 && recordLanguage(matches[0], cells.N, language, true)) official[language]++;
}

let german = 0;
for (const row of read('niem.html').matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs)) {
  const cells = [...row[1].matchAll(/<td\b[^>]*>(.*?)<\/td>/gs)];
  if (cells.length !== 4 || !/^Kreis|^Stadtkreis/i.test(cells[1][1])) continue;
  const text = cell => decode(cell.replace(/<[^>]*>/g, ''));
  const alias = text(cells[0][1]);
  const name = text(cells[3][1]);
  const matches = (byPolishName.get(key(name)) ?? []).filter(place => place.inne_nazwy.some(value => key(value) === key(alias)));
  if (matches.length === 1 && recordLanguage(matches[0], alias, 'de')) german++;
}

const lebork = placesById.get('3093739');
for (const alias of ['Lauenburg', 'Lauenburg in Pommern', 'Lewenburg', 'Lawenborg', 'Lawenburg', 'Lauwenburg']) {
  recordLanguage(lebork, alias, 'de', true);
}
for (const alias of ['Lãbórg', 'Lãbórch']) recordLanguage(lebork, alias, 'csb');
for (const alias of ['Łebno', 'Lewino']) recordLanguage(lebork, alias, 'pl');
Object.assign(database.metadane.zrodla, {
  'rejestr-nazw-mniejszosci': { nazwa:'Rejestr gmin, na których obszarze są używane nazwy w języku mniejszości', autor:'MSWiA',
    url:'https://www.gov.pl/web/mniejszosci-narodowe-i-etniczne/rejestr-gmin-na-ktorych-obszarze-sa-uzywane-nazwy-w-jezyku-mniejszosci2' },
  'wykaz-nazw-niemieckich': { nazwa:'Liste deutscher Bezeichnungen polnischer Orte', autor:'Autorzy Wikipedii', licencja:'CC BY-SA 4.0',
    url:'https://de.wikipedia.org/wiki/Liste_deutscher_Bezeichnungen_polnischer_Orte' },
  'lebork-nazwy': { nazwa:'Lębork – nazwy źródłowe', autor:'Centrum Badań nad Dziedzictwem Pokrzyżackim',
    url:'https://baza.zamek.malbork.pl/node/540' }
});
writeFileSync(output, JSON.stringify(database) + '\n');
writeFileSync(new URL('../Dane/jezyki-nazw.json', import.meta.url), JSON.stringify(languages) + '\n');
console.log({ named, unverified, official, german });
