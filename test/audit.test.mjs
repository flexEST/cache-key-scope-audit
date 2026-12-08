import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { audit } from '../audit.mjs';

const sample = JSON.parse(readFileSync(new URL('../examples/catalog.json', import.meta.url), 'utf8'));
const cli = (file) => spawnSync(process.execPath, ['audit.mjs', file], {encoding:'utf8'});
function custom(input) {
  const dir = mkdtempSync(join(tmpdir(), 'cache-scope-'));
  try { 
    const file = join(dir, 'fixture.json');
    writeFileSync(file, JSON.stringify(input));
    return cli(file);
  } finally {
    rmSync(dir, { recursive:true, force:true });
  }
}

test('demo flags insufficient key with locale and revision reminder', () => {
  const r = cli('examples/catalog.json');
  assert.equal(r.status, 1);
  const o = JSON.parse(r.stdout);
  assert.equal(o.collisionPairs, 3);
  assert.deepEqual(o.minimalAdditionalKeys, [['locale','revision']]);
  assert.deepEqual(o.conflicts[0].witness, ['banner-a','banner-b']);
});
test('demonstrated key adjustment succeeds', () => {
  const r = custom({...sample, key:[...sample.key, 'locale','revision']});
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).status, 'no_observed_collision');
});
test('input order does not affect output', () => {
  assert.deepEqual(audit(sample), audit({...sample, fixtures:[...sample.fixtures].reverse()}));
});
test('identical dimension values with different shapes require fixture review', () => {
  const r = custom({...sample, fixtures:[...sample.fixtures, {...sample.fixtures[0], id:'other', shape:'different'}]});
  assert.equal(r.status, 1);
  const o = JSON.parse(r.stdout);
  assert.equal(o.status, 'needs_fixture_review');
  assert.equal(o.impossiblePairs, 1);
  assert.deepEqual(o.minimalAdditionalKeys, []);
});
test('correlated dimensions yield multiple equally small options', () => {
  const r = audit({ dimensions:['a','b'], key:[], fixtures:[
    {id:'first',shape:'x',values:{a:'one',b:'red'}},
    {id:'second',shape:'y',values:{a:'two',b:'blue'}}
  ]});
  assert.deepEqual(r.minimalAdditionalKeys, [['a'],['b']]);
  assert.equal(r.buckets, 1);
});
test('validation rejects duplicate dimensions, unknown key, incomplete values, duplicate IDs', () => {
  for (const input of [
    {...sample,dimensions:['locale','locale']},
    {...sample,key:['invalid']},
    {...sample,fixtures:[{...sample.fixtures[0], values:{}}]},
    {...sample,fixtures:[sample.fixtures[0], sample.fixtures[0]]}
  ]) {
    const r = custom(input);
    assert.equal(r.status,2);
    assert.equal(r.stdout,'');
    assert.match(r.stderr,/Audit failed:/);
  }
});
test('seeded candidate lists agree with independent re-grouping exhaustive reference', () => {
  let seed = 0xcafef00d;
  const rand = n => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 16) % n;
  for (let i = 0; i < 80; i++) {
    const dimensions=['a','b','c','d'];
    const key=dimensions.slice(0,rand(3));
    const possible=dimensions.slice(key.length);
    const fixtures=Array.from({length:10},(_, j)=>({id:'case'+j,shape:'s'+rand(3),values:Object.fromEntries(dimensions.map(d=>[d,'v'+rand(3)]))}));
    const feasible=[];
    for(let mask=0;mask<(1<<possible.length);mask++){
      const extra=possible.filter((_,j)=>mask&(1<<j));
      const seen=new Map();
      let good=true;
      for(const f of fixtures){
        const tuple=[...key,...extra].map(d=>f.values[d]).join(':');
        if(seen.has(tuple)&&seen.get(tuple)!==f.shape){good=false;break;}
        seen.set(tuple,f.shape);
      }
      if(good)feasible.push(extra);
    }
    const minimum=Math.min(...feasible.map(f=>f.length));
    assert.deepEqual(audit({dimensions,key,fixtures}).minimalAdditionalKeys,feasible.filter(k=>k.length===minimum).sort(), 'case '+i);
  }
});
