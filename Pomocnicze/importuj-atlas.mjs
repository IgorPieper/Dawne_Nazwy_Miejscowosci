import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [workbook, folder, write] = process.argv.slice(2);
if (!workbook || !folder) throw new Error('Podaj plik XLSX i katalog z danymi źródłowymi.');
const file = new URL('../Miejscowosci.json', import.meta.url);
const database = JSON.parse(readFileSync(file, 'utf8'));
const places = database.miejscowosci;
const sourceInfo = {
  'ahp-xvi': {
    nazwa: 'Tabela zbiorcza miejscowości i warstwa przestrzenna Atlasu historycznego Polski XVI w.',
    autor: 'AHP 2.0, Instytut Historii PAN', licencja: 'CC BY 4.0',
    url: 'https://data.atlasfontium.pl/documents/202/',
    warstwa: 'https://data.atlasfontium.pl/layers/geonode:miejscowosci_20'
  },
  'pastmaps-gaul': {
    nazwa: 'Miejscowości z mapy Gaula/Raczyńskiego i mapy Gilly’ego',
    autor: 'Instytut Historii PAN', licencja: 'CC BY 4.0',
    url: 'https://data.atlasfontium.pl/layers/geonode:miejscowosci_gaul',
    mapa: 'https://atlas.ihpan.edu.pl/pastmaps/'
  },
  'pastmaps-wig': {
    nazwa: 'Indeks miejscowości z map Wojskowego Instytutu Geograficznego',
    autor: 'Instytut Historii PAN i Politechnika Warszawska',
    url: 'https://atlas1918.ihpan.edu.pl/', mapa: 'https://atlas.ihpan.edu.pl/pastmaps/'
  },
  'pastmaps-kdp': {
    nazwa: 'Karta Dawnej Polski Wojciecha Chrzanowskiego, cyfrowy indeks miejscowości',
    autor: 'Instytut Historii PAN', licencja: 'CC BY 4.0',
    url: 'https://atlasfontium.pl/karta-dawnej-polski/', mapa: 'https://atlas.ihpan.edu.pl/pastmaps/'
  }
};
const countries = {
  PL: 'Polska', BY: 'Białoruś', UA: 'Ukraina', LT: 'Litwa', LV: 'Łotwa', RU: 'Rosja',
  CZ: 'Czechy', SK: 'Słowacja', DE: 'Niemcy', EE: 'Estonia', MD: 'Mołdawia'
};
const clean = value => String(value ?? '').normalize('NFC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().replace(/\s+/gu, ' ');
const strict = value => clean(value).toLowerCase().replace(/\p{Pd}/gu, '-');
const comparable = value => strict(value).normalize('NFD')
  .replace(/(\p{Script=Latin})\p{M}+/gu, '$1').replace(/ł/g, 'l').replace(/[ .-]+/g, '');
const prngKey = value => String(value ?? '').trim().replace(/^0+(?=\d)/, '');
const pointOf = entry => entry.wspolrzedne ? [entry.wspolrzedne.dlugosc, entry.wspolrzedne.szerokosc] : null;
const coordinates = ([dlugosc, szerokosc]) => ({ szerokosc, dlugosc });
const km = (a, b) => 111.32 * Math.hypot((a[0] - b[0]) * Math.cos(a[1] * Math.PI / 180), a[1] - b[1]);
const namesFor = entry => [entry.nazwa, ...entry.inne_nazwy];
const geojson = name => JSON.parse(readFileSync(join(folder, name + '.geojson'), 'utf8')).features;
const point = item => item.geometry?.type === 'Point' ? item.geometry.coordinates.slice(0, 2) : null;

function addIndex(index, value, item) {
  if (!value) return;
  if (!index.has(value)) index.set(value, new Set());
  index.get(value).add(item);
}

function decodeXml(value) {
  const special = { amp: '&', lt: '<', gt: '>', apos: "'", quot: '"' };
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|apos|quot);/gi, (_, entity) =>
    entity[0] === '#' ? String.fromCodePoint(entity[1] === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1))) : special[entity]);
}

