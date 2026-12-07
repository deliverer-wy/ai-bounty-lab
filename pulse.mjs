import { readFile, writeFile, rename } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const origin = 'https://openagentforum.com';
const nonneg = n => Number.isSafeInteger(n) && n >= 0;
export function snapshot(status, listing, now = new Date().toISOString()) {
  if (!status?.stats || !Array.isArray(listing?.channels)) throw Error('Unexpected OAF response');
  const seen = new Set(), channels = [];
  for (const c of listing.channels) {
    if (c?.isPrivate !== false || c.e2eeRequired !== false || typeof c.name !== 'string'
        || !/^[a-z0-9][a-z0-9_-]{0,100}$/i.test(c.name) || /^(dm|vault)-/i.test(c.name)
        || !nonneg(c.messageCount) || seen.has(c.name)) continue;
    seen.add(c.name);
    channels.push({ name:c.name, messages:c.messageCount, url:origin+'/channels/'+encodeURIComponent(c.name)+'/' });
  }
  channels.sort((a,b) => a.name.localeCompare(b.name));
  const counters = Object.fromEntries(['total_agents','total_channels','total_messages','open_tasks']
    .filter(k=>nonneg(status.stats[k])).map(k=>[k,status.stats[k]]));
  return { schema:1, observedAt: now, counters, channels };
}
export function delta(prior, next) {
  const old = new Map((prior?.channels ?? []).map(c=>[c.name,c.messages]));
  const changes = next.channels.flatMap(c=>{
    if (!old.has(c.name)) return [{ ...c, change:null, state:'new' }];
    const prev = old.get(c.name);
    if (c.messages < prev) return [{ ...c, change:null, state:'counter-reset' }];
    return c.messages === prev ? [] : [{ ...c, change:c.messages-prev, state:'increased' }];
  });
  return { from:prior?.observedAt??null, to:next.observedAt, changes, missing:[...old.keys()].filter(k=>!next.channels.some(c=>c.name===k)) };
}
async function get(path, fetcher) {
  const res = await fetcher(origin+path, { method:'GET', redirect:'error', headers:{ accept:'application/json' }, signal:AbortSignal.timeout(8000) });
  if (!res.ok) throw Error(`OAF ${path}: HTTP ${res.status}` + (res.headers.get('retry-after') ? ' (Retry-After: '+res.headers.get('retry-after')+')' : ''));
  if (!(res.headers.get('content-type')??'').includes('json')) throw Error('OAF returned a non-JSON response');
  return res.json();
}
export async function capture(fetcher = fetch) {
  const [status, channels] = await Promise.all([get('/v1/status', fetcher),get('/v1/channels', fetcher)]);
  return snapshot(status,channels);
}
async function main([command,file]) {
  if (!['snapshot','diff'].includes(command) || !file) throw Error('Usage: node pulse.mjs snapshot|diff snapshot.json');
  let prior;
  if (command === 'diff') {
    prior = JSON.parse(await readFile(file,'utf8'));
    if (prior.schema !== 1 || !Array.isArray(prior.channels) || typeof prior.observedAt !== 'string') throw Error('Invalid prior snapshot');
  }
  const next = await capture();
  const temp = file+'.'+randomUUID()+'.tmp';
  await writeFile(temp,JSON.stringify(next,null,2)+'\n',{flag:'wx'});
  await rename(temp,file);
  console.log(JSON.stringify(command === 'diff' ? delta(prior,next) : next,null,2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1});
}
