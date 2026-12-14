import { lineStops } from './atlas.js';

export function routeBadge(code, color) {
  const badge = document.createElement('i');
  badge.className = 'route';
  badge.textContent = code;
  badge.style.background = color;
  if (['N','Q','R','W','L','PATH','G','B','D','F','M'].includes(code)) badge.classList.add('light');
  return badge;
}

function title(track) {
  const path = track.id.startsWith('PATH');
  const code = path ? 'PATH' : track.id === 'SI' ? 'SIR' : ['GS','FS','H'].includes(track.id) ? 'S' : track.id;
  return [routeBadge(code,path ? '#20c4d6' : track.color), path ? track.stops[0].station.name.replace(' (PATH)','')+' – '+track.stops.at(-1).station.name.replace(' (PATH)','') : track.name];
}

export function setupLines(tracks, onSelect) {
  const dialog = document.getElementById('routes');
  document.getElementById('lines').onclick = () => dialog.showModal();
  dialog.querySelector('.x').onclick = () => dialog.close();
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  for (const t of tracks.filter(t => !t.id.endsWith('X') && t.stops.length > 1)) {
    const button = document.createElement('button');
    button.append(...title(t));
    button.onclick = () => { dialog.close(); onSelect(t); };
    document.getElementById('line-list').append(button);
  }
}

export function showProfile(track, preview, inspect) {
  const $ = id => document.getElementById(id);
  const stops = lineStops(track);
  const span = stops.at(-1).at - stops[0].at || 1;
  const xs = stops.map(p => 5 + 310*(p.at-stops[0].at)/span);
  const heights = stops.map(({station:s}) => s.depthFt ? -s.depthFt : Math.round((s.y-s.ground)/0.3048));
  const min = Math.min(-10,...heights), max = Math.max(10,...heights);
  const y = h => 6 + 54*(max-h)/(max-min);
  const points = heights.map((h,i) => xs[i]+','+y(h)).join(' ');
  $('line-title').replaceChildren(...title(track));
  $('graph').innerHTML = 'Mapped segment · '+stops.length+' stations · estimated levels'+
    '<svg viewBox="0 0 320 66" preserveAspectRatio="none" aria-label="Station heights relative to the dashed street line">'+
    '<path stroke="#85939b" stroke-dasharray="4 4" d="M0 '+y(0)+'H320"/>'+
    '<polyline fill="none" stroke="currentColor" stroke-width="2" points="'+points+'"/>'+
    heights.map((h,i)=>'<circle cx="'+xs[i]+'" cy="'+y(h)+'" r="2.3" fill="#e5edf2"/>').join('')+
    '<circle id="probe" r="4.5" fill="#fff" stroke="#080b10" stroke-width="2"/></svg>';
  const svg = $('graph').querySelector('svg');
  svg.style.color = track.color || '#20c4d6';
  let index;
  function choose(i) {
    index = i;
    const s = stops[i].station;
    $('probe').setAttribute('cx',xs[i]);
    $('probe').setAttribute('cy',y(heights[i]));
    $('prev').disabled = !i;
    $('next').disabled = i === stops.length-1;
    const caption = document.createElement('small');
    caption.textContent = (s.depthFt ? (s.documented ? '' : '~') +s.depthFt+' ft below street' : s.structure)+' · Inspect ↗';
    $('inspect').replaceChildren(s.name,caption);
    preview(s);
  }
  function scrub(e) {
    const rect = svg.getBoundingClientRect();
    const x = (e.clientX-rect.left)*320/rect.width;
    choose(xs.reduce((best,v,i) => Math.abs(v-x)<Math.abs(xs[best]-x)?i:best,0));
  }
  svg.onpointerdown = e => { svg.setPointerCapture(e.pointerId); scrub(e); };
  svg.onpointermove = e => { if (svg.hasPointerCapture(e.pointerId)) scrub(e); };
  $('prev').onclick = () => choose(index-1);
  $('next').onclick = () => choose(index+1);
  $('inspect').onclick = () => inspect(stops[index].station);
  $('profile').hidden = false;
  choose(heights.indexOf(Math.min(...heights)));
}
