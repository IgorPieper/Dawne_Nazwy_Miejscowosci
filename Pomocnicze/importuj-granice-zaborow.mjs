import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { locateAreas } from './polozenie-na-mapie.mjs';
import { historicalLocations, prussianRegency } from './lokalizacje-historyczne.mjs';

const [folder, action, input] = process.argv.slice(2);
if (!folder) throw new Error('Podaj katalog z plikami granic historycznych.');
const file = new URL('../Miejscowosci.json', import.meta.url);
const database = JSON.parse(readFileSync(input ?? file, 'utf8'));
const places = database.miejscowosci;
const sourceInfo = {
  'histogis-prusy-1914': {
    nazwa: 'Prussia Governmental Districts 1914',
    autor: 'Liam Downs-Tepper, Laura Elmer, Antonia Dückelmann i Peter Paul Marckhgott-Sanabria, HistoGIS',
    url: 'https://histogis.acdh.oeaw.ac.at/shapes/source/detail/231'
  },
  'ristat-1897': {
    nazwa: 'Russian Empire Historical GIS Maps (1897), Electronic Repository of Russian Historical Statistics',
    autor: 'Gijs Kessler i Andrei Markevich, opracowanie danych GIS Rombert Stapel (IISH)',
    licencja: 'CC0', url: 'https://doi.org/10.34894/NQOASN'
  },
  'hgis-szczecin-1914': {
    nazwa: 'Regierungsbezirk Stettin (1820–1914), eKompendium HGIS Germany',
    autor: 'Leibniz-Institut für Europäische Geschichte, Moguncja',
    url: 'https://www.hgisg-ekompendium.ieg-mainz.de/Dokumentation_Datensaetze/Multimedia/Regierungsbezirke/Regierungsbezirk_Stettin.php'
  }
};

const geojson = name => JSON.parse(readFileSync(join(folder, name), 'utf8'));
function settlementPoint(place) {
  const { dlugosc, szerokosc } = place.wspolrzedne ?? {};
  return Number.isFinite(dlugosc) && Number.isFinite(szerokosc) ? [dlugosc, szerokosc] : null;
}

function readPolygons(blob) {
  const view = Buffer.from(blob);
  if (view.toString('ascii', 0, 2) !== 'GP' || view[2] !== 0) throw new Error('Nieobsługiwany nagłówek GeoPackage.');
  const flags = view[3];
  const dimensions = [0, 4, 6, 6, 8][(flags >> 1) & 7];
  if (dimensions === undefined) throw new Error('Nieobsługiwana obwiednia GeoPackage.');
  if (flags & 16) return null;
  let offset = 8 + dimensions * 8;

  function polygonData() {
    const endian = view[offset++];
    if (endian !== 0 && endian !== 1) throw new Error('Nieprawidłowa kolejność bajtów WKB.');
    const integer = () => {
      const current = endian ? view.readUInt32LE(offset) : view.readUInt32BE(offset);
      offset += 4;
      return current;
    };
    const number = () => {
      const current = endian ? view.readDoubleLE(offset) : view.readDoubleBE(offset);
      offset += 8;
      return current;
    };
    const type = integer();
    if (type === 6) return Array.from({length: integer()}, polygonData);
    if (type !== 3) throw new Error('Nieobsługiwany typ geometrii WKB: ' + type);
    return Array.from({length: integer()}, () => Array.from({length: integer()}, () => [number(), number()]));
  }

  const firstType = view[offset] ? view.readUInt32LE(offset + 1) : view.readUInt32BE(offset + 1);
  return { type: firstType === 6 ? 'MultiPolygon' : 'Polygon', coordinates: polygonData() };
}

