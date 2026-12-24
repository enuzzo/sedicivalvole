/**
 * The Anime terminal pass. Two marks in framebuffer alpha guide it: 0 is open sky (MapLibre's sky is transparent for
 * this medium) and 0.4-1 is the light the ground receives. Sky, water and reflections are drawn here from the camera
 * ray, so they follow the real bearing and cost nothing outside their own pixels. Texture reads per pixel: 1-5 for
 * sky, 13 for land (21 at night), up to 25 for water near a shore.
 */
export const VEDUTA_ANIME_FINISH_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D landscape,clouds,grain;
uniform vec2 resolution,marker,inkOffset,cloudSpan;
uniform float pixelRatio,keepMarker,night,golden,clock,waterLevel,groundLevel,inkScale;
uniform vec3 eye,ray,rayU,rayV,disc;
uniform vec3 waterLinear,hazeLinear,haze,skyTop,skyMid,cloudLit,cloudMid,cloudShade,waterDeep,waterLight,shadow,ground;
in vec2 uv;
out vec4 result;
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
// Value noise from one filtered read of a 256-cell table, instead of four hashes per call.
float hash(vec2 p){return texelFetch(grain,ivec2(mod(p,256.)),0).r;}
float noise(vec2 p){vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);return textureLod(grain,(mod(a,256.)+f+.5)/256.,0.).r;}
vec4 at(vec2 p){return textureLod(landscape,p,0.);}
float open(vec4 t){return 1.-smoothstep(.02,.34,t.a);}
vec4 region(vec3 a,vec3 b,vec3 c,vec3 d){vec3 mean=(a+b+c+d)*.25;
vec3 variance=max((a*a+b*b+c*c+d*d)*.25-mean*mean,vec3(0.));
float q=1.+dot(variance,vec3(.3,.5,.2))*180.,w=1./(q*q);return vec4(mean*w,w);}

