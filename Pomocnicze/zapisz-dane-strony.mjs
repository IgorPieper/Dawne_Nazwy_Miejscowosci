import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { historicalLocations } from './lokalizacje-historyczne.mjs';

const database = JSON.parse(readFileSync(new URL('../Miejscowosci.json', import.meta.url), 'utf8'));
const languages = JSON.parse(readFileSync(new URL('../Dane/jezyki-nazw.json', import.meta.url), 'utf8'));
const flagImages = JSON.parse(readFileSync(new URL('../Dane/flagi.json', import.meta.url), 'utf8'));
const kashubianFlag = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><path fill="#101010" d="M0 0h24v8H0z"/><path fill="#ffda00" d="M0 8h24v8H0z"/></svg>';
const languageCountries = {
  csb:'CSB', de:'DE', en:'GB', fr:'FR', it:'IT', es:'ES', pt:'PT', nl:'NL', da:'DK', sv:'SE', no:'NO', nn:'NO', fi:'FI',
  cs:'CZ', sk:'SK', uk:'UA', be:'BY', ru:'RU', lt:'LT', lv:'LV', et:'EE', ro:'RO', hu:'HU',
  sl:'SI', hr:'HR', sr:'RS', bg:'BG', mk:'MK', sq:'AL', el:'GR', tr:'TR', hy:'AM', hyw:'AM', ka:'GE',
  he:'IL', ja:'JP', ko:'KR', zh:'CN', is:'IS', bs:'BA', fa:'IR', hi:'IN', id:'ID', vi:'VN', th:'TH'
};
const countryNames = {
  Polska:'PL', Litwa:'LT', Białoruś:'BY', Ukraina:'UA', Łotwa:'LV', Rosja:'RU',
  Czechy:'CZ', Słowacja:'SK', Niemcy:'DE', Estonia:'EE', Mołdawia:'MD'
};
const knownNames = {
  3081368: { breslau:'de' },
  3099434: { danzig:'de', 'freie stadt danzig':'de' },
  593116: { vilnius:'lt', wilna:'de', 'вильнюс':'ru', 'вільнюс':'uk', 'вільня':'be' },
  702550: { lviv:'uk', lemberg:'de', 'львов':'ru', lwiw:'de' },
  756135: { warsaw:'en', warschau:'de' },
  'prng:92627': { wulsch:'de' },
  'prng:122495': { zirpe:'de' }
};
const localLanguages = { LT:'lt', LV:'lv', EE:'et', CZ:'cs', SK:'sk', DE:'de', RU:'ru' };

