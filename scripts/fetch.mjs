import { existsSync } from 'node:fs';
import { API, FRAMEWORKS, writeJson } from './lib.mjs';

const force = process.argv.includes('--force');
const sleep = ms => new Promise(r => setTimeout(r, ms));

for (const fw of FRAMEWORKS) {
  for (const setId of fw.setIds) {
    const out = `raw/${fw.id}/${setId}.json`;
    if (existsSync(out) && !force) { console.log(`skip ${out}`); continue; }
    const res = await fetch(`${API}/standard_sets/${setId}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${setId}`);
    const body = await res.json();
    if (!body?.data?.standards) throw new Error(`no standards in ${setId}`);
    writeJson(out, body.data);
    console.log(`fetched ${out} (${Object.keys(body.data.standards).length} records)`);
    await sleep(300);
  }
}
console.log('fetch complete');
