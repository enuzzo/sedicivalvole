import * as THREE from 'three';
import { vedutaIsNight } from './veduta-model.js';

const NOISE = `float grain(vec2 p){return fract(sin(dot(mod(floor(p),64.),vec2(12.9898,78.233)))*43758.5453);}
float pigment(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(grain(i),grain(i+vec2(1.,0.)),f.x),mix(grain(i+vec2(0.,1.)),grain(i+vec2(1.)),f.x),f.y);}`;
// Warm light and cool shade, never grey: every surface is one of a few painted tones.
const LIGHT = `const vec3 WARM=vec3(1.10,1.03,.90);const vec3 COOL=vec3(.52,.51,.69);const vec3 MOON=vec3(.17,.21,.40);const vec3 DUSK=vec3(.055,.065,.15);
vec3 painted(vec3 albedo,float lit){return albedo*(night>.5?mix(DUSK,MOON,lit):mix(COOL,WARM,lit));}`;

// A drawn house stands about a metre proud, in depth only, of the native volume it covers.
const PROUD = 'float proud(vec3 view){return min(.03,1.5/max(length(view),1.));}';
const HOUSE_VERTEX = `uniform vec3 eye; attribute vec4 detail; varying vec3 vNormal; varying vec3 vWorld; varying vec2 vUv; varying vec3 vColor; varying vec4 vDetail;
${PROUD}
void main(){vNormal=normal;vWorld=position;vUv=uv;vColor=color;vDetail=detail;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
vec3 view=eye-position;vec4 near=projectionMatrix*modelViewMatrix*vec4(position+view*proud(view),1.);gl_Position.z=near.z/near.w*gl_Position.w;}`;
const HOUSE_FRAGMENT = `precision highp float; uniform vec3 eye,sun; uniform float night; uniform vec2 inkOffset; uniform float inkScale;
varying vec3 vNormal; varying vec3 vWorld; varying vec2 vUv; varying vec3 vColor; varying vec4 vDetail;
${NOISE}
${LIGHT}
float box(vec2 p,vec2 h,vec2 aa){vec2 d=smoothstep(h+aa,h-aa,abs(p));return d.x*d.y;}
float random(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
void main(){vec3 n=normalize(vNormal);if(dot(n,eye-vWorld)<0.)n=-n;
float s=dot(n,sun),kind=vDetail.w,seed=vDetail.z,lamp=0.;vec3 albedo=vColor,glow=vec3(0.);
vec2 ink=vWorld.xy*inkScale+inkOffset;
float wash=pigment(ink*.21+vWorld.z*.13);
if(kind<.5){
  // Window grids are fitted to each wall, so no opening is cut by a corner.
  float lit=smoothstep(.0,.16,s);vec2 size=vDetail.xy;
  vec2 cells=vec2(floor(size.x/3.3+.35),max(1.,floor(size.y/3.05+.3)));
  albedo*=.95+wash*.1;
  float under=smoothstep(1.5,.2,size.y-vUv.y),foot=smoothstep(1.1,.0,vUv.y);
  albedo=mix(albedo,albedo*vec3(.80,.74,.70),foot*.55);
  if(cells.x>.5&&size.y>2.7){
    vec2 g=vUv/size*cells,id=floor(g),p=fract(g)-.5,aa=max(fwidth(g)*.7,vec2(.004));
    vec2 pitch=size/cells;p*=pitch;aa*=pitch;
    float key=random(id+floor(seed*vec2(997.,613.))),house=step(size.y,12.),near=1.-smoothstep(.5,1.7,max(aa.x,aa.y));
    vec2 opening=vec2(mix(.62,.5,house),mix(.86,.72,house));p.y+=.06;
    // Street level of a block: wide shop fronts under coloured awnings.
    float shop=(1.-house)*step(id.y,.5)*step(5.,size.x);
    if(shop>.5){opening=vec2(pitch.x*.42,.95);p.y+=.12;}
    float frame=box(p,opening+.17,aa),glass=box(p,opening,aa);
    float shutter=house*step(.3,seed)*(1.-shop)*(box(p-vec2(opening.x+.33,0.),vec2(.23,opening.y+.05),aa)+box(p+vec2(opening.x+.33,0.),vec2(.23,opening.y+.05),aa));
    float sill=box(p+vec2(0.,opening.y+.2),vec2(opening.x+.25,.09),aa),cross=box(p,vec2(.05,opening.y),aa)+box(p-vec2(0.,.18),vec2(opening.x,.045),aa);
    vec3 paint=seed<.5?vec3(.10,.25,.21):seed<.75?vec3(.13,.25,.42):vec3(.36,.15,.09);
    vec3 pane=mix(vec3(.055,.13,.23),vec3(.42,.68,.82),smoothstep(-.5,.75,(p.x*.7+p.y)/opening.y+(key-.5)*1.1));
    vec3 face=mix(albedo,vec3(.93,.90,.82),frame*.8);face=mix(face,paint,min(1.,shutter)*.9);face=mix(face,vec3(.86,.82,.74),sill);
    face=mix(face,pane,glass);face=mix(face,vec3(.90,.88,.80),min(1.,cross)*glass*(1.-shop)*.85);
    float awning=shop*box(p-vec2(0.,1.15),vec2(pitch.x*.46,.3),aa);
    face=mix(face,mix(vec3(.93,.88,.78),seed<.6?vec3(.75,.16,.10):vec3(.07,.33,.36),step(.5,fract(p.x*1.3))),awning);
    // Beyond legible size the grid settles into the wall's average tone.
    albedo=mix(mix(albedo,vec3(.16,.24,.32),.26),face,near);
    float on=step(mix(.56,.35,shop),key)*glass;
    vec3 warm=mix(vec3(1.,.55,.17),vec3(1.,.80,.47),fract(key*7.3));warm=fract(key*31.7)>.93?vec3(.42,.72,.95):warm;
    // Curtains, a brighter lamp high in the room and the window bars.
    warm*=.72+.42*smoothstep(-.9,.9,p.y/opening.y)-.2*step(.55,abs(p.x)/opening.x)*step(.4,fract(key*13.1));
    glow=warm*(1.-min(1.,cross)*.45*(1.-shop));lamp=night*mix(.30*step(.56,key),on,near);
  }
  vec3 c=painted(albedo,lit);
  // Bounced light lifts the lower wall in shade; the eaves keep it dark above.
  if(night<.5)c+=albedo*vec3(.10,.085,.05)*(1.-lit)*smoothstep(12.,.0,vUv.y);
  c*=1.-under*.32;gl_FragColor=vec4(mix(c,glow,lamp),1.);
}else{
  float lit=kind<1.5?smoothstep(.12,.72,s):smoothstep(.0,.30,s);
  if(kind<1.5){
    // Tile courses run across the slope; single tiles vary slightly.
    vec2 q=vUv/vec2(.95,1.05),aa=fwidth(q);float near=1.-smoothstep(.25,.75,aa.y);
    float course=smoothstep(.0,.24+aa.y,fract(q.y))*(1.-smoothstep(.86-aa.y,1.,fract(q.y))*.6);
    albedo*=.90+wash*.22;albedo*=mix(1.,.80+course*.24,near);
    albedo*=mix(1.,.90+random(floor(q)+floor(seed*97.))*.2,near);
    albedo=mix(albedo,albedo*vec3(1.05,.95,.86),smoothstep(.55,.8,pigment(ink*.09+seed*9.))*.5);
  }else if(kind<2.5)albedo*=.86+pigment(ink*.35)*.2+wash*.06;
  gl_FragColor=vec4(painted(albedo,lit),1.);
}
gl_FragColor.rgb=clamp(gl_FragColor.rgb,0.,1.);
#include <colorspace_fragment>
}`;