const guberniaNames = {
  'Kovno':'kowieńska', 'Vitebsk':'witebska', 'Vilna':'wileńska', 'Grodno':'grodzieńska', 'Minsk':'mińska',
  'Volhynian':'wołyńska', 'Podolsk':'podolska', 'Kiev':'kijowska', 'Bessarabia':'besarabska',
  'Kherson':'chersońska', 'Poltava':'połtawska', 'Chernigov':'czernihowska', 'Mogilev':'mohylewska',
  'Smolensk':'smoleńska', 'Kursk':'kurska', 'Kharkov':'charkowska', 'Taurida':'taurydzka',
  'Ekaterinoslav':'jekaterynosławska', 'Kurland':'kurlandzka', 'Livonia':'inflancka', 'Estonia':'estońska',
  'Suwałki':'suwalska', 'Łomża':'łomżyńska', 'Płock':'płocka', 'Warsaw':'warszawska', 'Kalisz':'kaliska',
  'Piotrków':'piotrkowska', 'Kielce':'kielecka', 'Radom':'radomska', 'Lublin':'lubelska', 'Siedlce':'siedlecka'
};
const knownDistricts = {
  Kievskii:'kijowski', Umanskii:'humański', Cherkasskii:'czerkaski', Berdichevskii:'berdyczowski',
  Vinnitskii:'winnicki', Bratslavskii:'bracławski', 'Kamenets-Podolskii':'kamieniecki',
  Proskurovskii:'proskurowski', Baltskii:'bałcki', Polotskii:'połocki', Vitebskii:'witebski',
  Mogilevskii:'mohylewski', Bobruiskii:'bobrujski', Rechitskii:'rzeczycki', Mozyrskii:'mozyrski',
  Dvinskii:'dyneburski', Vilenskii:'wileński', Minskii:'miński', Khersonskii:'chersoński',
  Odesskii:'odeski', Kishinevskii:'kiszyniowski', Kaushanskii:'kauszański', Smolenskii:'smoleński'
};
const polishDistrictNames = {
  'Ломжинский':'łomżyński', 'Млавский':'mławski', 'Серадзский':'sieradzki',
  'Соколовский':'sokołowski', 'Петроковский':'piotrkowski', 'Блонский':'błoński',
  'Конинский':'koniński', 'Лодзинский':'łódzki', 'Константиновский':'konstantynowski',
  'Замостский':'zamojski', 'Радинский':'radzyński', 'Белгорайский':'biłgorajski',
  'Гомельский':'homelski', 'Оршанский':'orszański', 'Рогачевский':'rohaczewski',
  'Кальварийский':'kalwaryjski', 'Шавельский':'szawelski', 'Дриссенский':'drysieński',
  'Хотинский':'chocimski', 'Липовецкий':'lipowiecki', 'Каневский':'kaniowski',
  'Васильковский':'wasylkowski', 'Литинский':'lityński', 'Купянский':'kupiański',
  'Ямпольский':'jampolski', 'Летичевский':'latyczowski', 'Чериковский':'czerykowski',
  'Быховский':'bychowski', 'Чаусский':'czausowski', 'Лепельский':'lepelski',
  'Харьковский':'charkowski', 'Черниговский':'czernihowski', 'Тираспольский':'tyraspolski'
};

const gpkg = new DatabaseSync(join(folder, 'districts_1897.gpkg'), { readOnly: true });
const features = gpkg.prepare('SELECT Distr_ID, Name_ENG, Name_RU, prov_ENG, geom FROM districts_1897').all()
  .filter(row => row.geom && guberniaNames[row.prov_ENG?.replace(/ governorate$/, '')])
  .map(({ geom, ...properties }) => ({ geometry: readPolygons(geom), properties }));
gpkg.close();
const ristat = locateAreas(features, p => ({
  id: p.Distr_ID, gubernia: guberniaNames[p.prov_ENG.replace(/ governorate$/, '')],
  localName: p.Name_RU, latinName: p.Name_ENG
}));

const russianMatches = new Map(), nameEvidence = new Map();
for (const place of places) {
  const point = settlementPoint(place);
  const district = point && ristat(point);
  if (!district) continue;
  russianMatches.set(place, district);
  // Zbieżność polskiego nazewnictwa w niezależnej mapie IH PAN z pobliskiego przekroju czasowego.
  const comparable = (place.lokalizacje_historyczne ?? []).filter(row =>
    row.zrodlo === 'iapn' && row.okres === '1900' && row.powiat && row.inna_jednostka === 'gubernia ' + district.gubernia);
  if (!comparable.length) continue;
  if (!nameEvidence.has(district.id)) nameEvidence.set(district.id, new Map());
  const names = nameEvidence.get(district.id);
  for (const { powiat } of comparable) names.set(powiat, (names.get(powiat) ?? 0) + 1);
}

