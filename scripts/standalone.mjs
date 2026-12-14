// Package the same production build for local review without a web server.
import { readFileSync, writeFileSync } from 'node:fs';
const read = file => readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');
let html = read('index.html');
const assets = ['transit','terrain','crossings','skyline-mobile','skyline-desktop'];
const data = assets.map(name => {
  const raw = read('data/'+name+'.json');
  JSON.parse(raw);
  return '<script type="application/json" id="data-'+name+'">'+raw.replaceAll('<','\\u003c')+'</script>';
}).join('\n');
const js = read(html.match(/src="\.\/(assets\/[^"]+js)"/)[1]);
const css = read(html.match(/href="\.\/(assets\/[^"]+css)"/)[1]);
html = html.replace(/<script type="module"[^>]*><\/script>/,'')
  .replace(/<link [^>]*stylesheet[^>]*>/,()=>'<style>'+css+'</style>')
  .replace('</body>',()=>data+'<script type="module">'+js.replace(/<\/script/gi,'<\\/script')+'</script></body>');
writeFileSync(new URL('../dist/NYTransit.html',import.meta.url),html);