// Crowns: one light for the whole crown, broken into leaf clumps, over a lobed silhouette.
const CROWN_VERTEX = `attribute vec4 crown; varying vec3 vNormal; varying vec3 vWorld; varying vec3 vColor; varying float vHigh;
float bump(vec3 p){return sin(p.x*4.1+crown.x)*sin(p.y*4.7+crown.y)*sin(p.z*3.9+crown.x*.7);}
void main(){vec3 shaped=position*(1.+.16*bump(position*1.35)+.10*bump(position.yzx*2.6));
mat3 basis=mat3(instanceMatrix);vec3 inverseScale=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
vec4 world=instanceMatrix*vec4(shaped,1.);vWorld=world.xyz;vColor=instanceColor;
vec3 lobe=normalize(basis*(normal/max(inverseScale,vec3(.0001)))),whole=normalize((world.xyz-crown.xyz)/crown.w);
vNormal=normalize(mix(lobe,whole,.55));vHigh=(world.z-crown.z)/crown.w;gl_Position=projectionMatrix*modelViewMatrix*world;}`;
const CROWN_FRAGMENT = `precision highp float; uniform vec3 eye,sun; uniform float night; uniform vec2 inkOffset; uniform float inkScale;
varying vec3 vNormal; varying vec3 vWorld; varying vec3 vColor; varying float vHigh;
${NOISE}
void main(){vec3 n=normalize(vNormal);vec3 p=vec3(vWorld.xy*inkScale+inkOffset,vWorld.z);
float leaves=pigment(p.xy*.85+p.z*vec2(.9,.6))*.6+pigment(p.yx*1.9+p.z*vec2(1.7,1.3))*.4;
float away=distance(eye,vWorld),soft=.03+smoothstep(150.,700.,away)*.12;
float s=dot(n,sun)*.8+(leaves-.5)*1.05+vHigh*.16;
float mid=smoothstep(.02-soft,.02+soft,s),high=smoothstep(.62-soft,.62+soft,s);
vec3 shade=vColor*vec3(.20,.34,.46),body=vColor,light=vColor*vec3(1.75,1.45,.80)+vec3(.05,.045,.0);
vec3 c=mix(mix(shade,body,mid),light,high);
if(night>.5)c=mix(vColor,vec3(.10,.22,.20),.5)*mix(vec3(.05,.07,.13),vec3(.17,.23,.36),mid)+vec3(.018,.026,.05)*high;
gl_FragColor=vec4(clamp(c,0.,1.),1.);
#include <colorspace_fragment>
}`;
const TRUNK_VERTEX = `varying vec3 vNormal;void main(){vNormal=mat3(instanceMatrix)*normal;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`;
const TRUNK_FRAGMENT = `precision highp float; uniform vec3 sun; uniform float night; varying vec3 vNormal;
void main(){float lit=smoothstep(0.,.3,dot(normalize(vNormal),sun));vec3 c=mix(vec3(.10,.07,.08),vec3(.34,.21,.12),lit);
gl_FragColor=vec4(night>.5?c*vec3(.12,.15,.28):c,1.);
#include <colorspace_fragment>
}`;

