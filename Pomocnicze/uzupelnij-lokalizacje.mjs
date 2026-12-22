import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { locateAreas } from './polozenie-na-mapie.mjs';

const folder = process.argv[2];
if (!folder) throw new Error('Podaj katalog z plikami źródłowymi.');
const databaseFile = new URL('../Miejscowosci.json', import.meta.url);
const database = JSON.parse(readFileSync(databaseFile, 'utf8'));
const sources = database.metadane.zrodla;

const prng = 'https://www.geoportal.gov.pl/pl/dane/panstwowy-rejestr-nazw-geograficznych-prng/';
const iapn = 'https://atlas1918.ihpan.edu.pl/';
const atlas = 'https://data.atlasfontium.pl/layers/geonode:';
const krakow = 'https://eli.gov.pl/api/acts/DU/1934/535/text.pdf';
const ford = 'https://rcin.org.pl/Content/6267/PDF/WA51_16043_r2008-nr35_Dokumentacja-Geogr.pdf#page=272';
Object.assign(sources, {
  prng: { nazwa: 'Państwowy Rejestr Nazw Geograficznych (GUGiK)', url: prng, plik_zrodlowy: 'https://api.dane.gov.pl/resources/26773/file', stan_na: '2026-12-21' },
  iapn: { nazwa: 'Internetowy Atlas Polski Niepodległej (IH PAN i Politechnika Warszawska)', url: iapn },
  sgkp: { nazwa: 'Słownik geograficzny Królestwa Polskiego, indeks IH PAN', url: 'https://atlas.ihpan.edu.pl/gis/sgkp/index.php' },
  'gminy-krakowskie-1934': { nazwa: 'Dz.U. 1934 nr 64 poz. 535', url: krakow },
  'gminy-limanowskie-1934': { nazwa: 'Dz.U. 1934 nr 64 poz. 536', url: 'https://eli.gov.pl/api/acts/DU/1934/536/text.pdf' },
  'fordon-miasto': { nazwa: 'M. Najgrakowski, Miasta Wielkopolski od rozbiorów do początku XXI wieku, s. 267', url: ford },
  'bieżanów-1941': { nazwa: 'Ekspertyza granic obszarów Systemu Informacji Miejskiej, ZTP Kraków', url: 'https://ztp.krakow.pl/wp-content/uploads/2022/04/ekspertyza_obszary_sim_20220425.pdf#page=110' }
});

