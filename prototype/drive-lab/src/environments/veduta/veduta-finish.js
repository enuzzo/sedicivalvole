import { VEDUTA_STYLES, vedutaBaseStyle, vedutaHash, vedutaIsNight } from './veduta-model.js';
import { VEDUTA_ANIME_FINISH_COLORS, VEDUTA_ANIME_FINISH_FRAGMENT } from './veduta-anime-finish.js';
import { VEDUTA_CLOUDS } from './veduta-clouds.js';
import { vedutaAtmosphereColors } from './veduta-light.js';

const VERTEX = `#version 300 es
out vec2 uv;
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;

// Original bounded colour abstraction: nine paint samples, four soft
// variance-weighted regions, then one medium response over the complete world.
// Four one-pixel samples keep structural contours separate from broad washes.
// No sampled pixels leave the GPU. Paper is screen-fixed; geometry retains its
// own globally anchored pigment. This is not a semantic/depth reconstruction.
export const VEDUTA_FINISH_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D landscape;
uniform vec2 resolution;
uniform float pixelRatio;
uniform float medium;
uniform vec2 marker;
uniform float keepMarker;
uniform float night;
in vec2 uv;
out vec4 result;
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(hash(a),hash(a+vec2(1.,0.)),f.x),mix(hash(a+vec2(0.,1.)),hash(a+1.),f.x),f.y);}
bool invert(){return night>.5&&medium>.5&&medium<1.5;}
vec3 tap(vec2 p){vec3 c=texture(landscape,p).rgb;return invert()?1.-c:c;}
vec4 region(vec3 a,vec3 b,vec3 c,vec3 d){vec3 mean=(a+b+c+d)*.25;
vec3 variance=max((a*a+b*b+c*c+d*d)*.25-mean*mean,vec3(0.));
float w=1./pow(1.+dot(variance,vec3(.3,.5,.2))*180.,2.);
return vec4(mean*w,w);}
void main(){vec2 px=gl_FragCoord.xy/pixelRatio;
vec3 original=tap(uv);
if(keepMarker>.5&&distance(px,marker)<7.5){result=vec4(texture(landscape,uv).rgb,1.);return;}
float radius=medium>1.5?3.2:medium>.5?1.05:1.65;
vec2 t=vec2(radius*pixelRatio)/resolution;
vec3 n=tap(uv+vec2(0.,t.y));
vec3 s=tap(uv-vec2(0.,t.y));
vec3 e=tap(uv+vec2(t.x,0.));
vec3 w=tap(uv-vec2(t.x,0.));
vec3 ne=tap(uv+t),sw=tap(uv-t);
vec3 nw=tap(uv+vec2(-t.x,t.y)),se=tap(uv+vec2(t.x,-t.y));
vec4 paint=region(original,n,w,nw)+region(original,n,e,ne)+region(original,s,w,sw)+region(original,s,e,se);
vec3 c=paint.rgb/max(paint.a,.001);
float gradient=length(e-w)+length(n-s);
vec2 detail=vec2(pixelRatio)/resolution;
vec3 dn=tap(uv+vec2(0.,detail.y));
vec3 ds=tap(uv-vec2(0.,detail.y));
vec3 de=tap(uv+vec2(detail.x,0.));
vec3 dw=tap(uv-vec2(detail.x,0.));
float localGradient=length(de-dw)+length(dn-ds);
float outline=smoothstep(.10,.42,localGradient);
// Preserve structure where a wide paint kernel would mix road/roof/sky.
if(medium<.5||medium>1.5)c=mix(c,original,smoothstep(.10,.32,gradient)*.84);
float fine=hash(floor(px));
// Paper wash is evaluated only by the media that use it (Manga does not).
float wash=medium<.5||medium>1.5?noise(px*.025)*.55+noise(px*.083)*.3+noise(px*.19)*.15:0.;
if(medium<.5){
  float l=lum(c);vec3 chroma=c-vec3(l);
  float band=floor(clamp(l,0.,.999)*7.)/7.;
  c=mix(c,vec3(band)+chroma*1.22,.33);
  float shade=1.-smoothstep(.28,.82,l);
  c=mix(c,c*vec3(.79,.91,1.13),shade*.42);
  c+=vec3(.025,.012,-.012)*(1.-shade)*(1.-night);
  c*=.975+wash*.055;
  float water=step(original.r*1.18,original.b)*step(original.r*1.18,original.g)*step(original.g*.9,original.b);
  c=mix(c,vec3(.14,.23,.25),outline*.26*(1.-water*.88));
}else if(medium<1.5){
  float l=lum(c),shade=1.-smoothstep(.3,.94,l);
  vec3 paper=vec3(.985,.972,.935);
  float spacing=3.6;
  vec2 p=vec2(px.x*.866+px.y*.5,-px.x*.5+px.y*.866)/spacing;
  vec2 cell=fract(p)-.5;
  float dotRadius=mix(.05,.43,shade),aa=max(fwidth(length(cell)),.035);
  float dots=1.-smoothstep(dotRadius-aa,dotRadius+aa,length(cell));
  float hatchPhase=(px.x+px.y*.62)/5.;
  float hatch=1.-smoothstep(.08,.08+max(fwidth(hatchPhase),.08),abs(fract(hatchPhase)-.5));
  float tone=shade*.36+dots*shade*.48+hatch*smoothstep(.35,.8,shade)*.18;
  float black=1.-smoothstep(.19,.36,l);
  float ink=max(black,outline*.70);
  c=mix(paper*(1.-tone),vec3(.055,.065,.07),ink);
  c*=.985+fine*.023;
}else{
  // Night paper is a deep blue wash; windows and lamps may exceed it.
  vec3 paper=night>.5?vec3(.13,.14,.21):vec3(.985,.959,.895);
  vec3 pigment=clamp(c*vec3(1.025,1.015,.975),vec3(.035),vec3(.98));
  float density=.66+wash*.69;
  c=paper*pow(clamp(pigment/paper,vec3(.025),vec3(night>.5?7.:1.)),vec3(density));
  float reserve=smoothstep(.63,.9,wash)*.18;
  c=mix(c,paper,reserve);
  float pooling=outline*(.08+noise(px*.14)*.10);
  c*=1.-pooling;
  c*=.973+fine*.046;
  c=mix(c,paper,.045);
}
// Manga at night: invert back, so the ink reads light on a dark blue paper.
if(invert())c=vec3(.05,.06,.09)+(1.-c)*vec3(.76,.79,.84);
result=vec4(clamp(c,0.,1.),1.);
}`;