const uniforms = style => ({ eye: { value: new THREE.Vector3(0, -300, 150) }, sun: { value: new THREE.Vector3(-0.4, -0.6, 0.7).normalize() },
  night: { value: vedutaIsNight(style) ? 1 : 0 }, inkOffset: { value: new THREE.Vector2() }, inkScale: { value: 1 } });

export function vedutaHouseMaterial(style) {
  return new THREE.ShaderMaterial({ vertexShader: HOUSE_VERTEX, fragmentShader: HOUSE_FRAGMENT, vertexColors: true, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, uniforms: uniforms(style) });
}
export function vedutaCrownMaterial(style) {
  return new THREE.ShaderMaterial({ vertexShader: CROWN_VERTEX, fragmentShader: CROWN_FRAGMENT, uniforms: uniforms(style) });
}
export function vedutaTrunkMaterial(style) {
  return new THREE.ShaderMaterial({ vertexShader: TRUNK_VERTEX, fragmentShader: TRUNK_FRAGMENT, uniforms: uniforms(style) });
}
/** Contours pulled a hair towards the eye, so coincident walls never break them into dashes. */
export function vedutaContourMaterial(style) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
    uniforms: { ink: { value: new THREE.Color(vedutaIsNight(style) ? '#070a18' : '#4b3f57') }, opacity: { value: vedutaIsNight(style) ? 0.5 : 0.42 }, eye: { value: new THREE.Vector3() } },
    vertexShader: `uniform vec3 eye; varying float vFade; ${PROUD} void main(){vec3 view=eye-position;vFade=1.-smoothstep(180.,520.,length(view));gl_Position=projectionMatrix*modelViewMatrix*vec4(position+view*(proud(view)+.0035),1.);}`,
    fragmentShader: `precision highp float; uniform vec3 ink; uniform float opacity; varying float vFade; void main(){gl_FragColor=vec4(ink,opacity*vFade);
#include <colorspace_fragment>
}` });
}
/**
 * Light received by the ground, written to framebuffer alpha only: below 1 marks a cast shadow by day and window
 * light by night. MIN keeps overlapping casts from darkening twice; the terminal finish turns the mark into colour.
 */
export function vedutaGroundLightMaterial() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.MinEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'attribute float received; varying float vReceived; void main(){vReceived=received;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'precision highp float; varying float vReceived; void main(){gl_FragColor=vec4(0.,0.,0.,vReceived);}' });
}
