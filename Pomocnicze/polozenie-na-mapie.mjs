function indexRing(ring) {
  const bands = new Map();
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi === yj) continue;
    const edge = [xi, yi, yj, (xj - xi) / (yj - yi)];
    for (let band = Math.floor(Math.min(yi, yj) * 50); band <= Math.floor(Math.max(yi, yj) * 50); band++) {
      if (!bands.has(band)) bands.set(band, []);
      bands.get(band).push(edge);
    }
  }
  return bands;
}

function pointInRing(x, y, bands) {
  let inside = false;
  for (const [xi, yi, yj, slope] of bands.get(Math.floor(y * 50)) ?? []) {
    if ((yi > y) !== (yj > y) && x < slope * (y - yi) + xi) inside = !inside;
  }
  return inside;
}

export function locateAreas(features, extract) {
  const offsets = [[-.006, -.004], [-.006, .004], [.006, -.004], [.006, .004]];
  const cells = new Map();
  for (const { geometry, properties } of features) {
    if (!geometry) continue;
    if (!['Polygon', 'MultiPolygon'].includes(geometry.type)) throw new Error('Nieobsługiwana geometria granic: ' + geometry.type);
    const data = extract(properties);
    if (!data) continue;
    for (const [outer, ...holes] of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) {
      let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
      for (const [x, y] of outer) {
        west = Math.min(west, x); east = Math.max(east, x);
        south = Math.min(south, y); north = Math.max(north, y);
      }
      const polygon = { west, east, south, north, outer: indexRing(outer), holes: holes.map(indexRing), data };
      for (let x = Math.floor(west); x <= Math.floor(east); x++) {
        for (let y = Math.floor(south); y <= Math.floor(north); y++) {
          const cell = x + ',' + y;
          if (!cells.has(cell)) cells.set(cell, []);
          cells.get(cell).push(polygon);
        }
      }
    }
  }
  function locate(x, y) {
    const candidates = cells.get(Math.floor(x) + ',' + Math.floor(y)) ?? [];
    const matches = new Set();
    for (const { west, east, south, north, outer, holes, data } of candidates) {
      if (x >= west && x <= east && y >= south && y <= north &&
          pointInRing(x, y, outer) && !holes.some(hole => pointInRing(x, y, hole))) matches.add(data);
    }
    return matches.size === 1 ? matches.values().next().value : null;
  }
  return ([x, y]) => {
    const match = locate(x, y);
    return match && offsets.every(([dx, dy]) => locate(x + dx, y + dy) === match) ? match : null;
  };
}