function nameKey(name) {
  return name.normalize('NFC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[’‘ʼ]/g, "'").trim().toLowerCase();
}

function countryOf(place) {
  if (Object.hasOwn(flagImages, place.kraj)) return place.kraj;
  if (/^woj\./i.test(place.lokalizacja)) return 'PL';
  return countryNames[place.lokalizacja.split(',')[0].trim()] ?? null;
}

function languageOf(place, country, name) {
  const key = nameKey(name);
  const codes = languages[place.geonames_id]?.[key] ?? [];
  const documented = place.jezyki_nazw?.[key];
  if (documented) return documented === 'pl' ? null : documented;
  const corrections = knownNames[place.geonames_id] ?? knownNames['prng:' + (place.prng_id ?? place.gmina_prng?.prng_id)];
  if (Object.hasOwn(corrections ?? {}, key)) return corrections[key];
  if (codes.includes('pl') || codes.includes('szl')) return null;
  if (codes.includes('csb') && codes.every(code => code === 'csb')) return 'csb';
  if (country === 'PL') {
    const plain = value => value.normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l').replace(/[^a-z0-9]/g, '');
    if (plain(key) && plain(key) === plain(nameKey(place.nazwa)) && /\p{Script=Latin}/u.test(key)) return null;
  }
  if (/ß|\b(?:löwen|königs|grün|schön|hohen|freuden|deutsch[ -])|\b(?:bei |in (?:schlesien|pommern|preußen)\b)|(?:dorf|stadt|mühle|kirchen)(?:\b|$)/u.test(key)) return 'de';
  if (codes.includes('de') && codes.every(code => ['de', 'als', 'bar', 'frr', 'ksh', 'lb', 'nds', 'pfl', 'pdc', 'sli'].includes(code))) return 'de';
  if (/\p{Script=Cyrillic}/u.test(key)) {
    if (/[ў]/u.test(key)) return 'be';
    if (/[їєґ]/u.test(key)) return 'uk';
    const eastSlavic = codes.filter(code => ['uk', 'be', 'ru'].includes(code));
    if (eastSlavic.length === 1 && !codes.some(code => ['bg', 'mk', 'sr'].includes(code))) return eastSlavic[0];
  }
  if (/ř/u.test(key) && (codes.includes('cs') || country === 'CZ')) return 'cs';
  if (codes.length === 1 && languageCountries[codes[0]]) return codes[0];
  const local = localLanguages[country];
  if (local && codes.includes(local)) return local;
  return null;
}

const historyRows = [];
const historyIds = new Map();
const usedFlags = new Set();
const places = database.miejscowosci.map(place => {
  const { nazwa, lokalizacja, inne_nazwy, notka, status_miejsca, geonames_id, gmina } = place;
  const status = status_miejsca ? {
    opis: status_miejsca.opis,
    obecnie_czesc: status_miejsca.obecnie_czesc,
    dawniej_samodzielna: status_miejsca.dawniej_samodzielna
  } : null;
  const row = [nazwa, lokalizacja, inne_nazwy ?? [], status?.opis === notka ? '' : notka ?? '', status, geonames_id ?? null];
  const history = historicalLocations(place.lokalizacje_historyczne ?? []).map(label => {
    if (!historyIds.has(label)) {
      historyIds.set(label, historyRows.length);
      historyRows.push(label);
    }
    return historyIds.get(label);
  });
  if (gmina || history.length) row.push(gmina ?? null);
  if (history.length) row.push(history);
  const country = countryOf(place);
  const nameLanguages = [place.brak_polskiej_nazwy ? languageOf(place, country, nazwa) : null,
    ...(inne_nazwy ?? []).map(name => languageOf(place, country, name))];
  if (country) usedFlags.add(country);
  for (const language of nameLanguages) {
    if (language) usedFlags.add(languageCountries[language]);
  }
  if (country || nameLanguages.some(Boolean)) row[8] = country;
  if (nameLanguages.some(Boolean)) row[9] = nameLanguages;
  if (place.brak_polskiej_nazwy) row[10] = true;
  return row;
});

const content = [
  '/* Źródła i licencje: README.md, Miejscowosci.json, Dane/zrodla-geonames.json i Dane/zrodla-historyczne.json.',
  'Wygenerowano przez Pomocnicze/zapisz-dane-strony.mjs. */',
  'globalThis.FLAGI = ' + JSON.stringify(Object.fromEntries(Object.entries({ ...flagImages, CSB: kashubianFlag })
    .filter(([code]) => usedFlags.has(code)).map(([code, svg]) => [code, Buffer.from(svg).toString('base64')]))) + ';',
  'globalThis.PANSTWA_JEZYKOW = ' + JSON.stringify(languageCountries) + ';',
  'globalThis.LOKALIZACJE_HISTORYCZNE = ' + JSON.stringify(historyRows) + ';',
  'globalThis.MIEJSCOWOSCI = ' + JSON.stringify(places) + ';',
  ''
].join('\n');
const version = createHash('sha256').update(content).digest('hex').slice(0, 12);
const page = new URL('../index.html', import.meta.url);
const html = readFileSync(page, 'utf8');
if (!/Dane\/miejscowosci\.js\?v=[a-f0-9]+/.test(html)) throw new Error('Brak odnośnika do danych strony.');
writeFileSync(new URL('../Dane/miejscowosci.js', import.meta.url), content);
writeFileSync(page, html.replace(/Dane\/miejscowosci\.js\?v=[a-f0-9]+/, 'Dane/miejscowosci.js?v=' + version));