const key = value => String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
const byName = new Map();
const dbf = readFileSync(join(folder, 'PRNG_MIEJSCOWOSCI_SHP.dbf'));
const header = dbf.readUInt16LE(8), size = dbf.readUInt16LE(10);
const fields = {};
for (let column = 32, offset = 1; column < header - 1; column += 32) {
  const name = dbf.toString('ascii', column, column + 11).split('\0')[0];
  const length = dbf[column + 16];
  fields[name] = [offset, length];
  offset += length;
}
function readField(row, name) {
  const [offset, length] = fields[name];
  return dbf.toString('utf8', row + offset, row + offset + length).trim();
}
function decimal(deg, min, sec) {
  return Number(deg) + Number(min) / 60 + Number(sec) / 3600;
}
for (let i = 0, count = dbf.readUInt32LE(4); i < count; i++) {
  const row = header + i * size;
  if (dbf[row] !== 32) continue;
  const name = key(readField(row, 'nazwaGlown'));
  const municipality = readField(row, 'gmina').replace(/\s*-\s*gmina (?:miejsko-wiejska|miejska|wiejska)$/i, '');
  if (!name || !municipality) continue;
  const coordinates = readField(row, 'wspGeograf').match(/(\d+)°(\d+)'([\d.]+)"\s+(\d+)°(\d+)'([\d.]+)"/);
  const place = {
    municipality, code: readField(row, 'idGminy'), id: readField(row, 'idPRNG'),
    voivodeship: key(readField(row, 'wojewodz')), county: key(readField(row, 'powiat')),
    parent: key(readField(row, 'nazwaMscNd')),
    point: coordinates ? [decimal(...coordinates.slice(4, 7)), decimal(...coordinates.slice(1, 4))] : null
  };
  if (!byName.has(name)) byName.set(name, []);
  byName.get(name).push(place);
}

function distance(a, b) {
  return Math.hypot((a[0] - b[0]) * 111.32 * Math.cos(a[1] * Math.PI / 180), (a[1] - b[1]) * 111.32);
}
function matchPRNG(place, point) {
  const segments = place.lokalizacja.split(',').map(key);
  const voivodeship = segments[0].match(/^woj\.\s*(.+)$/)?.[1];
  if (!voivodeship || (place.kraj && place.kraj !== 'PL')) return null;
  const county = segments[1]?.replace(/^(?:powiat|pow\.|m\.)\s+/, '').replace(/^miasto\s+/, '');
  const parent = key(place.status_miejsca?.obecnie_czesc);
  const candidates = (byName.get(key(place.nazwa)) ?? []).filter(candidate =>
    candidate.voivodeship === voivodeship &&
    (!county || county === candidate.county || county === candidate.parent ||
      (parent && parent === key(candidate.municipality))) &&
    (!parent || parent === candidate.parent || parent === key(candidate.municipality))
  );
  if (!point) {
    const units = new Set(candidates.map(candidate => candidate.code || candidate.municipality));
    return units.size === 1 ? candidates[0] : null;
  }
  const ranked = candidates.filter(candidate => candidate.point)
    .map(candidate => ({ candidate, km: distance(point, candidate.point) }))
    .sort((a, b) => a.km - b.km);
  const best = ranked[0];
  if (!best || best.km > 3) return null;
  const competitor = ranked.find(item => item.candidate.code !== best.candidate.code);
  return !competitor || competitor.km > best.km + 1 ? best.candidate : null;
}

function readFeatures(file) {
  return JSON.parse(readFileSync(join(folder, file + '.json'), 'utf8')).features;
}

function locateFeatures(file, extract) {
  return locateAreas(readFeatures(file), extract);
}

function atlasLayer(id, name, okres, extract) {
  sources[id] = { nazwa: name, url: atlas + id, licencja: 'CC BY 4.0', autor: 'Atlas Fontium, Instytut Historii PAN' };
  const lookup = locateFeatures(id, extract);
  return point => {
    const fields = lookup(point);
    return fields ? { okres, ...fields, zrodlo: id } : null;
  };
}
const historicalLayers = [
  atlasLayer('a__1772_rp_wojewodztwa', 'Rzeczpospolita – województwa (ok. 1772)', 'ok. 1772', p => ({
    ...(/^województwo /.test(p.pal_name) ? { wojewodztwo: p.pal_name.slice(12) } : { inna_jednostka: p.pal_name }),
    region: 'Rzeczpospolita Obojga Narodów'
  })),
  atlasLayer('a__1802_prusy_zachodnie_kreis_43261', 'Prusy Zachodnie, Litwa Pruska, Dystrykt Noteci – powiaty (1802)', '1802', p => ({
    powiat: p.kreis, region: ({ 'Netze District': 'Dystrykt Nadnotecki', Westpreussen: 'Prusy Zachodnie', Litauen: 'Litwa Pruska', Ostpreussen: 'Prusy Wschodnie' })[p.provinz] ?? p.provinz
  })),
  atlasLayer('a__1867_krolestwo_polskie_powiaty_4326', 'Królestwo Polskie – powiaty (1867)', '1867', p => ({
    powiat: p.powiat, inna_jednostka: 'gubernia: ' + p.gubernia, region: 'Królestwo Polskie'
  })),
  atlasLayer('slask_18w_2180_caly0', 'Granice powiatów na Śląsku w XVIII wieku', 'XVIII w.', p => ({
    powiat: p.powiat, region: 'Śląsk'
  })),
  atlasLayer('a__1900_wielkie_ksiestwo_poznanskie_kreis_4326', 'Wielkie Księstwo Poznańskie – powiaty (1900)', '1900', p => ({
    powiat: p.landkreis, inna_jednostka: 'rejencja: ' + p.reg_bezirk, region: 'Prowincja Poznańska'
  })),
  atlasLayer('a__1934_rp_wojewodztwa', 'Polska – województwa (ok. 1934), oprac. Tomasz Panecki', 'ok. 1934', p => ({
    ...(p.nazwa === 'm. st. Warszawa' ? { inna_jednostka: 'miasto stołeczne Warszawa' } : {
      wojewodztwo: ({ Małopolskie: 'krakowskie', Nowogrodzkie: 'nowogródzkie', Sląskie: 'śląskie' })[p.nazwa] ?? key(p.nazwa)
    }),
    region: 'II Rzeczpospolita'
  }))
];

const county1900 = locateFeatures('iapn-p_1900_widok', p => ({ powiat: p.nazwa_pow, inna_jednostka: p.wojewodztw }));
const region1900 = locateFeatures('iapn-gr_widok', p => ({ inna_jednostka: p.wojewodztw }));
historicalLayers.push(point => {
  const fields = county1900(point) ?? region1900(point);
  return fields?.inna_jednostka ? { okres: '1900', ...fields, zrodlo: 'iapn' } : null;
});
for (const year of ['1921', '1931']) {
  const county = locateFeatures('iapn-stat_p_' + year + '_widok', p => ({
    powiat: p.P2_stat_C || p.nazwa, wojewodztwo: p.P2_stat_B
  }));
  const region = locateFeatures('iapn-stat_w_' + year + '_widok', p => ({ wojewodztwo: p.W_stat_B }));
  historicalLayers.push(point => {
    const fields = county(point) ?? region(point);
    if (!fields?.wojewodztwo) return null;
    const { wojewodztwo, powiat } = fields;
    const units = /warszawa/i.test(wojewodztwo)
      ? { inna_jednostka: 'miasto stołeczne Warszawa' }
      : /\[m-to\]$/.test(powiat ?? '')
        ? { wojewodztwo, inna_jednostka: 'powiat miejski ' + powiat.replace(/\s*\[m-to\]$/, '') }
        : fields;
    return { okres: year, ...units, region: 'II Rzeczpospolita', zrodlo: 'iapn' };
  });
}

// Nazwy gmin i miejscowości z § 1 rozporządzenia. Powiat weryfikujemy z rekonstrukcją granic z 1931 r.
const historicMunicipalities = new Map();
const municipalities = {
  'Bieżanów': 'Bieżanów, Bogucice, Czarnochowice, Krzyszkowice, Przewóz, Rżąka, Rybitwy',
  'Bronowice Małe': 'Bronowice Małe, Bronowice Wielkie, Chełm, Modlnica, Modlniczka, Mydlniki, Olszanica, Przegorzały, Rząska, Tomaszowice, Wola Justowska',
  'Borek Fałęcki': 'Borek Fałęcki, Brzyczyna Dolna, Gaj, Jugowice, Kobierzyn, Libertów, Lusina, Łagiewniki, Opatkowice, Pychowice',
  'Czernichów': 'Czernichów, Czernichówek, Czułów, Czułówek, Dąbrowa, Facimiech, Kamień, Kłokoczyn, Nowa Wieś Szlachecka, Pozowice, Przeginia Narodowa, Przeginia Duchowna, Rybna, Rusocice, Wołowice, Zagacie',
  'Koźmice Wielkie': 'Bugaj, Chorągwice, Grabówki, Grajów, Jankówka, Janowice, Koźmice Małe, Koźmice Wielkie, Lednica Górna, Mietniów, Pawlikowice, Podstolice, Raciborsko, Rożnowa, Sygneczów, Siercza',
  'Liszki': 'Aleksandrowice, Baczyn, Balice, Bielany, Brzoskwinia, Budzyń, Burów, Cholerzyn, Chrosna, Jeziorzany, Kaszów, Kryspinów, Liszki, Mników, Morawica, Piekary, Rączna, Szczyglice, Ściejowice',
  'Mogiła': 'Bieńczyce, Czyżyny, Grębałów, Kantorowice, Krzesławice, Lubocza, Łęg, Mistrzejowice, Mogiła, Pleszów, Prusy, Zesławice',
  'Piaski Wielkie': 'Gołkowice, Kosocice, Kurdwanów, Piaski Wielkie, Rajsko, Siarczana Góra, Soboniowice, Swoszowice, Wróblowice',
  'Prądnik Czerwony': 'Batowice, Boleń, Bosutów, Dziekanowice, Prądnik Czerwony, Raciborowice, Rakowice, Węgrzce, Zastów',
  'Prokocim': 'Prokocim',
  'Radziszów': 'Borek Szlachecki, Buków, Gołuchowice, Jurczyce, Krzęcin, Kulerzów, Ochodza, Polanka Hallera, Radziszów, Rzozów, Żelczyna',
  'Ruszcza': 'Branice, Czulice, Dojazdów, Głęboka, Karniów, Kocmyrzów, Kościelniki, Krzysztoforzyce, Łuczanowice, Przylasek Rusiecki, Ruszcza, Sulechów, Wadów, Węgrzynowice, Wolica, Wróżenice, Wyciąże',
  'Świątniki Górne': 'Chorowice, Konary, Mogilany, Ochojno, Olszowice, Rzeszotary, Świątniki Górne, Włosań, Wrzosowice, Zbydniowice',
  'Trąbki': 'Biskupice, Bodzanów, Dobranowice, Jawczyce, Łazany, Przebieczany, Sławkowice, Słomiróg, Suchoraba, Sułów, Sułków, Surowki, Szczygłów, Tomaszkowice, Trąbki, Wola Podłazańska, Zabłocie, Zagórze, Zborówek',
  'Tyniec': 'Bodzów, Kopanka, Korabniki, Kostrze, Samborek, Sidzina, Skotniki, Tyniec',
  'Węgrzce Wielkie': 'Brzegi, Grabie, Kokotów, Mała Wieś, Ochmanów, Strumiany, Śledziejowice, Węgrzce Wielkie, Zabawa, Zakrzów',
  'Wola Duchacka': 'Wola Duchacka',
  'Zabierzów': 'Bolechowice, Brzezie, Karnowice, Kobylany, Ujazd, Więckowice, Zabierzów, Zelków',
  'Zielonki': 'Bibice, Garlica Murowana, Giebułtów, Pękowice, Prądnik Biały, Tonie, Trojanowice, Witkowice, Zielonki'
};
const limanowa = {
  'Dobra': 'Chyżówki, Dobra, Gruszowiec, Jurków, Porąbka, Półrzeczki, Wilczyce',
  'Jodłownik': 'Góra Świętego Jana, Janowice, Jodłownik, Kostrza, Krasne-Lasocice, Mstów, Pogorzany, Rzeki, Słupia, Szczyrzyc, Szyk, Wilkowisko',
  'Kamienica': 'Kamienica, Szczawa, Zalesie, Zasadne, Zbludza',
  'Łukowica': 'Jadamwola, Jastrzębie, Łukowica, Młyńczyska, Owieczka, Przyszowa, Roztoka, Stronie, Świdnik, Zawada, Zagórów',
  'Mszana Dolna I': 'Mszana Dolna, Słomka',
  'Mszana Dolna II': 'Glisne, Kasinka Mała, Kasina Wielka, Łętowe, Łostówka, Mszana Górna, Raba Niżna',
  'Niedźwiedź': 'Konina, Lubomierz, Niedźwiedź, Olszówka, Podobin, Poręba Wielka',
  'Limanowa': 'Bałażówka, Koszary, Kanina, Lipowe, Łososina Górna, Makowica, Mordarka, Męcina, Młynne, Pasierbiec, Pisarzowa, Siekierczyna, Sowliny, Stara Wieś, Walowa Góra, Wysokie',
  'Skrzydlna': 'Przenosza, Skrzydlna, Stróża, Wola Skrzydlańska',
  'Tymbark': 'Jasna-Podłopień, Kisielówka, Piekiełko, Rybie Nowe, Rybie Stare, Rupniów, Stopnice, Tymbark, Zamieście, Zawadka',
  'Ujanowice': 'Jaworzna, Kamionka Mała, Krosna, Laskowa, Strzeszyce, Ujanowice, Żmiąca'
};
for (const [county, table, source] of [
  ['krakowski', municipalities, 'gminy-krakowskie-1934'],
  ['limanowski', limanowa, 'gminy-limanowskie-1934']
]) {
  for (const [municipality, places] of Object.entries(table)) {
    for (const name of places.split(', ')) historicMunicipalities.set(county + ':' + key(name), { municipality, source });
  }
}

const counts = { gminy: 0, historia: 0, historyczneGminy: 0 };
for (const place of database.miejscowosci) {
  const coords = place.wspolrzedne;
  const point = coords ? [coords.dlugosc, coords.szerokosc] : null;
  const registered = matchPRNG(place, point);
  const embedded = /,\s*gm(?:ina|\.)\s*([^,]+)/i.exec(place.lokalizacja)?.[1]?.trim();
  if (registered && !embedded) {
    place.gmina = registered.municipality;
    place.gmina_prng = { teryt: registered.code, prng_id: registered.id };
  }
  if (place.gmina || embedded) counts.gminy++;
  const anchor = registered?.point ?? point;
  const history = anchor ? historicalLayers.map(layer => layer(anchor)).filter(Boolean) : [];
  const original = place.podstawa_nazwy;
  const county = original?.powiat_historyczny?.replace(/\s*\(id:\d+\)$/, '');
  if (county) history.push({ powiat: county, zrodlo: 'sgkp', zrodlo_url: original.zrodlo_url });

  const county1931 = history.find(row => row.okres === '1931' && row.wojewodztwo === 'krakowskie')?.powiat;
  const former = historicMunicipalities.get(county1931 + ':' + key(place.nazwa));
  if (former) {
    history.push({ okres: '1934-08-01', gmina: former.municipality, powiat: county1931, wojewodztwo: 'krakowskie', region: 'II Rzeczpospolita', zrodlo: former.source });
  }
  if (place.geonames_id === 775938 && key(place.nazwa) === 'bieżanów') {
    if (!history.some(row => row.gmina === 'Bieżanów')) history.push({ okres: '1934–1941', gmina: 'Bieżanów', powiat: 'krakowski', wojewodztwo: 'krakowskie', region: 'II Rzeczpospolita', zrodlo: 'gminy-krakowskie-1934' });
    history.push({ okres: '1941–1954', gmina: 'Wieliczka', powiat: 'krakowski', uwaga: 'Wschodnia część Bieżanowa', zrodlo: 'bieżanów-1941' });
    history.push({ okres: '1954–1972', inna_jednostka: 'gromada Bieżanów', powiat: 'krakowski', uwaga: 'Wschodnia część Bieżanowa', zrodlo: 'bieżanów-1941' });
  }
  if (place.geonames_id === 3099654 && key(place.nazwa) === 'fordon') {
    history.push({ okres: '1921', gmina: 'Fordon', powiat: 'bydgoski', wojewodztwo: 'poznańskie', region: 'II Rzeczpospolita', zrodlo: 'fordon-miasto' });
    history.push({ okres: '1938–1939', gmina: 'Fordon', powiat: 'bydgoski', wojewodztwo: 'pomorskie', region: 'II Rzeczpospolita', zrodlo: 'fordon-miasto' });
  }
  // Przypisania odczytane z wykazów miejscowości uzupełniają wyniki dopasowania granic.
  const imported = (place.lokalizacje_historyczne ?? []).filter(row => /^(?:du-1934-|wrn-1973-|wus-wroclaw-1973$)/.test(row.zrodlo));
  history.push(...imported);
  if (history.length) {
    place.lokalizacje_historyczne = history;
    counts.historia++;
    if (history.some(row => row.gmina)) counts.historyczneGminy++;
  }
}
writeFileSync(databaseFile, JSON.stringify(database) + '\n');
console.log(counts);