const confirmedNames = new Map();
for (const [id, evidence] of nameEvidence) {
  const ranked = [...evidence.entries()].sort((a,b) => b[1] - a[1]);
  const [name, votes] = ranked[0];
  const total = ranked.reduce((sum, [, count]) => sum + count, 0);
  if (votes >= 5 && votes / total >= 0.95) confirmedNames.set(id, name);
}

const germanFiles = readdirSync(folder).filter(name => /^prusy-1914-\d+\.geojson$/.test(name));
if (germanFiles.length < 16) throw new Error('Brakuje granic pruskich rejencji.');
const german = locateAreas(germanFiles.map(geojson), p => ({
  panstwo: 'Cesarstwo Niemieckie', kraj_zwiazkowy: 'Królestwo Prus', ...prussianRegency(p.name)
}));

// Atlas Fontium uses seats as labels. Use unit names from Dziennik Praw Królestwa Polskiego,
// vol. 1, pp. 115–120 (obwody) and 443–444 (powiaty and their sejmik towns).
const congressCircuits = {
  Kielce:'kielecki', Miechów:'miechowski', Olkusz:'olkuski', Stopnica:'stopnicki',
  Końskie:'opoczyński', Sandomierz:'sandomierski', Opatów:'opatowski', Radom:'radomski',
  Kalisz:'kaliski', Konin:'koniński', Sieradz:'sieradzki', Wieluń:'wieluński', Piotrków:'piotrkowski',
  Lublin:'lubelski', Janów:'zamojski', Krasnystaw:'krasnostawski', Hrubieszów:'hrubieszowski',
  Płock:'płocki', Pułtusk:'pułtuski', Lipno:'lipnowski', Mława:'mławski',
  Przasnysz:'przasnyski', Ostrołęka:'ostrołęcki',
  Warszawa:'warszawski', Mińsk:'stanisławowski', Rawa:'rawski', Łęczyca:'łęczycki',
  Łowicz:'sochaczewski', Kutno:'gostyński', Włocławek:'kujawski',
  Siedlce:'siedlecki', Łuków:'łukowski', Biała:'bialski', Radzyń:'radzyński',
  Łomża:'łomżyński', Augustów:'augustowski', Sejny:'sejneński', Kalwaria:'kalwaryjski',
  Mariampol:'mariampolski'
};
const congressCounties = {
  ...congressCircuits,
  Jędrzejów:'jędrzejowski', Skalbmierz:'szkalmierski', Pilica:'pilicki', Żarki:'lelowski',
  Szydłów:'szydłowski', Staszów:'staszowski', Solec:'solecki', Kozienice:'kozienicki',
  Końskie:'koniecki', Opoczno:'opoczyński', Szydłowiec:'szydłowiecki', Warta:'wartski',
  Pyzdry:'pyzdrski', Szadek:'szadkowski', Wieruszów:'ostrzeszowski', Częstochowa:'częstochowski',
  Radomsko:'radomski', Lubartów:'lubartowski', Kazimierz:'kazimierski', Chełm:'chełmski', Kraśnik:'kraśnicki',
  Błonie:'błoński', Grójec:'czerski', Okuniew:'stanisławowski', Siennica:'siennicki',
  Stryków:'brzeziński', Piątek:'zgierski', Gąbin:'gostyński', Kutno:'orłowski',
  Włocławek:'brzeski', Kowal:'kowalski', Radziejów:'radziejowski',
  Węgrów:'węgrowski', Garwolin:'garwoliński', Żelechów:'żelechowski', Łosice:'łosicki',
  Włodawa:'włodawski', Tykocin:'tykociński', Suwałki:'dąbrowski', Szczuczyn:'biebrzański',
  Janów:undefined
};

