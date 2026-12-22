import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const folder = process.argv[2];
if (!folder) throw new Error('Podaj katalog z plikami tekstowymi aktów.');
const input = new URL('../Miejscowosci.json', import.meta.url);
const database = JSON.parse(readFileSync(input, 'utf8'));
const acts = JSON.parse(readFileSync(join(folder, 'du1934.json'), 'utf8')).items;
const normalized = name => name.normalize('NFC').trim().toLowerCase();
const nameKey = name => normalized(name).replace(/[\s\p{Pd}·]+/gu, '');
const placeNames = place => new Set([place.nazwa, ...place.inne_nazwy].map(nameKey));
const countyKey = (voivodeship, county) => normalized(voivodeship) + '|' + normalized(county);

function cleanOcr(text) {
  return text.replace(/\r/g, '')
    .replace(/^.{0,110}(?:Dziennik[ -]+[Uu][sś][tłŁ]aw|DZIENNIK URZĘDOWY).{0,110}$/gm, '')
    .replace(/\u00ad\s*\n\s*/g, '')
    .replace(/(?<=\p{L})-\s*\n[ .]*\s*(?=\p{Ll})/gu, '')
    .replace(/\u00ad/g, '');
}

function placeList(body) {
  return body.replace(/\s+/g, ' ')
    .replace(/\s+i\s+(?=[\p{Lu}])/gu, ', ')
    .split(',')
    .map(name => name.trim().replace(/^[\s"'„.,:;•]+|[\s"'”.,:;]+$/g, ''))
    .filter(name => /^\p{Lu}[\p{L} .·’'\p{Pd}0-9]{1,60}$/u.test(name));
}

function census1931(place) {
  return place.lokalizacje_historyczne?.find(row => row.okres === '1931' && row.powiat && row.wojewodztwo);
}

const censusIndex = new Map();
for (const place of database.miejscowosci) {
  const historical = census1931(place);
  if (!historical) continue;
  const county = countyKey(historical.wojewodztwo, historical.powiat);
  if (!censusIndex.has(county)) censusIndex.set(county, new Map());
  const index = censusIndex.get(county);
  for (const name of placeNames(place)) {
    if (!index.has(name)) index.set(name, []);
    index.get(name).push(place);
  }
}

function actSection(text, pos, county) {
  const positionMarker = new RegExp('^\\s*' + pos + '[.,:]\\s*$', 'm').exec(text);
  const heading = text.search(new RegExp('podziale\\s+powia[łt]u\\s+' + county, 'i'));
  if (!positionMarker && heading < 0) return '';
  const followingPosition = new RegExp('^\\s*' + (pos + 1) + '[.,:]\\s*$', 'm');
  const title = (positionMarker
    ? text.slice(positionMarker.index + positionMarker[0].length)
    : text.slice(heading)).split(followingPosition, 1)[0];
  const start = /^[ .]*[§S$]\s*[1lI][.,:]?\s*(?=[. ]*[Ww]|\n|tworzy)/m.exec(title);
  if (!start) return '';
  const content = title.slice(start.index);
  const end = /^\s*(?:[§S$]\s*[2-9][.,:]|\.?\s*Minister Spraw|ROZPORZĄDZENIE)/m.exec(content);
  return end ? content.slice(0, end.index) : '';
}

function municipalities1934(text) {
  const blocks = [...text.matchAll(/^[ .:,']*[1-9lI]\d{0,1}\s*[).}:]\s*["„.]?\s*g[\p{L}~!1]{2,6}\s*/gimu)];
  const units = [];
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const end = blocks[i + 1]?.index ?? text.length;
    const body = text.slice(block.index + block[0].length, end);
    const heading = /^([^;:]{1,65}?)\s+z\s+siedzib[ąa]/i.exec(body);
    if (!heading) continue;
    const gmina = heading[1].replace(/\s+/g, ' ').trim().replace(/^[„"']+|["”']+$/g, '');
    if (!/^\p{Lu}[\p{L} .’'\p{Pd}]{1,62}$/u.test(gmina)) continue;
    const lists = [...body.matchAll(/\b(?:gminy\s*\.?\s*wiejskie|gminy\s+jednostkowe|gromady|wsie|miejscowości|obszary\s+dworskie)\s*[:;]\s*(.*?)(?=;|(?:\s+oraz\s+)?obszary\s+dworskie\s*:|$)/gis)];
    const single = /w granicach dotychczasowej gminy wiejskiej\s+([\s\p{L}-]+)[;.]/u.exec(body);
    const places = lists.length ? lists.flatMap(list => placeList(list[1])) : single ? placeList(single[1]) : [];
    if (places.length) units.push({ gmina, places });
  }
  return units;
}

function consistentName(index, text) {
  const names = index.get(nameKey(text)) ?? [];
  if (names.length !== 1) return null;
  const place = names[0];
  const printedName = [place.nazwa, ...place.inne_nazwy].find(name => nameKey(name) === nameKey(text));
  return printedName ?? null;
}

function findPlace(index, name) {
  const candidates = index.get(nameKey(name)) ?? [];
  return candidates.length === 1 ? candidates[0] : null;
}

const matched1934 = new Map();
const knownCityNames = new Map();
for (const place of database.miejscowosci) {
  for (const row of place.lokalizacje_historyczne ?? []) {
    if (row.okres !== '1931' || !row.wojewodztwo || !row.inna_jednostka?.startsWith('powiat miejski ')) continue;
    const city = row.inna_jednostka.slice('powiat miejski '.length);
    if (placeNames(place).has(nameKey(city))) knownCityNames.set(countyKey(row.wojewodztwo, nameKey(city)), city);
  }
}
let readActs = 0, withUnits = 0, notMatched = 0, unitCount = 0, verifiedUnitCount = 0, locCount=0;
for (const act of acts) {
  const title = /o podziale powiatu (\S+) w województwie (\S+) na gminy wiejskie/i.exec(act.title);
  if (!title) continue;
  const file = join(folder, '1934-' + act.pos + '.txt');
  if (!existsSync(file)) continue;
  const [, countyInTitle, voivodeshipInTitle] = title;
  const powiat = countyInTitle.replace(/iego$/, 'i');
  const wojewodztwo = voivodeshipInTitle.replace(/iem$/, 'ie');
  const index = censusIndex.get(countyKey(wojewodztwo, powiat));
  if (!index) {
    notMatched++;
    continue;
  }
  readActs++;
  const content = actSection(cleanOcr(readFileSync(file, 'utf8')), act.pos, countyInTitle);
  const units = municipalities1934(content);
  if (!units.length) continue;
  withUnits++;
  unitCount += units.length;
  for (const unit of units) {
    // Miejscowość będąca siedzibą mogła należeć do powiatu miejskiego albo leżeć poza granicami gminy wiejskiej.
    // Potwierdzamy jej nazwę osobno, a do gminy przypisujemy jedynie nazwy wymienione w wykazie.
    const gmina = consistentName(index, unit.gmina) ?? knownCityNames.get(countyKey(wojewodztwo, nameKey(unit.gmina)));
    if (!gmina) continue;
    verifiedUnitCount++;
    for (const name of unit.places) {
      const place = findPlace(index, name);
      if (!place) continue;
      const row = { okres: '1934', gmina, powiat, wojewodztwo, region: 'II Rzeczpospolita', zrodlo: 'du-1934-' + act.pos };
      if (!matched1934.has(place)) matched1934.set(place, []);
      matched1934.get(place).push({ row, source: { nazwa: act.displayAddress, url: 'https://eli.gov.pl/eli/DU/1934/' + act.pos + '/ogl' } });
      locCount++;
    }
  }
}

function applyMatches(matches) {
  let added = 0, ambiguous = 0;
  for (const [place, candidates] of matches) {
    if (new Set(candidates.map(({ row }) => row.gmina)).size !== 1) {
      ambiguous++;
      continue;
    }
    const { row, source } = candidates[0];
    const history = place.lokalizacje_historyczne ??= [];
    if (history.some(existing => existing.zrodlo === row.zrodlo ||
      (row.okres === '1934' && /^1934/.test(existing.okres ?? '') && existing.gmina)
    )) continue;
    database.metadane.zrodla[row.zrodlo] = source;
    history.push(row);
    added++;
  }
  return { added, ambiguous };
}

const sources1973 = [
  ['lodzkie', 'łódzkie', ['łódzkie'], 'https://jbc.bj.uj.edu.pl/Content/671731/0013_NDIGCZAS041877_113233650.pdf'],
  ['bialostockie', 'białostockie', ['podlaskie', 'warmińsko-mazurskie'], 'https://pbc.biaman.pl/Content/15831/PDF/Dziennik_Urz%C4%99dowy_1973.01.02_nr01.pdf'],
  ['katowickie', 'katowickie', ['śląskie', 'małopolskie'], 'https://www.sbc.org.pl/Content/206730/iv4407-1972-12-0001.pdf'],
  ['szczecinskie', 'szczecińskie', ['zachodniopomorskie', 'lubuskie'], 'https://jbc.bj.uj.edu.pl/Content/674988/0016_NDIGCZAS038807_106569364.pdf'],
  ['koszalinskie', 'koszalińskie', ['zachodniopomorskie', 'pomorskie', 'wielkopolskie'], 'https://jbc.bj.uj.edu.pl/Content/674493/0014_NDIGCZAS038527_106118430.pdf'],
  ['kieleckie', 'kieleckie', ['świętokrzyskie', 'mazowieckie', 'śląskie', 'łódzkie', 'małopolskie'], 'https://jbc.bj.uj.edu.pl/Content/682912/0027_NDIGCZAS040211_109065800.pdf'],
  ['lubelskie', 'lubelskie', ['lubelskie'], 'https://wolauhruska.pl/wp-content/uploads/2019/03/Dziennik-Urz%C4%99dowy-Wojew%C3%B3dzkiej-Rady-Narodowej-w-Lublinie_1972_gmina-Wola-Uhruska.pdf'],
  ['poznanskie', 'poznańskie', ['wielkopolskie', 'lubuskie'], 'https://jbc.bj.uj.edu.pl/Content/680920/0033_NDIGCZAS039917_110596024.pdf']
];

const countyOcrKey = name => nameKey(name).normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l').replace(/kiem$/, 'kim').replace(/kim$/, 'ki');

function modernCounties(provinces) {
  const counties = new Map();
  for (const place of database.miejscowosci) {
    if (place.kraj && place.kraj !== 'PL') continue;
    const location = /^woj\.\s*([^,]+),\s*(?:pow\.|powiat)\s+([^,]+)/i.exec(place.lokalizacja);
    if (!location || !provinces.includes(normalized(location[1]))) continue;
    const powiat = location[2].trim();
    const key = countyOcrKey(powiat);
    if (!counties.has(key)) counties.set(key, { powiat, places: new Map(), gminy: new Map() });
    const group = counties.get(key);
    const name = nameKey(place.nazwa);
    if (!group.places.has(name)) group.places.set(name, []);
    group.places.get(name).push(place);
    if (place.gmina) group.gminy.set(nameKey(place.gmina), place.gmina);
    group.gminy.set(name, place.nazwa);
  }
  return counties;
}

function countySections1973(text) {
  const start = text.search(/\b(?:W|IV)\s+powiecie\s+/);
  if (start < 0) return [];
  let content = text.slice(start);
  const end = content.search(/Uchwa[łl]a\s+wchodzi\s+w\s+[żt]ycie\s+(?:od dnia|z dniem)\s+1\s+stycznia\s+1973/i);
  if (end < 0) return [];
  content = content.slice(0, end);
  const headers = [...content.matchAll(/\b(?:W|IV)\s+powiecie\s+([\p{L}\p{Pd} ]{3,45}?(?:kim|kiem))\b(?=[,\s])/gu)];
  return headers.map((header, i) => ({
    county: header[1],
    content: content.slice(header.index + header[0].length, headers[i + 1]?.index ?? content.length)
  }));
}

function municipalities1973(text) {
  const starts = [...text.matchAll(/^[ .:\t]*\d{1,2}[)./:]\s*(?:gmin[ęe]\s*)?/gmi)];
  const units = [];
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    const body = text.slice(start.index + start[0].length, starts[i + 1]?.index ?? text.length);
    const heading = /^([^;:]{1,65}?)\s+z\s+siedzib[ąa]/i.exec(body);
    if (!heading) continue;
    const gmina = heading[1].replace(/\s+/g, ' ').trim();
    const listing = /\b(?:sołectw|sołec[lt]w|obręby\s+geodezyjne|wsie|miejscowości)\s*:\s*([^;]+)/i.exec(body);
    if (!listing) continue;
    const places = placeList(listing[1].split(/\s+(?:oraz|a także)\s+(?:miejscowoś[ćc]|częś[ćc]|obszar)/i)[0]);
    if (places.length) units.push({ gmina, places });
  }
  return units;
}

const matched1973 = new Map();
function record1973(place, row, source) {
  if (!matched1973.has(place)) matched1973.set(place, []);
  matched1973.get(place).push({ row, source });
}
for (const [file, wojewodztwo, provinces, url] of sources1973) {
  const path = join(folder, file + '1973-raw.txt');
  if (!existsSync(path)) continue;
  const counties = modernCounties(provinces);
  const sections = countySections1973(cleanOcr(readFileSync(path, 'utf8')));
  const source = { nazwa: 'Uchwała WRN w sprawie utworzenia gmin w województwie – ' + wojewodztwo, url };
  let matched = 0;
  for (const section of sections) {
    const county = counties.get(countyOcrKey(section.county));
    if (!county) continue;
    for (const unit of municipalities1973(section.content)) {
      const gmina = county.gminy.get(nameKey(unit.gmina));
      if (!gmina) continue;
      for (const name of unit.places) {
        const place = findPlace(county.places, name);
        if (!place) continue;
        const row = { okres: '1973-01-01', gmina, powiat: normalized(county.powiat), wojewodztwo, zrodlo: 'wrn-1973-' + file };
        record1973(place, row, source);
        matched++;
      }
    }
  }
  console.log(wojewodztwo, { sections: sections.length, matched });
}

const wroclaw = join(folder, 'wroclawskie1973-layout.txt');
if (existsSync(wroclaw)) {
  const source = {
    nazwa: 'WUS we Wrocławiu, Podział administracyjny województwa wrocławskiego, stan 1 I 1973',
    url: 'https://sbc.org.pl/Content/169773/249_podzial_administracyjny_1973_woj_wroclawskie-0000-00-0001.pdf'
  };
  const countyNames = {
    Bolesławiec: 'bolesławiecki', Dzierżoniów: 'dzierżoniowski', Góra: 'górowski', Jawor: 'jaworski',
    'Jelenia Góra': 'jeleniogórski', 'Kamienna Góra': 'kamiennogórski', Kłodzko: 'kłodzki',
    Legnica: 'legnicki', Lubań: 'lubański', Lubin: 'lubiński', 'Lwówek Śląski': 'lwówecki',
    Milicz: 'milicki', Oleśnica: 'oleśnicki', Oława: 'oławski', Strzelin: 'strzeliński',
    'Środa Śląska': 'średzki', Świdnica: 'świdnicki', Trzebnica: 'trzebnicki',
    Wałbrzych: 'wałbrzyski', Wołów: 'wołowski', Wrocław: 'wrocławski',
    'Ząbkowice Śląskie': 'ząbkowicki', Zgorzelec: 'zgorzelecki', Złotoryja: 'złotoryjski'
  };
  const historicCounties = new Map(Object.entries(countyNames).map(([name, county]) => [countyOcrKey(name), county]));
  const currentCounties = modernCounties(['dolnośląskie']);
  let matched = 0;
  for (const line of readFileSync(wroclaw, 'utf8').split(/\r?\n/)) {
    const columns = line.trim().split(/\s{2,}|\|/).map(column => column.trim()).filter(Boolean);
    if (columns.length !== 3) continue;
    const [name, municipality, countySeat] = columns;
    if (name !== name.toUpperCase() || !/\p{Lu}/u.test(name)) continue;
    const powiat = historicCounties.get(countyOcrKey(countySeat));
    if (!powiat) continue;
    const county = currentCounties.get(countyOcrKey(powiat));
    const place = county && findPlace(county.places, name);
    const gmina = county?.gminy.get(nameKey(municipality));
    if (!place || !gmina) continue;
    record1973(place, { okres: '1973-01-01', gmina, powiat, wojewodztwo: 'wrocławskie', zrodlo: 'wus-wroclaw-1973' }, source);
    matched++;
  }
  console.log('wrocławskie', { matched });
}

console.log({readActs, withUnits, notMatched, unitCount, verifiedUnitCount, locCount, matches: matched1934.size});
console.log('1934:', applyMatches(matched1934));
console.log('1973:', applyMatches(matched1973));
console.log('Łącznie:', database.miejscowosci.filter(place => place.lokalizacje_historyczne?.some(row => row.gmina)).length);
if (process.argv.includes('--zapisz')) writeFileSync(input, JSON.stringify(database) + '\n');
