const prussian = {
  'gdańska': 'Prusy Zachodnie', 'kwidzyńska': 'Prusy Zachodnie',
  'królewiecka': 'Prusy Wschodnie', 'gąbińska': 'Prusy Wschodnie', 'olsztyńska': 'Prusy Wschodnie',
  'wrocławska': 'Śląsk', 'opolska': 'Śląsk', 'legnicka': 'Śląsk',
  'poznańska': 'Poznańska', 'bydgoska': 'Poznańska',
  'szczecińska': 'Pomorze', 'koszalińska': 'Pomorze', 'stralsundzka': 'Pomorze',
  'frankfurcka': 'Brandenburgia', 'poczdamska': 'Brandenburgia', 'berlińska': 'Berlin',
  'magdeburska': 'Saksonia', 'merseburska': 'Saksonia', 'erfurcka': 'Saksonia'
};
const regencies = {
  Posen:'poznańska', Bromberg:'bydgoska', Danzig:'gdańska', Marienwerder:'kwidzyńska',
  Königsberg:'królewiecka', Gumbinnen:'gąbińska', Allenstein:'olsztyńska',
  Breslau:'wrocławska', Oppeln:'opolska', Liegnitz:'legnicka',
  Stettin:'szczecińska', Köslin:'koszalińska', Stralsund:'stralsundzka',
  'Frankfurt / Oder':'frankfurcka', Potsdam:'poczdamska', Berlin:'berlińska',
  Magdeburg:'magdeburska', Merseburg:'merseburska', Erfurt:'erfurcka'
};
const russianPoland = new Set([
  'warszawska','kaliska','kielecka','lubelska','łomżyńska','piotrkowska','płocka','radomska','siedlecka','suwalska'
]);
const governorates = {
  Warszawa:'warszawska', Kalisz:'kaliska', Kielce:'kielecka', Lublin:'lubelska',
  Łomża:'łomżyńska', Piotrków:'piotrkowska', Płock:'płocka', Radom:'radomska',
  Siedlce:'siedlecka', Suwałki:'suwalska'
};
const kingdoms = new Set(['Rzeczpospolita Obojga Narodów','II Rzeczpospolita','Księstwo Warszawskie']);
const kingdomOfPrussia = 'Królestwo Prus';
const germanEmpire = 'Cesarstwo Niemieckie';
const russianEmpire = 'Imperium Rosyjskie';
const congressPoland = 'Królestwo Polskie';
const congressCounties1867 = {
  Warszawa:'warszawski', Łódź:'łódzki', Łomża:'łomżyński', Mława:'mławski', Sieradz:'sieradzki',
  Sokołów:'sokołowski', Piotrków:'piotrkowski', Konin:'koniński', Błonie:'błoński',
  Zamość:'zamojski', Radzyń:'radzyński', Biłgoraj:'biłgorajski'
};

export function prussianRegency(name) {
  const rejencja = Object.hasOwn(regencies, name) ? regencies[name] : name;
  return { rejencja, prowincja: prussian[rejencja] };
}

