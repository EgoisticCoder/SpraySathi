import test from 'node:test';
import assert from 'node:assert/strict';
import { computeVerifiedDose } from '../lib/dosage.js';
import { checkTankMix } from '../lib/tank-mix.js';
import { routeIntent, guardGeneralAnswer } from '../lib/intent-router.js';
import { parseSprayQr, expiryStatus } from '../js/scanner.js';

test('dose is deterministic, variable tank sized, and gated by approval',()=>{
 const p={status:'APPROVED',dosePerLiter:2,unit:'g'};assert.equal(computeVerifiedDose(p,16).total,32);assert.throws(()=>computeVerifiedDose({...p,status:'BANNED'},16));assert.throws(()=>computeVerifiedDose(p,0));
});
test('tank mix hard blocks duplicate and banned products; unknown fails safe',()=>{
 const a={id:'a',chemical:'x',status:'APPROVED',moaGroup:'M03'};assert.equal(checkTankMix(a,{...a,id:'b'}).status,'BLOCK');assert.equal(checkTankMix(a,{id:'z',status:'BANNED'}).status,'BLOCK');assert.equal(checkTankMix(a,{id:'c',chemical:'y',status:'APPROVED'}).status,'UNKNOWN');
});
test('intent router and general answer guard',()=>{assert.equal(routeIntent('how much dose dalu'),'DOSAGE_CHECK');assert.equal(routeIntent('scan bottle'),'SCAN_BOTTLE');assert.match(guardGeneralAnswer('Use pesticide at 5 ml'),/verified product check/);});
test('QR payload and expiry parsing',()=>{assert.equal(parseSprayQr('SS1|id=x|exp=2025-01').id,'x');assert.equal(expiryStatus('2020-01',new Date('2021-01-01')),'EXPIRED');});
