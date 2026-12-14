const boroughs = { M: 'Manhattan', Bk: 'Brooklyn', Q: 'Queens', Bx: 'Bronx', SI: 'Staten Island', NJ: 'New Jersey' };
export const borough = station => boroughs[station.borough] || station.borough;

function normalize(text) {
  return text.toLowerCase().replace(/(\d+)(st|nd|rd|th)\b/g, '$1')
    .replace(/\bstreet\b/g, 'st').replace(/\bavenue\b/g, 'av')
    .replace(/\bsquare\b/g, 'sq').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function searchStations(stations, input) {
  const query = normalize(input);
  const line = query.toUpperCase();
  const byLine = stations.some(s => s.routes.includes(line));
  const words = query.split(' ');
  return stations.filter(s => {
    if (byLine) return s.routes.includes(line);
    const name = normalize(s.name + ' ' + borough(s));
    return words.every(word => /^\d+$/.test(word) ? name.split(' ').includes(word) : name.includes(word));
  }).sort((a, b) => Number(normalize(b.name).startsWith(query)) - Number(normalize(a.name).startsWith(query))
    || a.name.localeCompare(b.name, 'en', { numeric: true }));
}