function hierarchy(row) {
  let { panstwo, kraj_zwiazkowy, region, prowincja, gubernia, departament, rejencja, wojewodztwo,
    komturstwo, ziemia, kasztelania, starostwo, wojtostwo, prokuratoria, obwod, powiat, gmina, parafia,
    inna_jednostka: other, uwaga } = row;

  if (kingdoms.has(region)) {
    panstwo ??= region;
    region = null;
  } else if (region === 'Prowincja Poznańska') {
    prowincja ??= 'Poznańska';
    region = null;
  } else if (/^a__1802_prusy/.test(row.zrodlo ?? '')) {
    panstwo ??= kingdomOfPrussia;
    if (!['Litwa Pruska', 'Dystrykt Nadnotecki'].includes(region)) {
      prowincja ??= region;
      region = null;
    }
  } else if (row.zrodlo === 'ahp-xvi') {
    panstwo ??= 'Korona Królestwa Polskiego';
  } else if (/^(?:wrn-1973-|wus-wroclaw-1973$)/.test(row.zrodlo ?? '') || row.okres === '1954–1972') {
    panstwo ??= 'Polska Rzeczpospolita Ludowa';
  }
  if (/^parafia\s+/i.test(other ?? '')) {
    parafia ??= other.slice(8);
    other = null;
  } else if (/^gubernia(?:\s+|:\s*)/i.test(other ?? '')) {
    const name = other.replace(/^gubernia(?:\s+|:\s*)/i, '');
    gubernia ??= governorates[name] ?? name;
    other = null;
  } else if (/^rejencja(?:\s+|:\s*)/i.test(other ?? '')) {
    rejencja ??= other.replace(/^rejencja(?:\s+|:\s*)/i, '');
    other = null;
  } else if (['Galicja', 'Śląsk Austriacki', 'Królestwo Węgier'].includes(other)) {
    panstwo ??= 'Austro-Węgry';
    region ??= other;
    other = null;
  }
  if (rejencja) {
    const pruska = prussianRegency(rejencja);
    rejencja = pruska.rejencja;
    prowincja ??= pruska.prowincja;
    panstwo ??= germanEmpire;
    if (panstwo === germanEmpire) kraj_zwiazkowy ??= kingdomOfPrussia;
  }
  if (row.zrodlo === 'a__1900_wielkie_ksiestwo_poznanskie_kreis_4326') {
    powiat = ({ Posen:'Poznań', Bromberg:'Bydgoszcz' })[powiat] ?? powiat;
  }
  if (row.zrodlo === 'a__1867_krolestwo_polskie_powiaty_4326') {
    powiat = congressCounties1867[powiat] ?? powiat;
  }
  if (gubernia || region === congressPoland) {
    panstwo ??= russianEmpire;
    if (russianPoland.has(gubernia)) region ??= congressPoland;
  }
  if (/^powiat miejski\s+/i.test(other ?? '') && !powiat) {
    powiat = other.slice(7);
    other = null;
  }

  return [
    ['panstwo', panstwo], ['kraj', kraj_zwiazkowy], ['region', region],
    ['prowincja', prowincja], ['gubernia', gubernia], ['departament', departament],
    ['rejencja', rejencja], ['woj.', wojewodztwo], ['komturstwo', komturstwo], ['ziemia', ziemia],
    ['kasztelania', kasztelania], ['starostwo', starostwo], ['wójtostwo', wojtostwo],
    ['prokuratoria', prokuratoria], ['obwód', obwod],
    ['jednostka', other && /^(?:księstwo|ziemia|starostwo|miasto stołeczne)\b/i.test(other) ? other : null],
    ['pow.', powiat], ['gmina', gmina],
    ['inna', other && !/^(?:księstwo|ziemia|starostwo|miasto stołeczne)\b/i.test(other) ? other : null],
    ['parafia', parafia], ['uwaga', uwaga]
  ].filter(([, value]) => typeof value === 'string' && value.trim() && value.trim() !== '?')
    .map(([level, value]) => [level, value.trim().replace(/\s+/g, ' ')]);
}

function display(label, value) {
  if (label === 'pow.' && /^miejski /i.test(value)) return 'powiat ' + value;
  if (['panstwo', 'kraj', 'region', 'jednostka', 'inna'].includes(label)) return value;
  return label + ' ' + value;
}

function key(label, value) {
  return label + ':' + value.toLocaleLowerCase('pl').normalize('NFC');
}

function allowsSubset(shorter, longer) {
  if (!shorter.country && longer.country) {
    const year = Number(/\b\d{4}\b/.exec(longer.period ?? '')?.[0]);
    if (shorter.source !== 'sgkp' || !(year >= 1867 && year <= 1902)) return false;
  }
  return shorter.note === longer.note && shorter.keys.every(part => longer.keys.includes(part));
}

export function historicalLocations(rows) {
  const paths = rows.map(row => {
    const parts = hierarchy(row);
    const note = parts.find(([level]) => level === 'uwaga')?.[1];
    const country = parts.find(([level]) => level === 'panstwo')?.[1];
    const location = parts.filter(([level]) => level !== 'uwaga');
    return {
      keys: location.map(([level, value]) => key(level, value)),
      label: location.map(([level, value]) => display(level, value)).join(', '),
      note, country, period: row.okres, source: row.zrodlo
    };
  }).filter(path => path.label);
  const seen = new Set();
  return paths.filter(path => {
    const label = key('location', path.label + (path.note ? ' (' + path.note + ')' : ''));
    if (seen.has(label) || paths.some(other => other.keys.length > path.keys.length && allowsSubset(path, other))) return false;
    seen.add(label);
    return true;
  }).map(path => path.label + (path.note ? ' (' + path.note + ')' : ''));
}
