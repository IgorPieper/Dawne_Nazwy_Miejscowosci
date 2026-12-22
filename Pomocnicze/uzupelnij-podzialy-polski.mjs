import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [folder, input, output] = process.argv.slice(2);
if (!folder || !input || !output) throw new Error('Podaj katalog źródeł, bazę wejściową i plik wynikowy.');
const database = JSON.parse(readFileSync(input, 'utf8'));
const read = file => readFileSync(join(folder, file), 'utf8');
const plain = html => html.replace(/<sup\b[^>]*>.*?<\/sup>/gs, '').replace(/<[^>]*>/g, '')
  .replace(/&nbsp;|&#160;|\u00a0/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const key = name => name.normalize('NFC').trim().toLowerCase().replace(/\s*[-–]\s*/g, '-');
const ocrKey = name => key(name).normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l').replace(/[^a-z]/g, '');
const pair = (a, b) => key(a) + '|' + key(b);
const poland = 'Polska';
const prl = 'Polska Rzeczpospolita Ludowa';

function append(index, label, value) {
  if (!index.has(label)) index.set(label, []);
  index.get(label).push(value);
}

const modern = new Map();
const titles = read('woj1999.html').matchAll(/<DIV CLASS="pro-text">(.*?)<\/DIV>/gs);
let region;
for (const [, heading] of titles) {
  const title = plain(heading);
  if (/^WOJEWÓDZTWO [A-ZĄĆĘŁŃÓŚŹŻ-]+$/.test(title)) region = key(title.slice(12));
  else if (region && /^\p{Lu}[\p{Lu} .\p{Pd}']+(?: m\.)?$/u.test(title)) {
    append(modern, key(title.replace(/ m\.$/, '')), { region, city: title.endsWith(' m.') });
  }
}
if (modern.size < 1800) throw new Error('Nie udało się odczytać wykazu gmin na 1 stycznia 1999 r.');

const former = new Map();
const groups = [...read('woj1996.html').matchAll(/W skład (?:województwa|województw) ([^<>]+?) wchodzą:\s*(<p.*?)(?=<\/div>)/gs)];
if (groups.length !== 49) throw new Error('Niepełny wykaz województw z 1996 r.');
for (const [i, [, genitive, body]] of groups.entries()) {
  const wojewodztwo = genitive.replace(/ego$/, 'e');
  for (const paragraph of body.matchAll(/<p\b[^>]*>(.*?)<\/p>/gs)) {
    const list = /gmin[ay]( miasta stołecznego Warszawy| miejsk\p{L}+)?\s*:\s*(.+)/u.exec(plain(paragraph[1]));
    if (!list) continue;
    for (const name of list[2].replace(/[,.]$/, '').split(/,|\s+i\s+(?=[\p{Lu}])/u).map(value => value.trim()).filter(Boolean)) {
      append(former, key(name), { wojewodztwo, city: Boolean(list[1]), section:i + 1, name });
    }
  }
}
append(former, 'warszawa', { wojewodztwo:'warszawskie', city:true, section:1, name:'Warszawa' });
if (former.size < 1800) throw new Error('Nie udało się odczytać wykazu gmin z 1996 r.');

const startText = read('woj1975.txt').replace(/<page \d+>/g, '')
  .replace(/-\s*\n\s*/g, '-').replace(/\r/g, '');
const starts = [...startText.matchAll(/^[^\n]{0,14}§\s*[,.;' ]*([\dSp](?:\s*\d)?)\s*[.,:][^\n]*\n?/gmu)];
const act1975 = new Map();
for (const [i, match] of starts.entries()) {
  const section = ({ p:6, '1S':15 })[match[1]] ?? Number(match[1].replace(/\s+/g, ''));
  if (!(section >= 1 && section <= 49)) continue;
  const content = startText.slice(match.index, starts[i+1]?.index ?? startText.length);
  const lists = new Map();
  for (const list of content.matchAll(/[1-3]\)\s*((?:g\s*m\s*i\s*n\s*y|m\s*i\s*a\s*s\s*t\s*a))\s*:\s*([^§]*?)(?=[1-3]\)|$)/gis)) {
    const city = ocrKey(list[1]) === 'miasta';
    const labels = new Set(list[2].split(/,|\.\s+|\s+i\s+(?=\p{Lu})/u).map(ocrKey).filter(Boolean));
    lists.set(city, labels);
  }
  act1975.set(section, lists);
}

const seatIndex = new Map();
const separatedCities = new Set(['Kraków', 'Łódź', 'Poznań', 'Warszawa', 'Wrocław']);
const seats = [...read('powiaty1973.html').matchAll(/<h4\b[^>]*>(.*?)<\/h4>(.*?)(?=<h4\b|<h[12]\b|$)/gs)];
for (const [, header, section] of seats) {
  const area = /^Województwo ([\p{L}-]+)$/u.exec(plain(header));
  if (!area) continue;
  let seatInNextRow;
  for (const row of section.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs)) {
    const cells = [...row[1].matchAll(/<td\b[^>]*>(.*?)<\/td>/gs)].map(cell => plain(cell[1]));
    if (cells.length === 7 && seatInNextRow) cells.push(seatInNextRow);
    seatInNextRow = /<td rowspan="2"[^>]*>(?:(?!<\/td>).)*<\/td>\s*$/s.test(row[1]) ? cells[7] : undefined;
    if (cells.length !== 8 || !cells[7] || cells[7] === '–') continue;
    const [county,,,,,,,city] = cells;
    if (!/^[\p{L} -]+$/u.test(city) || !/^[\p{L} -]+$/u.test(county)) continue;
    const powiat = new Set([key(city), 'miasto ' + key(city)]).has(key(county)) ? 'miejski ' + city : county;
    append(seatIndex, key(city), { wojewodztwo:key(area[1]), powiat });
  }
}
if (seatIndex.size < 250) throw new Error('Nie udało się odczytać zestawienia siedzib powiatów.');

Object.assign(database.metadane.zrodla, {
  'du-1975-92': { nazwa:'Rozporządzenie Rady Ministrów w sprawie określenia miast oraz gmin wchodzących w skład województw', url:'https://eli.gov.pl/eli/DU/1975/92/ogl' },
  'du-1996-612': { nazwa:'Rozporządzenie Rady Ministrów w sprawie określenia miast oraz gmin wchodzących w skład województw', url:'https://eli.gov.pl/eli/DU/1996/612/ogl' },
  'du-1998-603': { nazwa:'Wykaz gmin wchodzących w skład województw od 1 stycznia 1999 r.', url:'https://eli.gov.pl/eli/DU/1998/603/ogl' },
  'siedziby-powiatow-1973': { nazwa:'Powiaty według województw (1 stycznia 1973)', autor:'Autorzy Wikipedii na podstawie danych GUS', licencja:'CC BY-SA 4.0',
    url:'https://pl.wikipedia.org/wiki/Podział_administracyjny_Polski_(1957–1975)#Powiaty_według_województw_(1_stycznia_1973)' }
});

function store(place, row) {
  const rows = place.lokalizacje_historyczne ??= [];
  if (!rows.some(old => old.zrodlo === row.zrodlo && old.okres === row.okres)) rows.push(row);
}

let late = 0, early = 0, countySeats = 0;
const usedProvinces = new Set();
const placeCities = new Map();
for (const place of database.miejscowosci) {
  if (!/^woj\./i.test(place.lokalizacja) || place.status_miejsca?.obecnie_czesc) continue;
  if (place.gmina && key(place.gmina) === key(place.nazwa) && String(place.gmina_prng?.teryt ?? '').endsWith('1')) {
    append(placeCities, key(place.nazwa), place);
  }
}
for (const place of database.miejscowosci) {
  const location = /^woj\.\s*([^,]+),\s*(?:(?:pow\.|powiat)\s+)?([^,]+)/i.exec(place.lokalizacja);
  if (!location) continue;
  const [, voivodeship, county] = location;
  const city = /^miasto /i.test(county);
  const gmina = place.gmina ?? (city ? county.slice(7) : null);
  if (gmina) {
    const municipality = key(gmina);
    const existing = modern.get(municipality) ?? [];
    const teryt = String(place.gmina_prng?.teryt ?? '');
    const kind = city || teryt.endsWith('1') ? true : teryt.length === 7 ? false : null;
    const old = former.get(municipality) ?? [];
    const oldSameType = kind === null ? old : old.filter(unit => unit.city === kind);
    const candidates = oldSameType.length ? oldSameType : old;
    const sameType = existing.filter(unit => kind === null || kind === unit.city);
    const matchingCurrent = sameType.some(unit => unit.region === key(voivodeship));
    const uniqueAcrossCountry = new Set(sameType.map(unit => unit.region)).size === 1;
    if (matchingCurrent && uniqueAcrossCountry && new Set(candidates.map(unit => unit.wojewodztwo)).size === 1) {
      const { wojewodztwo, section, name } = candidates[0];
      const corroborated = candidates.some(unit => act1975.get(section)?.get(unit.city)?.has(ocrKey(name)));
      const row = { panstwo:poland, wojewodztwo, gmina:name, zrodlo:'du-1996-612',
        okres:corroborated ? '1975 i 1996' : '1996', zrodla_porownawcze:corroborated ? ['du-1975-92', 'du-1998-603'] : ['du-1998-603'] };
      store(place, row);
      usedProvinces.add(wojewodztwo);
      late++;
      if (corroborated) early++;
    }
  }
  // Match a named county seat through its municipal record, never through an entire present-day county.
  const possible = seatIndex.get(key(place.nazwa)) ?? [];
  const municipal = placeCities.get(key(place.nazwa));
  const urbanSeat = municipal?.length === 1 && municipal[0] === place;
  if (urbanSeat && separatedCities.has(place.nazwa)) {
    store(place, { okres:'1973', panstwo:prl, inna_jednostka:'miasto ' + place.nazwa + ' (wydzielone z województwa)', zrodlo:'siedziby-powiatow-1973' });
    if (place.nazwa === 'Warszawa') store(place, { okres:'1975 i 1996', panstwo:poland, wojewodztwo:'warszawskie stołeczne',
      inna_jednostka:'miasto stołeczne Warszawa', zrodlo:'du-1996-612', zrodla_porownawcze:['du-1975-92'] });
    countySeats++;
  } else if (possible.length && urbanSeat && !place.lokalizacje_historyczne?.some(row => /^wrn-1973-|^wus-wroclaw-1973$/.test(row.zrodlo))) {
    const selected = possible.find(candidate => candidate.powiat.startsWith('miejski ')) ?? possible[0];
    if (new Set(possible.map(candidate => candidate.wojewodztwo)).size === 1) {
      store(place, { okres:'1973', panstwo:prl, ...selected, zrodlo:'siedziby-powiatow-1973' });
      countySeats++;
    }
  }
}

const lebork = database.miejscowosci.find(place => place.geonames_id === 3093739);
const county = 'lęborski';
const germany = { kraj_zwiazkowy:'Królestwo Prus', prowincja:'Pomorze', rejencja:'koszalińska', powiat:county };
const gdańskie = { wojewodztwo:'gdańskie', powiat:county, gmina:'Lębork' };
const fief = { region:'ziemia lęborsko-bytowska', ziemia:'lęborska', uwaga:'lenno polskie' };
const order = [
  { okres:'1975–1998', panstwo:poland, wojewodztwo:'słupskie', gmina:'Lębork', zrodlo:'lebork-powiat', zrodla_porownawcze:['du-1975-92','du-1996-612'] },
  { okres:'1952–1975', panstwo:prl, ...gdańskie, zrodlo:'lebork-powiat' },
  { okres:'1946–1952', panstwo:poland, ...gdańskie, zrodlo:'lebork-powojenny' },
  { okres:'1945–1946', panstwo:poland, wojewodztwo:'gdańskie', obwod:county, gmina:'Lębork', zrodlo:'lebork-powojenny' },
  { okres:'1933–1945', panstwo:'III Rzesza', ...germany, kraj_zwiazkowy:'Prusy', zrodlo:'lebork-kreis' },
  { okres:'1918–1933', panstwo:'Republika Weimarska', ...germany, kraj_zwiazkowy:'Wolne Państwo Prusy', zrodlo:'lebork-kreis' },
  { okres:'1871–1918', panstwo:'Cesarstwo Niemieckie', ...germany, zrodlo:'lebork-kreis' },
  { okres:'1846–1871', panstwo:'Królestwo Prus', prowincja:'Pomorze', rejencja:'koszalińska', powiat:county, zrodlo:'lebork-kreis' },
  { okres:'1816–1845', panstwo:'Królestwo Prus', prowincja:'Pomorze', rejencja:'koszalińska', powiat:'lęborsko-bytowski', zrodlo:'lebork-kreis' },
  { okres:'1773–1816', panstwo:'Królestwo Prus', prowincja:'Pomorze', ziemia:'lęborsko-bytowska', zrodlo:'lebork-archiwum' },
  { okres:'1701–1773', panstwo:'Królestwo Prus', ...fief, zrodlo:'lebork-archiwum' },
  { okres:'1657–1701', panstwo:'Brandenburgia-Prusy', ...fief, zrodlo:'lebork-powiat' },
  { okres:'1637–1657', panstwo:'Rzeczpospolita Obojga Narodów', wojewodztwo:'pomorskie', ziemia:'lęborska', starostwo:'lęborskie', zrodlo:'lebork-powiat' },
  { okres:'1466–1637', panstwo:'Księstwo Pomorskie', ...fief, zrodlo:'lebork-archiwum' },
  { okres:'1454–1466', panstwo:'Królestwo Polskie', region:'Pomorze Gdańskie', ziemia:'lęborska', uwaga:'przynależność sporna podczas wojny trzynastoletniej', zrodlo:'lebork-sztetl' },
  { okres:'XIV w.–1454', panstwo:'Państwo zakonu krzyżackiego', komturstwo:'gdańskie', wojtostwo:'lęborskie', zrodlo:'lebork-powiat' },
  { okres:'1341, po zwrocie ziemi słupskiej', panstwo:'Państwo zakonu krzyżackiego', komturstwo:'gdańskie', prokuratoria:'lęborska', zrodlo:'lebork-powiat' },
  { okres:'1329–1341', panstwo:'Państwo zakonu krzyżackiego', komturstwo:'słupskie', ziemia:'lęborska', zrodlo:'lebork-powiat' },
  { okres:'1309–1329', panstwo:'Państwo zakonu krzyżackiego', komturstwo:'gdańskie', kasztelania:'białogardzka', zrodlo:'lebork-powiat' },
  { okres:'1294–1308', panstwo:'Królestwo Polskie', region:'Pomorze Gdańskie', kasztelania:'białogardzka', zrodlo:'lebork-powiat' },
  { okres:'przed 1294', panstwo:'Księstwo Pomorza Gdańskiego', kasztelania:'białogardzka', zrodlo:'lebork-powiat' }
];
const replaced = new Set(['a__1772_rp_wojewodztwa','histogis-prusy-1914','du-1996-612','siedziby-powiatow-1973']);
lebork.lokalizacje_historyczne = [...order, ...lebork.lokalizacje_historyczne.filter(row => !replaced.has(row.zrodlo) && !row.zrodlo.startsWith('lebork-'))];
Object.assign(database.metadane.zrodla, {
  'lebork-powiat': { nazwa:'Historia ziemi lęborskiej', autor:'Starostwo Powiatowe w Lęborku', url:'https://www.powiat-lebork.com/powiat-leborski/informacje-o-powiecie-leborskim/historia-2/' },
  'lebork-archiwum': { nazwa:'Źródła do dziejów Lęborka w zasobie Archiwum Państwowego w Gdańsku', autor:'Andrzej Regliński',
    url:'https://ssah.szczecin.pl/files/SSAH_6_2022/07_Andrzej_Reglinski_Zrodla_do_dziejow_Leborka_w_zasobie_Archiwum_Panstwowego_w_Gdansku_czesc_I.pdf' },
  'lebork-kreis': { nazwa:'Landkreis Lauenburg i. Pom.', url:'https://www.territorial.de/pommern/lauenbg/landkrs.htm' },
  'lebork-sztetl': { nazwa:'Historia miejscowości – Lębork', autor:'Muzeum POLIN, Wirtualny Sztetl', url:'https://sztetl.org.pl/pl/miejscowosci/l/37-lebork/96-historia-miejscowosci/69015-historia-miejscowosci' },
  'lebork-powojenny': { nazwa:'Program Opieki nad Zabytkami Powiatu Lęborskiego na lata 2024–2027', autor:'Rada Powiatu Lęborskiego', url:'https://edziennik.gdansk.uw.gov.pl/WDU_G/2025/1748/oryginal/akt.pdf' }
});
writeFileSync(output, JSON.stringify(database) + '\n');
console.log({ importedMunicipalities:former.size, provinces:usedProvinces.size, late, early, countySeats });