function shader(gl, type, source) {
  const object = gl.createShader(type); gl.shaderSource(object, source); gl.compileShader(object);
  if (!gl.getShaderParameter(object, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(object); gl.deleteShader(object); throw new Error(`Veduta finish shader: ${message}`);
  }
  return object;
}

/** The hash the Anime finish used per pixel, tabulated once: 256 x 256 cells that repeat without a seam. */
function vedutaGrain() {
  const data = new Uint8Array(65536);
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(vedutaHash(i % 256, i >> 8) * 256);
  return data;
}
const SHARED = ['landscape', 'resolution', 'pixelRatio', 'medium', 'marker', 'keepMarker', 'night'];
const ANIME = [...SHARED.filter(name => name !== 'medium'), 'clouds', 'grain', 'cloudSpan', 'golden', 'clock', 'waterLevel', 'groundLevel', 'inkOffset', 'inkScale',
  'eye', 'ray', 'rayU', 'rayV', 'disc', ...VEDUTA_ANIME_FINISH_COLORS];

/**
 * A terminal public custom layer: one GPU copy/texture, one fullscreen draw. Manga and Watercolor share one program;
 * Anime has its own, fed by the `atmosphere` the scenery layer keeps current (camera ray, light, water height, clouds).
 */
export function createVedutaFinish(readPreferences, readPoint, onError, atmosphere = null) {
  let texture, cloudTexture, grainTexture, cloudSource = null, vao, map, size = '', disposed = false, disabled = false, colors = null, colorKey = null;
  const programs = {};
  const build = (gl, vertex, source, names) => {
    const fragment = shader(gl, gl.FRAGMENT_SHADER, source), program = gl.createProgram();
    try {
      gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Veduta finish link: ${gl.getProgramInfoLog(program)}`);
    } catch (error) { gl.deleteProgram(program); throw error; } finally { gl.deleteShader(fragment); }
    return { program, uniforms: Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)])) };
  };
  const uploadClouds = gl => {
    const clouds = atmosphere.clouds ?? { data: new Uint8Array(4), width: 1, height: 1 };
    if (cloudSource === clouds || (cloudSource && !atmosphere.clouds)) return;
    cloudSource = clouds;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, clouds.width, clouds.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, clouds.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  const uploadGrain = gl => {
    grainTexture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, grainTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, vedutaGrain()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.bindTexture(gl.TEXTURE_2D, null);
  };
  const paintAnime = (gl, uniforms, medium) => {
    const { light } = atmosphere, key = `${medium}:${light.night}:${light.golden}`;
    if (key !== colorKey) { colors = vedutaAtmosphereColors(light, medium); colorKey = key; }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, cloudTexture); uploadClouds(gl);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, grainTexture); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(uniforms.clouds, 1); gl.uniform1i(uniforms.grain, 2); gl.uniform2f(uniforms.cloudSpan, VEDUTA_CLOUDS.degrees, VEDUTA_CLOUDS.elevation);
    gl.uniform1f(uniforms.golden, light.golden); gl.uniform1f(uniforms.clock, atmosphere.clock);
    gl.uniform1f(uniforms.waterLevel, atmosphere.waterLevel ?? -9999); gl.uniform1f(uniforms.groundLevel, atmosphere.groundLevel ?? 0);
    gl.uniform2f(uniforms.inkOffset, atmosphere.ink[0], atmosphere.ink[1]); gl.uniform1f(uniforms.inkScale, atmosphere.ink[2]);
    for (const name of ['eye', 'ray', 'rayU', 'rayV']) gl.uniform3f(uniforms[name], ...atmosphere[name]);
    gl.uniform3f(uniforms.disc, ...light.disc);
    for (const name of VEDUTA_ANIME_FINISH_COLORS) gl.uniform3f(uniforms[name], ...colors[name]);
  };
  return {
    id: 'veduta-medium-finish', type: 'custom', renderingMode: '2d',
    onAdd(owner, gl) {
      map = owner;
      let vertex;
      try {
        vertex = shader(gl, gl.VERTEX_SHADER, VERTEX);
        programs.shared = build(gl, vertex, VEDUTA_FINISH_FRAGMENT, SHARED);
        if (atmosphere) { programs.anime = build(gl, vertex, VEDUTA_ANIME_FINISH_FRAGMENT, ANIME); cloudTexture = gl.createTexture(); uploadGrain(gl); }
        texture = gl.createTexture(); vao = gl.createVertexArray();
      } catch (error) { disabled = true; onError?.(error); }
      finally { if (vertex) gl.deleteShader(vertex); }
    },
    render(gl) {
      if (disposed || disabled || !texture) return;
      // MapLibre's public custom render targets the main framebuffer. Its pinned
      // owner invalidates/restores GL state afterwards; querying it here forces
      // synchronous driver round trips. This finish is the terminal 2D layer.
      const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
      if (!width || !height) return;
      const caps = [gl.BLEND,gl.DEPTH_TEST,gl.STENCIL_TEST,gl.CULL_FACE,gl.SCISSOR_TEST];
      try {
        gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.viewport(0,0,width,height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        if (size !== `${width}:${height}`) {
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
          size = `${width}:${height}`;
        }
        gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,width,height);
        caps.forEach(cap => gl.disable(cap)); gl.depthMask(false);
        const ratio = map.getPixelRatio(), preferences = readPreferences(), style = vedutaBaseStyle(preferences.style);
        const anime = style === 'Anime' && programs.anime && atmosphere.ready, { program, uniforms } = anime ? programs.anime : programs.shared;
        gl.useProgram(program); gl.bindVertexArray(vao);
        gl.uniform1i(uniforms.landscape,0); gl.uniform2f(uniforms.resolution,width,height); gl.uniform1f(uniforms.pixelRatio,ratio);
        if (anime) paintAnime(gl, uniforms, preferences.style);
        else gl.uniform1f(uniforms.medium,Math.max(0,VEDUTA_STYLES.indexOf(style)));
        gl.uniform1f(uniforms.night,vedutaIsNight(preferences.style) ? 1 : 0);
        const point = readPoint(), marker = point ? map.project([point.longitude,point.latitude]) : null;
        gl.uniform1f(uniforms.keepMarker,point && (preferences.vehicle === 'point' || !Number.isFinite(point.heading)) ? 1 : 0);
        gl.uniform2f(uniforms.marker,marker?.x ?? -100,marker ? height/ratio-marker.y : -100);
        gl.drawArrays(gl.TRIANGLES,0,3);
      } catch (error) { disabled = true; onError?.(error); }
      finally {
        // Release our bindings. MapLibre restores its own tracked native state.
        if (cloudTexture) { for (const unit of [gl.TEXTURE1, gl.TEXTURE2]) { gl.activeTexture(unit); gl.bindTexture(gl.TEXTURE_2D,null); } gl.activeTexture(gl.TEXTURE0); }
        gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.bindTexture(gl.TEXTURE_2D,null);
        gl.useProgram(null); gl.bindVertexArray(null); gl.depthMask(true);
        gl.disable(gl.SCISSOR_TEST);
      }
    },
    onRemove(owner, gl) {
      if (disposed) return;
      disposed = true; for (const item of [texture, cloudTexture, grainTexture]) if (item) gl.deleteTexture(item);
      for (const item of Object.values(programs)) gl.deleteProgram(item.program); if (vao) gl.deleteVertexArray(vao);
    },
  };
}