const atlasLayers = [
  ['a__1803_prusy_poludniowe_kreis_4326', 'Prusy Południowe – powiaty (1803)', '1803', p => ({
    panstwo: 'Królestwo Prus', prowincja: 'Prusy Południowe',
    departament: ({Posen:'poznański', Kalisch:'kaliski', Kalisz:'kaliski', Warschau:'warszawski', Warszawa:'warszawski'})[p.departemen] ?? p.departemen,
    powiat: ({Posen:'Poznań', Warschau:'Warszawa'})[p.kreis] ?? p.kreis
  })],
  ['a__1806_nowe_prusy_wschodnie_kreis_4326', 'Prusy Nowowschodnie – powiaty (1806)', '1806', p => ({
    panstwo: 'Królestwo Prus', prowincja: 'Prusy Nowowschodnie',
    departament: ({Białystok:'białostocki', Płock:'płocki'})[p.departemen] ?? p.departemen, powiat: p.kreis
  })],
  ['a__1816_krolestwo_polskie_powiaty_4326', 'Królestwo Polskie – powiaty (1816)', '1816', p => ({
    panstwo: 'Imperium Rosyjskie', region: 'Królestwo Polskie',
    wojewodztwo: ({
      Kielce:'krakowskie', Kalisz:'kaliskie', Radom:'sandomierskie', Lublin:'lubelskie',
      Warszawa:'mazowieckie', Siedlce:'podlaskie', Płock:'płockie', Suwałki:'augustowskie'
    })[p.wojewodztw],
    obwod: congressCircuits[p.obwod], powiat: congressCounties[p.powiat]
  })]
].map(([id, name, okres, extract]) => {
  sourceInfo[id] = {
    nazwa: name, autor: 'Atlas Fontium, Instytut Historii PAN',
    licencja: 'CC BY 4.0', url: 'https://data.atlasfontium.pl/layers/datafontium_data:geonode:' + id
  };
  return { id, okres, locate: locateAreas(geojson(id + '.geojson').features, extract) };
});

const counts = { matches: {}, additions: {}, visibleChanges: {} };
function add(place, source, okres, fields) {
  if (!fields) return;
  const history = place.lokalizacje_historyczne ??= [];
  counts.matches[source] = (counts.matches[source] ?? 0) + 1;
  if (history.some(row => row.zrodlo === source)) return;
  const before = historicalLocations(history).sort().join('\n');
  history.push({ okres, ...fields, zrodlo: source });
  counts.additions[source] = (counts.additions[source] ?? 0) + 1;
  if (historicalLocations(history).sort().join('\n') !== before) {
    counts.visibleChanges[source] = (counts.visibleChanges[source] ?? 0) + 1;
  }
}
for (const place of places) {
  const point = settlementPoint(place);
  if (!point) continue;
  const district = russianMatches.get(place);
  if (district) {
    add(place, 'ristat-1897', '1897', {
      panstwo: 'Imperium Rosyjskie', gubernia: district.gubernia,
      powiat: district.gubernia === 'siedlecka' && district.localName === 'Бельский' ? 'bialski'
        : knownDistricts[district.latinName] ?? confirmedNames.get(district.id)
          ?? polishDistrictNames[district.localName] ?? district.localName,
      identyfikator_jednostki: district.id
    });
  }
  const prussian = german(point);
  add(place, 'histogis-prusy-1914', '1914', prussian);
  if (place.geonames_id === 3083829 && prussian?.rejencja === 'szczecińska') {
    add(place, 'hgis-szczecin-1914', '1914', { ...prussian, powiat: 'miejski Szczecin' });
  }
  for (const layer of atlasLayers) add(place, layer.id, layer.okres, layer.locate(point));
}
Object.assign(database.metadane.zrodla, sourceInfo);
console.log(counts);
if (action === '--zapisz') writeFileSync(file, JSON.stringify(database) + '\n');
else if (action === '--proba') writeFileSync(join(folder, 'proba.json'), JSON.stringify(database) + '\n');
