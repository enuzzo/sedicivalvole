import assert from 'node:assert/strict';
import test from 'node:test';
import {FLUX_THEMES} from '../src/flux-themes.js';
import {atlasMapPaint} from '../src/environments/atlas/atlas-model.js';
import {radarSpriteTransforms} from '../src/environments/radar/radar-sprites.js';
import {createAirAtlasStyle,radarAltitudeShadow,radarSymbolScale} from '../src/environments/radar/radar-presentation.js';

const luminance = colour => {
  const channels = colour.startsWith('#') ? [1,3,5].map(at => parseInt(colour.slice(at,at+2),16)) : colour.match(/\d+/g).slice(0,3).map(Number);
  return channels.map(v => v/255).map(v => v<=0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4).reduce((sum,v,i) => sum+v*[0.2126,0.7152,0.0722][i],0);
};
const contrast = (a,b) => {const [high,low]=[luminance(a),luminance(b)].sort((x,y) => y-x);return (high+0.05)/(low+0.05);};
const layer = (style,id) => style.layers.find(item => item.id === id);

test('the cast shadow follows the reported altitude and is never invented', () => {
  assert.equal(radarAltitudeShadow({}), null);
  assert.equal(radarAltitudeShadow({altitudeFeet:null,geometricAltitudeFeet:null}), null);
  assert.equal(radarAltitudeShadow({onGround:true,altitudeFeet:3000}), 0);
  const [low,middle,high] = [1000,18000,39000].map(altitudeFeet => radarAltitudeShadow({altitudeFeet}));
  assert.ok(low<middle && middle<high);
  assert.equal(radarAltitudeShadow({geometricAltitudeFeet:18000}), middle);
  assert.equal(radarAltitudeShadow({altitudeFeet:90000}), 11.5);
});

test('symbol size uses the broadcast weight class only', () => {
  assert.equal(radarSymbolScale({}), 1);
  assert.equal(radarSymbolScale({category:'A3'}), 1);
  assert.ok(radarSymbolScale({category:'A1'})<1 && radarSymbolScale({category:'A5'})>1);
});

test('aircraft stay the strongest mark on the radar in every palette, by day and by night', () => {
  for (const {id,palette} of FLUX_THEMES) for (const mode of ['standard','palette']) for (const scheme of ['light','dark']) {
    const c = atlasMapPaint(palette,mode,scheme), name = `${id} ${mode} ${scheme}`;
    for (const ground of [c.ground,c.built]) assert.ok(contrast(c.moving,ground)>=3, `${name} aircraft on ${ground}`);
    assert.equal(createAirAtlasStyle(palette,mode==='standard'?'natural':'palette',false,scheme).layers[0].paint['background-color'], c.ground, name);
  }
});

test('the radar map keeps borders honest and the measured trail fades towards its oldest point', () => {
  const style = createAirAtlasStyle(FLUX_THEMES[0].palette,'palette',false,'dark');
  assert.ok(!layer(style,'atlas-roads-underlay'));
  assert.ok(layer(style,'radar-country-borders'));
  assert.ok(layer(style,'radar-disputed-borders').paint['line-dasharray']);
  assert.match(JSON.stringify(layer(style,'radar-regional-borders').filter), /"disputed"\],1/);
  assert.equal(style.sources['radar-trails'].lineMetrics, true);
  const gradient = layer(style,'radar-trails').paint['line-gradient'];
  assert.match(gradient[4], /\/ 0\)$/);
  assert.doesNotMatch(gradient[6], /\/ 0\)$/);
  assert.equal(new Set(style.layers.map(item => item.id)).size, style.layers.length);
  for (const id of ['atlas-place-labels','atlas-water-names']) {
    assert.equal(layer(style,id).layout.visibility, 'none');
    assert.equal(layer(createAirAtlasStyle(FLUX_THEMES[0].palette,'palette',true,'dark'),id).layout.visibility, 'visible');
  }
});

test('the shadow falls one way on screen whatever the heading, and only when an altitude puts it there', () => {
  const [north,east] = [0,90].map(heading => radarSpriteTransforms(heading,0,1,10));
  assert.equal(north.shadow.split(' ')[0], east.shadow.split(' ')[0]);
  assert.equal(east.body, 'rotate(90.0deg) scale(1)');
  assert.equal(radarSpriteTransforms(90,30,1,null).body, 'rotate(60.0deg) scale(1)');
  assert.equal(radarSpriteTransforms(null,30,0.8,null).body, 'scale(0.8)');
  for (const shadow of [0,null]) assert.equal(radarSpriteTransforms(90,0,1,shadow).shadow, null);
});
