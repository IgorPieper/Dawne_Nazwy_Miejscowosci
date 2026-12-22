import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const directory = process.argv[2];
if (!directory) throw new Error('Podaj katalog z plikami GeoNames i grafikami flag.');
const folder = new URL('../Dane/', import.meta.url);
const database = JSON.parse(readFileSync(new URL('../Miejscowosci.json', import.meta.url), 'utf8'));
const aliases = new Map();
for (const place of database.miejscowosci) {
  if (!place.geonames_id) continue;
  const names = [place.nazwa, ...(place.inne_nazwy ?? [])];
  aliases.set(String(place.geonames_id), new Set(names.map(normalize)));
}

function normalize(name) {
  return name.normalize('NFC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[’‘ʼ]/g, "'").trim().toLowerCase();
}

const languages = {};
for (const country of readdirSync(directory, { withFileTypes: true }).filter(file => file.isDirectory())) {
  for (const row of readFileSync(join(directory, country.name, country.name + '.txt'), 'utf8').split(/\r?\n/)) {
    const [, id, language, name] = row.split('\t', 5);
    if (!/^[a-z]{2,3}(?:[-_][a-zA-Z]{2,4})?$/.test(language ?? '') ||
        ['abbr', 'col', 'faac', 'iata', 'icao', 'link', 'post', 'wkdt'].includes(language)) continue;
    const label = normalize(name ?? '');
    if (!aliases.get(id)?.has(label)) continue;
    const record = (languages[id] ??= Object.create(null));
    const set = (record[label] ??= new Set());
    set.add(language.toLowerCase().split(/[-_]/)[0]);
  }
}
for (const record of Object.values(languages)) {
  for (const name of Object.keys(record)) record[name] = [...record[name]].sort();
}

const svgFiles = readdirSync(directory).filter(name => /^[a-z]{2}\.svg$/.test(name)).sort();
const flags = Object.fromEntries(svgFiles.map(name => [name.slice(0, 2).toUpperCase(), readFileSync(join(directory, name), 'utf8').trim()]));
writeFileSync(new URL('flagi.json', folder), JSON.stringify(flags) + '\n');
writeFileSync(new URL('LICENCJA-flag-icons.txt', folder), readFileSync(join(directory, 'LICENSE')));
writeFileSync(new URL('jezyki-nazw.json', folder), JSON.stringify(languages) + '\n');
console.log(Object.keys(languages).length, svgFiles.length);
