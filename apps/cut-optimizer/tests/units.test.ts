import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDimension,displayDimension} from '../src/units.ts';
test('dimensions accept explicit units independent of display setting',()=>{
  assert.equal(parseDimension('600 mm','in'),600);
  assert.equal(parseDimension('23.5 in','mm'),596.9);
  assert.equal(parseDimension('23 1/2"','mm'),596.9);
  assert.equal(parseDimension('3/4 inch','mm'),19.049999999999997);
  assert.equal(parseDimension('60 cm','in'),600);
  assert.equal(parseDimension('.6m','in'),600);
  assert.equal(parseDimension('10','in'),254);
  assert.equal(parseDimension('10','mm'),10);
  assert.equal(displayDimension(596.9,'in'),'23.5');
});
test('malformed and unsupported dimensions fail explicitly',()=>{
  for(const s of ['','1/0','3/4 feet','-5','NaN','0x10','1.2.3','1 mm junk']) assert.throws(()=>parseDimension(s,'mm'));
});

test('fractional display reduces fractions and rounds to 1/64 without changing stored dimensions',()=>{
  assert.equal(displayDimension(596.9,'in','fraction'),'23 1/2');
  assert.equal(displayDimension(19.05,'in','fraction'),'3/4');
  assert.equal(displayDimension(25.4*1.999,'in','fraction'),'2');
  assert.equal(displayDimension(25.4/64,'in','fraction'),'1/64');
  assert.equal(displayDimension(0,'in','fraction'),'0');
  assert.equal(displayDimension(533.4,'mm','fraction'),'533.4');
  assert.equal(displayDimension(25.4*2.3,'in','fraction',4),'2 1/4');
  assert.equal(displayDimension(25.4*2.3,'in','fraction',16),'2 5/16');
  assert.equal(displayDimension(25.4*2.3,'in','fraction',2),'2 1/2');
});
