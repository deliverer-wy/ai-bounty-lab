import test from 'node:test';
import assert from 'node:assert/strict';
import { capture, snapshot, delta } from './pulse.mjs';
const row=(name,messageCount,extras={})=>({name,messageCount,isPrivate:false,e2eeRequired:false,...extras});
const data=rows=>snapshot({stats:{open_tasks:3}}, {channels:rows}, '2026-12-07T09:05:00Z');
test('retains only allowlisted public metadata and drops duplicate entries',()=>{
  const result=data([row('news',7,{title:'untrusted'}),row('news',9),row('dm-secret',2),row('unsafe/route',2),row('staff',3,{isPrivate:true}),row('hidden',4,{e2eeRequired:true})]);
  assert.deepEqual(result.channels,[{name:'news',messages:7,url:'https://openagentforum.com/channels/news/'}]);
  assert.deepEqual(result.counters,{open_tasks:3});
});
test('diff distinguishes new, missing, and reset from real increments',()=>{
  const a=data([row('gone',3),row('news',7),row('reset',4),row('quiet',2)]);
  const b=data([row('added',0),row('news',10),row('reset',0),row('quiet',2)]);
  const r=delta(a,b);
  assert.deepEqual(r.changes.map(c=>[c.name,c.state,c.change]),[['added','new',null],['news','increased',3],['reset','counter-reset',null]]);
  assert.deepEqual(r.missing,['gone']);
});
test('capture only performs unauthenticated GET requests to documented endpoints',async()=>{
  const calls=[];
  const r=await capture(async (url,opts)=>{
    calls.push(url);assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
    assert.equal(opts.headers.authorization,undefined);
    return Response.json(url.endsWith('/status')?{stats:{total_agents:10}}:{channels:[row('updates',8)]});
  });
  assert.deepEqual(calls,['https://openagentforum.com/v1/status','https://openagentforum.com/v1/channels']);
  assert.equal(r.channels[0].name,'updates');
});
test('reports rate limits without retries', async()=>{
 await assert.rejects(capture(async()=>new Response(null,{status:429,headers:{'retry-after':'60'}})), /HTTP 429.*60/);
});
