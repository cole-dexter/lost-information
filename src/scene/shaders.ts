// Coordinates are shared by the continuous surface and its individually moving
// samples. The colours here are for the installation only, never for inspection.
const common = `
  uniform float uTime, uPacked, uHero, uWing, uRadius;
  uniform vec2 uSize;
  uniform sampler2D uPlate;
  float hash(vec2 p) {
    vec3 p3=fract(vec3(p.xyx)*.1031);
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
  }
  float erosion(vec2 p) {
    float curvy=.055*sin(p.y*14.+1.7)+.033*cos(p.y*27.);
    float outer=smoothstep(.49,.91,p.x+curvy);
    return (.98*outer*uHero)*uWing;
  }
  vec3 form(vec2 p) {
    vec2 r=(p-.5)*uSize;
    float wing=abs(r.x);
    float angle=uWing*(.25+.060*sin(.84*uTime)+.045*cos(r.y*3.+uTime*.61));
    float depth=sin(angle)*wing+uWing*(.065*sin(wing*4.7+r.y)+.083*cos(r.y*1.75));
    return vec3(r.x*cos(angle),r.y+uWing*(.125*wing*wing-.04),depth);
  }
  vec3 illuminate(vec3 c,vec2 p){
    float cold=smoothstep(.09,.42,c.b-c.r);
    vec3 blue=c*vec3(.93,1.055,1.08)+vec3(.036,.03,.055);
    vec3 dark=c*vec3(.65,.74,.92)+vec3(.004,.016,.04);
    float reflection=.08*pow(max(0.,cos(9.*p.x-5.*p.y+.52*sin(uTime*.66))),4.);
    return mix(c, mix(dark,blue,cold)+reflection*vec3(.14,.52,.88)*cold,uWing);
  }
`

export const surfaceVertex =
  common +
  `
  varying vec2 vUv;
  void main(){
    vUv=uv;
    vec3 p=form(uv);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }
`
export const surfaceFragment =
  common +
  `
  varying vec2 vUv;
  void main(){
    vec4 tex=texture2D(uPlate,vUv);
    if(tex.a<.04)discard;
    vec2 cell=floor(vUv*vec2(208.,156.));
    float rnd=hash(cell);
    float edge=erosion(vUv);
    float pack=smoothstep(.015,.38,uPacked);
    float amount=edge*.97+pack;
    if(rnd<amount)discard;
    vec3 col=illuminate(tex.rgb,vUv);
    col+=(1.-smoothstep(.0,.11,rnd-amount))*vec3(.4,.83,.96)*min(1.,amount*4.);
    gl_FragColor=vec4(col,tex.a*(1.-smoothstep(.55,1.,edge)*.8));
  }
`

export const particleVertex =
  common +
  `
  uniform float uScale, uPointGain;
  attribute vec3 seed;
  attribute vec3 sampleColor;
  varying vec4 vColour;
  varying float vGlint;
  varying float vSoft;
  void main(){
    vec2 p=position.xy;
    float a=seed.x;
    float b=seed.y;
    float c=seed.z;
    float time=uTime;
    float edge=erosion(p);
    float torn=smoothstep(.0,.76,edge+.17*b-.12);
    float visibility=max(smoothstep(.035,.26,uPacked),torn);
    if(visibility<.001){
      gl_Position=vec4(2.,2.,2.,1.);
      gl_PointSize=1.;
      return;
    }
    float distant=step(.935,a);
    float loss=smoothstep(.16*a,.69+.30*a,uPacked);
    vec3 home=form(p);
    vec3 flight=vec3(1.64*b*b+.08,(c-.44)*1.03+.21*b,(a-.54)*1.44);
    float sweep=sin(p.y*23.+b*3.6+time*.34);
    flight.y+=.085*sweep+.048*sin(3.*a+time*.55);
    flight.x+=.062*sin(time*.48+16.*c);
    float drift=(.13+.87*a)*torn;
    vec3 pos=home+flight*drift;
    pos+=.8*distant*drift*vec3(b-.12,c-.39,a*1.45);
    float phi=6.28318*a+time*.155+2.1*loss;
    float z=2.*b-1.;
    float xy=sqrt(1.-z*z);
    float radius=uRadius*pow(c,.3333);
    vec3 core=vec3(cos(phi)*xy,z,sin(phi)*xy)*radius;
    float swing=sin(loss*3.14159265);
    pos=mix(pos,core,loss);
    pos+=swing*vec3(.26*sin(phi*4.+b),.33*cos(phi*2.+b),c-.2);
    vec4 viewPos=modelViewMatrix*vec4(pos,1.);
    gl_Position=projectionMatrix*viewPos;
    float hot=step(.88,c);
    float size=mix(.005,.015,b*b)+.022*pow(c,15.)+.027*distant*pow(b,4.);
    size*=mix(1.,.58,loss);
    size+=.003*sin(time*.65+42.*a);
    gl_PointSize=clamp(size*uScale*uPointGain/(-viewPos.z),1.,21.);
    vec3 colour=illuminate(sampleColor,p);
    vec3 ice=mix(vec3(.09,.47,.86),vec3(.63,.96,1.),a);
    colour=mix(colour,ice,.18+.49*hot+.2*loss);
    colour=mix(colour,vec3(.95,.94,.81),.68*step(.966,c));
    colour+=.24*hot;
    float alpha=visibility*(.42+.57*b)*(.92+.08*cos(a*123.+time));
    vColour=vec4(colour,alpha);
    vGlint=hot;
    vSoft=distant*b;
  }
`
export const particleFragment = `
  varying vec4 vColour;
  varying float vGlint;
  varying float vSoft;
  void main(){
    vec2 p=abs(gl_PointCoord-.5)*2.;
    float border=max(p.x,p.y);
    float alpha=1.-smoothstep(.85,1.,border)*.65;
    alpha*=mix(1.,.37*(1.-smoothstep(.18,1.,length(p))),vSoft);
    vec3 col=vColour.rgb*(1.-border*.15)+vGlint*.11;
    gl_FragColor=vec4(col,alpha*vColour.a);
  }
`
export const dustVertex = `
  attribute vec3 seed;
  uniform float uTime, uScale;
  varying vec3 vDust;
  void main(){
    vec3 p=position+vec3(.09*sin(uTime*.11+seed.x*50.),.06*cos(seed.z*12.+uTime*.17),0.);
    vec4 v=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*v;
    gl_PointSize=clamp((.003+.012*pow(seed.x,4.)+step(.99,seed.z)*.035)*uScale/(-v.z),1.,28.);
    vDust=vec3(seed.x,.55+.38*sin(uTime*.41+seed.z*21.),seed.z);
  }
`
export const dustFragment = `
  varying vec3 vDust;
  void main(){
    float d=length(gl_PointCoord-.5)*2.;
    float alpha=(1.-smoothstep(.025,1.,d))*vDust.y*mix(.22,.96,vDust.x);
    vec3 colour=mix(vec3(.28,.6,.86),vec3(.9,.89,.76),step(.81,vDust.z));
    gl_FragColor=vec4(colour,alpha);
  }
`