vec3 sky(vec3 d){
  float e=degrees(asin(clamp(d.z,-1.,1.))),bearing=degrees(atan(d.x,d.y));
  vec3 c=mix(haze,skyMid,smoothstep(-.2,3.6,e));c=mix(c,skyTop,smoothstep(2.2,11.,e));
  float near=max(dot(d,disc),0.);
  if(night>.5){
    // Stars keep to the clear upper sky; the moon carries a soft two-step halo.
    vec2 cell=vec2(bearing,e)*2.4,id=floor(cell);float star=hash(id+7.);
    vec2 spot=vec2(hash(id+19.),hash(id+43.))*.7+.15;
    c+=vec3(.80,.86,1.)*step(.60,star)*smoothstep(.085,.02,length((fract(cell)-spot)*vec2(cos(radians(e)),1.)))*(star-.45)*1.7*smoothstep(1.,4.5,e);
    c+=vec3(.16,.19,.34)*pow(near,260.)+vec3(.12,.13,.20)*pow(near,30.);
    float moon=smoothstep(.99981,.99985,near);
    c=mix(c,vec3(.98,.95,.84)*(1.-.10*smoothstep(.45,.7,noise(vec2(bearing,e)*2.7))),moon);
  }else c+=mix(vec3(.10,.09,.05)*pow(near,18.),vec3(.42,.20,.02)*pow(near,14.)+vec3(.5,.4,.2)*pow(near,300.),golden);
  if(e>-.4&&e<cloudSpan.y){
    vec4 t=textureLod(clouds,vec2((bearing+clock*.045)/cloudSpan.x,max(e,.03)/cloudSpan.y),0.);
    vec3 body=mix(cloudShade,cloudMid,smoothstep(.27,.45,t.r));body=mix(body,cloudLit,smoothstep(.55,.70,t.r));
    if(night>.5)body+=vec3(.13,.13,.16)*pow(near,40.)*t.r;
    body=mix(haze,body,smoothstep(-.6,3.2,e)*.86+.14);
    c=mix(c,body,t.a*(night>.5?.80:.97));
  }
  return c;
}
// Fogged water lies exactly on the linear path from the water paint to the haze.
float wet(vec3 c,out float fog){
  if(c.b<c.r+.03){fog=1.;return 0.;}
  vec3 w=waterLinear,h=hazeLinear,l=pow(c,vec3(2.2));
  fog=clamp(dot(l-w,h-w)/dot(h-w,h-w),0.,1.);
  return 1.-smoothstep(.022,.05,length(c-pow(mix(w,h,fog),vec3(1./2.2))));
}
vec3 lake(vec3 d,float fog,vec2 texel){
  float range=(waterLevel-eye.z)/min(d.z,-.004);
  vec2 place=eye.xy+d.xy*range,p=place*inkScale+inkOffset;range=length(d.xy)*range;
  // Ripples keep a readable size: two octaves crossfade as the water recedes.
  p=vec2(p.x*.82+p.y*.57,(p.y*.82-p.x*.57)*1.7);
  float level=log2(max(range,70.)/70.),octave=floor(level),size=2.7*exp2(octave),blend=smoothstep(.2,.8,fract(level));
  vec2 drift=vec2(clock*.35,-clock*.22);
  float ripple=mix(noise(p/size+drift),noise(p/(size*2.)+drift),blend);
  // The broad patches hand over in the last fifth of each octave: without it their size doubled along a visible seam.
  float broad=noise(p/(size*7.)-drift*.15),next=smoothstep(.8,1.,fract(level));
  if(next>0.)broad=mix(broad,noise(p/(size*14.)-drift*.15),next);
  vec3 body=mix(waterDeep,waterLight,smoothstep(.42,.58,broad)*.42+smoothstep(.52,.60,ripple)*.16);
  float graze=pow(1.-min(1.,-d.z/length(d)),5.);
  vec3 up=normalize(vec3(d.xy,-d.z*(1.+(ripple-.5)*.9)+(ripple-.5)*.02));
  vec3 c=mix(body,sky(up),clamp(graze*1.05+.06,0.,.88));
  // The far shore, mirrored about the first land above this pixel.
  float reach=0.,last=0.,skip;vec4 land;
  for(int i=0;i<8;i++){
    float step_=float(i+1);reach=(step_*step_*1.55+1.5)*pixelRatio;
    vec2 q=uv+vec2(0.,reach*texel.y);if(q.y>.999)break;
    land=at(q);
    if(open(land)>.5||(keepMarker>.5&&distance(q*resolution/pixelRatio,marker)<8.))break;
    if(wet(land.rgb,skip)<.5){
      float middle=(last+reach)*.5;if(wet(at(uv+vec2(0.,middle*texel.y)).rgb,skip)<.5)reach=middle;else last=middle;
      float edge=(last+reach)*.5;
      vec4 image=at(uv+vec2((ripple-.5)*5.*pixelRatio*texel.x,(edge*2.+2.+(ripple-.5)*edge*.5)*texel.y));
      float fade=1.-smoothstep(30.,96.,edge/pixelRatio);
      if(open(image)<.5&&wet(image.rgb,skip)<.5){
        vec3 mirrored=image.rgb;
        // Lamps and windows stretch into long warm strokes.
        if(night>.5)mirrored+=max(image.rgb-.42,0.)*1.9;
        c=mix(c,mirrored*mix(vec3(.80,.90,.98),vec3(1.),night),fade*(night>.5?.72:.52));
      }
      // A pale lip of light where the water meets the bank.
      c=mix(c,night>.5?vec3(.20,.27,.44):vec3(.93,.97,.93),(1.-smoothstep(1.2,3.6,edge/pixelRatio))*(night>.5?.4:.75));
      break;
    }
    last=reach;
  }
  // Glints gather on the path below the sun or the moon.
  vec2 flat_=normalize(d.xy),toward=normalize(disc.xy);float path=pow(max(dot(flat_,toward),0.),night>.5?90.:26.);
  float glint=smoothstep(.73,.79,ripple)*smoothstep(.40,.62,broad);
  c=mix(c,night>.5?vec3(.72,.78,.95):mix(vec3(1.,.99,.93),vec3(1.,.86,.66),golden),glint*(night>.5?.10+path*.75:.34+path*.55)*(1.-smoothstep(900.,3200.,range)*.7));
  c+=(night>.5?vec3(.16,.18,.26):vec3(.20,.15,.05)*(.5+golden))*path*smoothstep(.42,.62,ripple);
  return mix(c,haze,smoothstep(.0,1.,fog)*.8);
}
void main(){
  vec2 px=gl_FragCoord.xy/pixelRatio,texel=1./resolution,t=vec2(1.65*pixelRatio)*texel,detail=vec2(pixelRatio)*texel;
  vec4 o=at(uv);
  if(keepMarker>.5&&distance(px,marker)<6.4){result=vec4(o.rgb,1.);return;}
  vec3 d=normalize(ray+rayU*uv.x+rayV*uv.y);
  vec4 dn=at(uv+vec2(0.,detail.y)),ds=at(uv-vec2(0.,detail.y)),de=at(uv+vec2(detail.x,0.)),dw=at(uv-vec2(detail.x,0.));
  float clear=open(o)*.4+(open(dn)+open(ds)+open(de)+open(dw))*.15;
  vec3 c;
  if(clear>.995)c=sky(d);
  else{
    // Open sky holds no colour in the framebuffer: neighbours stand in for it.
    vec3 land=o.rgb;float solid=1.-open(o);
    if(solid<.99){vec4 sum=vec4(o.rgb,1.)*solid+vec4(dn.rgb,1.)*(1.-open(dn))+vec4(ds.rgb,1.)*(1.-open(ds))+vec4(de.rgb,1.)*(1.-open(de))+vec4(dw.rgb,1.)*(1.-open(dw));land=sum.rgb/max(sum.a,.05);}
    float fog,pool=d.z<-.004&&waterLevel>-9000.?wet(o.rgb,fog):0.;
    if(pool>.98)c=lake(d,fog,texel);
    else{
      vec4 n=at(uv+vec2(0.,t.y)),s=at(uv-vec2(0.,t.y)),e=at(uv+vec2(t.x,0.)),w=at(uv-vec2(t.x,0.));
      vec4 ne=at(uv+t),sw=at(uv-t),nw=at(uv+vec2(-t.x,t.y)),se=at(uv+vec2(t.x,-t.y));
      float received=(min(1.,1.-o.a*solid-(1.-solid))*2.+(1.-n.a)*(1.-open(n))+(1.-s.a)*(1.-open(s))+(1.-e.a)*(1.-open(e))+(1.-w.a)*(1.-open(w))
        +(1.-ne.a)*(1.-open(ne))+(1.-sw.a)*(1.-open(sw))+(1.-nw.a)*(1.-open(nw))+(1.-se.a)*(1.-open(se)))*.1;
      n.rgb=mix(n.rgb,land,open(n));s.rgb=mix(s.rgb,land,open(s));e.rgb=mix(e.rgb,land,open(e));w.rgb=mix(w.rgb,land,open(w));
      ne.rgb=mix(ne.rgb,land,open(ne));sw.rgb=mix(sw.rgb,land,open(sw));nw.rgb=mix(nw.rgb,land,open(nw));se.rgb=mix(se.rgb,land,open(se));
      vec4 paint=region(land,n.rgb,w.rgb,nw.rgb)+region(land,n.rgb,e.rgb,ne.rgb)+region(land,s.rgb,w.rgb,sw.rgb)+region(land,s.rgb,e.rgb,se.rgb);
      c=paint.rgb/max(paint.a,.001);
      float gradient=length(e.rgb-w.rgb)+length(n.rgb-s.rgb);
      c=mix(c,land,.30+smoothstep(.06,.24,gradient)*.62);
      float contour=smoothstep(.14,.55,length(de.rgb-dw.rgb)*(1.-open(de))*(1.-open(dw))+length(dn.rgb-ds.rgb)*(1.-open(dn))*(1.-open(ds)));
      float mark=clamp(received*1.9,0.,1.);
      // Light over open country: broad cloud shade and warm and cool patches, anchored to the map.
      vec2 place=(eye.xy+d.xy*(max(eye.z-groundLevel,60.)/max(-d.z,.03)))*inkScale+inkOffset;
      float level=smoothstep(-.02,-.09,d.z);
      // Bare ground is laid in two or three broad dry strokes, never one flat fill.
      float earth=(1.-smoothstep(.07,.15,length(land-ground)))*level;
      if(earth>.01){float dry=noise(place/vec2(34.,21.))*.6+noise(place/vec2(9.,15.))*.4;
        c=mix(c,c*(night>.5?vec3(.78,.90,1.04):vec3(.865,.945,.86)),smoothstep(.44,.56,dry)*.62*earth);
        c=mix(c,c*(night>.5?vec3(1.10,1.14,1.20):vec3(1.05,1.035,1.02)),smoothstep(.62,.70,dry)*.8*earth);}
      if(night<.5){
        float drift=noise(place/310.+clock*.012)*.65+noise(place/120.+clock*.02)*.35;
        c=mix(c,c*vec3(.80,.86,1.),smoothstep(.55,.70,drift)*level*.55*(1.-mark));
        c=mix(c,c*shadow*1.02,mark);
      }else c+=(c*vec3(1.1,.75,.35)+vec3(.20,.115,.035))*mark*mark;
      float l=lum(c);
      c*=mix(vec3(.93,.97,1.07),vec3(1.035,1.01,.955),smoothstep(.22,.74,l))*(1.-night)+night;
      c=mix(vec3(l),c,1.08);
      c*=1.-contour*(night>.5?.16:.24)*vec3(.72,.90,.62);
      c*=.985+noise(px*.06)*.03;
      // Distant ground and roofs step back into blue air.
      float range=max(eye.z-groundLevel,60.)/max(-d.z,.004);
      c=mix(c,haze,smoothstep(280.,3400.,range)*smoothstep(.10,-.02,d.z)*(night>.5?.30:.60));
      if(night>.5){
        // Lantern glow: only lit panes and lamps pass the threshold.
        // The inner ring reuses the brush samples; only four outer ones are read again.
        if(keepMarker<.5||distance(px,marker)>9.){
          vec3 halo=n.rgb*smoothstep(.42,.75,lum(n.rgb))+s.rgb*smoothstep(.42,.75,lum(s.rgb))+e.rgb*smoothstep(.42,.75,lum(e.rgb))+w.rgb*smoothstep(.42,.75,lum(w.rgb));
          for(int i=0;i<4;i++){float a=float(i)*1.5708+.98;vec2 r=vec2(cos(a),sin(a))*5.;
            vec3 q=at(uv+r*pixelRatio*texel).rgb;halo+=q*smoothstep(.42,.75,lum(q))*.6;}
          c+=halo*vec3(.105,.077,.048);
        }
      }
      if(pool>.02)c=mix(c,lake(d,fog,texel),pool);
    }
    if(clear>.01)c=mix(c,sky(d),clear);
  }
  c=mix(c,c*vec3(1.09,.985,.86)+vec3(.018,.004,.0),golden*.85);
  result=vec4(clamp(c,0.,1.),1.);
}`;

export const VEDUTA_ANIME_FINISH_COLORS = Object.freeze(['waterLinear', 'hazeLinear', 'haze', 'skyTop', 'skyMid', 'cloudLit', 'cloudMid', 'cloudShade', 'waterDeep', 'waterLight', 'shadow', 'ground']);