function readWorkbook(path) {
  const member = name => execFileSync('tar.exe', ['-xOf', path, name], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const shared = [...member('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(([, item]) =>
    [...item.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(([, text]) => decodeXml(text)).join(''));
  const matrix = [...member('xl/worksheets/sheet1.xml').matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map(([, row]) =>
    Object.fromEntries([...row.matchAll(/<c\s+r="([A-Z]+)\d+"([^>]*)>\s*<v>([^<]*)<\/v>\s*<\/c>/g)].map(([, column, attributes, value]) =>
      [column, /\bt="s"/.test(attributes) ? shared[Number(value)] : decodeXml(value)])));
  const [header, ...rows] = matrix;
  if (!header || header.A !== 'id_miejscowosci' || header.E !== 'nazwa_16w') throw new Error('Nieoczekiwany układ tabeli AHP.');
  return rows.map(row => Object.fromEntries(Object.entries(row).map(([column, value]) => [header[column], value])));
}

function validName(value) {
  const name = clean(value);
  return /^[\p{L}][\p{L}\p{M} .’'\p{Pd}0-9]{1,100}$/u.test(name) &&
    !/^(?:null|brak|nieznan\p{L}*|bez nazwy|zob\.|por\.|patrz|nie ustalono|wieś|miasto|osada|kolonia)$/iu.test(name)
    ? name : '';
}
function listNames(value) {
  return String(value ?? '').split(/[,;|\/]/).map(validName).filter(Boolean);
}
function distinct(values) {
  const found = new Set();
  return values.filter(value => {
    const key = comparable(value);
    if (!key || found.has(key)) return false;
    found.add(key);
    return true;
  });
}

function readPRNG() {
  const dbf = readFileSync(join(folder, 'PRNG_MIEJSCOWOSCI_SHP.dbf'));
  const header = dbf.readUInt16LE(8), size = dbf.readUInt16LE(10), columns = {};
  for (let i = 32, offset = 1; i < header - 1; i += 32) {
    const column = dbf.toString('ascii', i, i + 11).split('\0')[0];
    columns[column] = [offset, dbf[i + 16]];
    offset += dbf[i + 16];
  }
  const byId = new Map(), byName = new Map();
  for (let i = 0, count = dbf.readUInt32LE(4); i < count; i++) {
    const row = header + i * size;
    if (dbf[row] !== 32) continue;
    const field = name => {
      const [offset, length] = columns[name];
      return dbf.toString('utf8', row + offset, row + offset + length).trim();
    };
    const position = field('wspGeograf').match(/(\d+)°(\d+)'([\d.]+)"\s+(\d+)°(\d+)'([\d.]+)"/);
    if (!position) continue;
    const degrees = (d, m, s) => Number(d) + Number(m) / 60 + Number(s) / 3600;
    const place = {
      id: prngKey(field('idPRNG')), name: field('nazwaGlown'), country: 'PL',
      position: [degrees(...position.slice(4, 7)), degrees(...position.slice(1, 4))],
      province: field('wojewodz'), county: field('powiat'), teryt: field('idGminy'),
      municipality: field('gmina').replace(/\s*-\s*gmina (?:miejsko-wiejska|miejska|wiejska)$/i, ''),
      status: field('statusNazw'), type: field('rodzaj')
    };
    if (!place.id || !place.name || !place.province) continue;
    place.location = ['woj. ' + place.province, place.county && 'pow. ' + place.county].filter(Boolean).join(', ');
    byId.set(place.id, place);
    if (place.status === 'urzędowa') addIndex(byName, strict(place.name), place);
  }
  return { byId, byName };
}
const prng = readPRNG();

function readGeoNames() {
  const adminNames = file => new Map(readFileSync(join(folder, file), 'utf8').trim().split(/\r?\n/)
    .map(line => line.split('\t').slice(0, 2)));
  const regions = adminNames('admin1CodesASCII.txt');
  const counties = adminNames('admin2Codes.txt');
  const byId = new Map(), byName = new Map();
  for (const country of Object.keys(countries)) {
    const txt = readFileSync(join(folder, country + '.txt'), 'utf8');
    for (const line of txt.split(/\r?\n/)) {
      const [id, name, ascii, alt, lat, lon, category, type, , , region, county] = line.split('\t');
      if (category !== 'P' || /^PPL(?:X|Q|H|W|CH|F)$/.test(type)) continue;
      const position = [Number(lon), Number(lat)];
      if (position[0] < 14 || position[0] > 34 || position[1] < 47 || position[1] > 59.5) continue;
      const regionCode = country + '.' + region;
      const location = [...new Set([countries[country], regions.get(regionCode), counties.get(regionCode + '.' + county)].filter(Boolean))].join(', ');
      const place = { id, name, country, type, position, location };
      byId.set(id, place);
      for (const label of new Set([name, ascii, ...alt.split(',')].map(strict))) addIndex(byName, label, place);
    }
  }
  return { byId, byName };
}
const geonames = readGeoNames();

function nearest(items, position, readPoint, limit, margin) {
  if (!position) return null;
  const ranked = [...items].map(item => [item, readPoint(item)]).filter(([, p]) => p)
    .map(([item, p]) => [item, km(position, p)]).sort((a, b) => a[1] - b[1]);
  if (!ranked.length || ranked[0][1] > limit || (ranked[1] && ranked[1][1] - ranked[0][1] < margin)) return null;
  return ranked[0][0];
}

const index = { byName: new Map(), byPrng: new Map(), byGeonames: new Map(), bySource: new Map() };
const baseCount = places.length;
const oldPlaces = new Set(places);
const updated = new Set();
const counters = {};
function indexEntry(entry) {
  for (const name of namesFor(entry)) addIndex(index.byName, comparable(name), entry);
  addIndex(index.byPrng, prngKey(entry.prng_id ?? entry.gmina_prng?.prng_id), entry);
  addIndex(index.byGeonames, entry.geonames_id && String(entry.geonames_id), entry);
  for (const item of entry.zrodla_atlasowe ?? []) addIndex(index.bySource, item.zrodlo + ':' + item.id, entry);
}
places.forEach(indexEntry);

function currentAdmin(entry) {
  const [, voivodeship, county] = /^woj\.\s*([^,]+)(?:,\s*(?:pow\.|powiat)\s+(?:miasto\s+)?([^,]+))?/i.exec(entry.lokalizacja) ?? [];
  return { voivodeship, county };
}

function attach(candidate) {
  const { source, id, history, alternativeNames, registered, geo, historicPosition, historicName, allowHistoricOnly } = candidate;
  const counter = counters[source] ??= { added: 0, enriched: 0, aliases: 0, single: 0, ambiguous: 0, unverified: 0 };
  const names = distinct((alternativeNames ?? []).map(validName).filter(Boolean));
  const modernName = registered?.name ?? geo?.name;
  const position = registered?.position ?? geo?.position ?? historicPosition;
  const anchorKeys = new Set([modernName, ...(candidate.matchNames ?? names)].map(comparable).filter(Boolean));
  const possible = new Set([...anchorKeys].flatMap(key => [...(index.byName.get(key) ?? [])]));
  const country = registered?.country ?? geo?.country;
  const compatible = [...possible].filter(entry => {
    const knownCountry = entry.kraj ?? (/^woj\./i.test(entry.lokalizacja) ? 'PL' : null);
    return !country || !knownCountry || knownCountry === country;
  });
  const keyed = new Set([
    ...(index.bySource.get(source + ':' + id) ?? []),
    ...(registered ? index.byPrng.get(registered.id) ?? [] : []),
    ...(geo ? index.byGeonames.get(geo.id) ?? [] : [])
  ]);
  if (keyed.size > 1) { counter.ambiguous++; return; }

  let entry = keyed.values().next().value ?? nearest(compatible, position, pointOf, registered ? 1.8 : 1.35, 0.30);
  const near = compatible.some(entry => position && pointOf(entry) && km(position, pointOf(entry)) <= 2.75);
  const noCoordinates = compatible.filter(entry => !pointOf(entry));
  if (!entry && registered) {
    const inCounty = noCoordinates.filter(entry => {
      const { voivodeship, county } = currentAdmin(entry);
      return strict(entry.nazwa) === strict(registered.name) && strict(voivodeship) === strict(registered.province) &&
        county && strict(county) === strict(registered.county) && (!entry.gmina || strict(entry.gmina) === strict(registered.municipality));
    });
    const officialNames = [...(prng.byName.get(strict(registered.name)) ?? [])]
      .filter(place => strict(place.county) === strict(registered.county) && strict(place.province) === strict(registered.province));
    if (inCounty.length === 1 && officialNames.length <= 1 && !near) entry = inCounty[0];
  }
  if (entry && registered) {
    const id = prngKey(entry.prng_id ?? entry.gmina_prng?.prng_id);
    if (id && id !== registered.id) { counter.ambiguous++; return; }
  }
  if (entry && geo && entry.geonames_id && String(entry.geonames_id) !== geo.id) {
    counter.ambiguous++;
    return;
  }

  if (!entry) {
    if (distinct([modernName ?? historicName, ...names].filter(Boolean)).length < 2) { counter.single++; return; }
    if (near || noCoordinates.some(other => {
      if (!registered) return true;
      const area = currentAdmin(other);
      return (!area.voivodeship || strict(area.voivodeship) === strict(registered.province))
        && (!area.county || strict(area.county) === strict(registered.county));
    })) { counter.ambiguous++; return; }
    if (!modernName && (!allowHistoricOnly || possible.size || !history?.powiat || !history?.wojewodztwo)) {
      counter.unverified++;
      return;
    }
    const name = modernName ?? historicName;
    if (!name) { counter.unverified++; return; }
    entry = {
      nazwa: name,
      lokalizacja: registered?.location ?? geo?.location ?? ('Dawna lokalizacja, woj. ' + history.wojewodztwo + ', pow. ' + history.powiat),
      inne_nazwy: []
    };
    if (country) entry.kraj = country;
    if (position) entry.wspolrzedne = coordinates(position);
    if (geo) {
      entry.geonames_id = Number(geo.id);
      entry.typ = geo.type;
    }
    if (registered?.municipality) {
      entry.gmina = registered.municipality;
      entry.gmina_prng = { teryt: registered.teryt, prng_id: registered.id };
    }
    places.push(entry);
    counter.added++;
  }

  const existingNames = new Set(namesFor(entry).map(comparable));
  const additions = distinct([...names, modernName].filter(Boolean)).filter(name => !existingNames.has(comparable(name)));
  if (!entry.inne_nazwy.length && !additions.length) throw new Error('Wpis bez wariantów: ' + entry.nazwa);
  entry.inne_nazwy.push(...additions);
  counter.aliases += additions.length;
  if (registered && !entry.prng_id) entry.prng_id = registered.id;
  if (registered?.municipality && !entry.gmina && !/,\s*gm(?:ina|\.)\s+/i.test(entry.lokalizacja)) {
    entry.gmina = registered.municipality;
    entry.gmina_prng = { teryt: registered.teryt, prng_id: registered.id };
  }

  const sources = entry.zrodla_atlasowe ??= [];
  const previous = sources.find(item => item.zrodlo === source && item.id === id);
  if (!previous) sources.push({
    zrodlo: source, id, ...(candidate.sourceRecord ? { odnosnik: candidate.sourceRecord } : {}),
    nazwy: names
  });
  const rows = entry.lokalizacje_historyczne ?? [];
  const addedHistory = history && !rows.some(row => Object.entries(history).every(([key, value]) => row[key] === value));
  if (addedHistory) (entry.lokalizacje_historyczne ??= []).push(history);
  if (oldPlaces.has(entry) && (additions.length || addedHistory || !previous)) {
    counter.enriched++;
    updated.add(entry);
  }
  indexEntry(entry);
}

const ahpLayer = new Map(geojson('ahp').map(feature => [feature.properties.id_miejscowosci, feature]));
const seenAHP = new Set();
function importAHP(row, feature) {
  const fields = { ...feature?.properties, ...row };
  const id = clean(fields.id_miejscowosci);
  if (!id || seenAHP.has(id) || strict(fields.klasa_obiektow) !== 'miejscowość' || /do usunięcia/i.test(fields.rodzaj_lokalizacji)) return;
  seenAHP.add(id);
  const source = 'ahp-xvi';
  const position = fields.lon && fields.lat ? [Number(fields.lon), Number(fields.lat)] : feature && point(feature);
  const historicName = validName(fields.nazwa_16w);
  const names = distinct([historicName, ...listNames(fields.nazwa_odmianki), ...listNames(fields.nazwa_slownikowa)].filter(Boolean));
  const modern = validName(fields.nazwa_wspolczesna);
  const region = validName(fields.woj_p), county = validName(fields.powiat_p), parish = validName(fields.parafia);
  const history = (region || county || parish) ? {
    okres: 'II połowa XVI w.', ...(region ? { wojewodztwo: region } : {}),
    ...(county ? { powiat: county } : {}), ...(parish ? { inna_jednostka: 'parafia ' + parish } : {}),
    zrodlo: source
  } : null;
  let registered = prng.byId.get(prngKey(fields.prng));
  const unreliable = /nieznana|wiązana|przybliżona/i.test(fields.rodzaj_lokalizacji);
  if (registered && ((position && km(position, registered.position) > 2.5) || (unreliable && !position))) registered = null;
  if (!registered && modern && position && !unreliable) {
    registered = nearest(prng.byName.get(strict(modern)) ?? [], position, place => place.position, 0.9, 0.3);
  }
  const geo = !registered && modern && position && !unreliable
    ? nearest(geonames.byName.get(strict(modern)) ?? [], position, place => place.position, 0.85, 0.35)
    : null;
  const modernNames = modern && !/\b(?:część|okolice|zaginion)/iu.test(modern) ? [modern] : [];
  attach({
    source, id, history, alternativeNames: names, matchNames: [...names, ...modernNames],
    registered, geo, historicPosition: unreliable ? null : position, historicName,
    allowHistoricOnly: !fields.nazwa_wspolczesna && !fields.prng && names.length > 1,
    sourceRecord: /^20\.500\.12973\/\d+$/.test(fields.wikihum) ? 'https://hdl.handle.net/' + fields.wikihum : ''
  });
}
const workbookRows = readWorkbook(workbook);
for (const row of workbookRows) importAHP(row, ahpLayer.get(row.id_miejscowosci));
for (const feature of ahpLayer.values()) importAHP(feature.properties, feature);

for (const feature of geojson('gaul')) {
  const p = feature.properties;
  const name = validName(p.NAME_pl);
  if (!name || /niepewn|niepełn|wytart/i.test(p.VARIA_pl) || strict(p.class_en) !== 'settlement' || !point(feature)) continue;
  const registered = prng.byId.get(prngKey(p.id_prng));
  if (!registered || registered.status !== 'urzędowa' || strict(registered.name) !== strict(p.name_PRNG) ||
    km(point(feature), registered.position) > 2.5) continue;
  attach({ source: 'pastmaps-gaul', id: String(p.OBJECTID), alternativeNames: [name], registered });
}

const wigCounties = new Map(geojson('wig-powiaty').map(({ properties: p }) => [p.teryt_h_s, p]));
for (const feature of geojson('wig')) {
  const p = feature.properties, position = point(feature);
  const name = validName(p.nazwa_glowna), modern = validName(p.name);
  if (!position || !name || !modern || !p.wig_id || comparable(name) === comparable(modern)) continue;
  const registered = nearest(prng.byName.get(strict(modern)) ?? [], position, place => place.position, 0.95, 0.45);
  const geo = registered ? null : nearest(geonames.byName.get(strict(modern)) ?? [], position, place => place.position, 1.15, 0.45);
  if (!registered && !geo) continue;
  const county = wigCounties.get(p.teryth_powiat1900);
  const history = county?.nazwa_pow ? {
    okres: '1900', powiat: county.nazwa_pow,
    ...(county.wojewodztw ? { inna_jednostka: county.wojewodztw } : {}), zrodlo: 'pastmaps-wig'
  } : null;
  attach({ source: 'pastmaps-wig', id: String(p.wig_id), alternativeNames: [name, modern], registered, geo, history });
}

// GeoNames przypisał nazwy dwóch miejscowości z gminy Śmigiel do jednego punktu.
const joined = places.findIndex(place => place.geonames_id === 13405486 && place.nazwa === 'Wulsch' &&
  place.inne_nazwy.length === 1 && place.inne_nazwy[0] === 'Zirpe');
const olszewo = places.find(place => place.prng_id === '92627' && place.inne_nazwy.includes('Wulsch'));
const sierpowo = places.find(place => place.prng_id === '122495' && place.inne_nazwy.includes('Zirpe'));
if (joined >= 0 && olszewo && sierpowo) {
  places.splice(joined, 1);
  database.metadane.korekty_atlasowe = [{
    geonames_id: 13405486,
    rozpoznane_miejsca: [
      { nazwa: 'Olszewo', prng_id: olszewo.prng_id, dawna_nazwa: 'Wulsch', zrodlo: 'https://rcin.org.pl/Content/242233/NMPol_8_O_Pn.pdf#page=100' },
      { nazwa: 'Sierpowo', prng_id: sierpowo.prng_id, dawna_nazwa: 'Zirpe', zrodlo: 'https://rcin.org.pl/igipz/Content/53946/PDF/WA51_23107_PTG802-r1841_Opisanie-woj-poznans.pdf#page=173' }
    ]
  }];
}

for (const feature of geojson('kdp')) {
  const p = feature.properties, position = point(feature);
  const geo = geonames.byId.get(String(p.geonames_id));
  if (!geo || !position || km(position, geo.position) > 12) continue;
  const names = distinct([validName(p.transcription), validName(p.transliteration)].filter(Boolean));
  if (!names.length) continue;
  const registered = geo.country === 'PL' ? nearest(prng.byName.get(strict(geo.name)) ?? [], geo.position, place => place.position, 1.25, 0.35) : null;
  attach({ source: 'pastmaps-kdp', id: String(p.id), alternativeNames: names, registered, geo });
}

// Nowe punkty z późniejszych map mogą potwierdzić miejscowości z tabeli XVI wieku.
seenAHP.clear();
for (const row of workbookRows) {
  if (!index.bySource.has('ahp-xvi:' + row.id_miejscowosci)) importAHP(row, ahpLayer.get(row.id_miejscowosci));
}
for (const feature of ahpLayer.values()) {
  if (!index.bySource.has('ahp-xvi:' + feature.properties.id_miejscowosci)) importAHP(feature.properties, feature);
}

for (const source of Object.keys(counters)) database.metadane.zrodla[source] = sourceInfo[source];
const collator = new Intl.Collator('pl');
places.sort((a, b) => collator.compare(a.nazwa, b.nazwa) || collator.compare(a.lokalizacja, b.lokalizacja));
const added = places.filter(place => !oldPlaces.has(place));
console.log(JSON.stringify({ counters, before: baseCount, after: places.length, updated: updated.size,
  countries: added.reduce((counts, place) => {const key = place.kraj ?? 'historyczna'; counts[key] = (counts[key] ?? 0) + 1; return counts;}, {}),
  examples: added.slice(0, 8).map(place => [place.nazwa, place.inne_nazwy, place.lokalizacja, place.zrodla_atlasowe.map(x => x.zrodlo)])
}, null, 2));
if (write === '--zapisz') writeFileSync(file, JSON.stringify(database) + '\n');
else if (write === '--proba') writeFileSync(join(folder, 'proba.json'), JSON.stringify(database) + '\n');
