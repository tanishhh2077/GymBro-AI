// The body's drawing programs (GLSL, the graphics chip's own language). Kept close to the approved mockup, because small
// changes here change the look. The heart and brain are blended over the body; the floor, rack and bar have their own pair.

const HEAD = `#version 300 es
precision highp float;precision highp int;`;

const HANG = `
uniform vec3 nk,turn,sway;
// the head turns on the neck: turn is how far sideways, how far down, and the height of the neck; nk is the base of the neck
vec3 swing(vec3 q,float w){float a=turn.x*w,b=turn.y*w,c=cos(b),s=sin(b);q=vec3(q.x,c*q.y-s*q.z,s*q.y+c*q.z);c=cos(a);s=sin(a);return vec3(c*q.x+s*q.z,q.y,c*q.z-s*q.x);}
float neck(vec3 p){return smoothstep(0.,turn.z*1.05,p.y-nk.y+.75*(p.z-nk.z))*smoothstep(-.06,0.,p.y-nk.y)*(1.-smoothstep(.10,.15,abs(p.x-nk.x)));}
// hair trails behind the head: free is how far along the lock this point is, over 128 for the ponytail. sway holds the ponytail's drift (x, z) and how far the short hair lags (y)
vec3 trail(vec3 p,float free,float id){float k=free*255.;
 if(k>127.5){float w=(k-128.)/127.;w=w*(.25+.75*w);p.xz+=sway.xz*w;p.y+=dot(sway.xz,sway.xz)*w*2.4;return p;}
 k=min(1.,k/100.);k*=k*(.45+.9*id);return p+vec3(p.z-nk.z,0.,nk.x-p.x)*sway.y*k;}
`;

const GEO = `
uniform vec3 lo,size;uniform mat4 M,VP,LVP;uniform float pose,breath;
vec3 place(vec3 a,vec3 b,vec3 n,float w){
 float k=clamp(pose*1.25-w*.25,0.,1.);k=k*k*(3.-2.*k);
 vec3 p=lo+size*mix(a,b,k);
 vec3 c=p-vec3(0.,size.y*.735,.04);
 float ch=exp(-dot(c*vec3(5.,6.5,5.),c*vec3(5.,6.5,5.)));
 return p+(n*.006+vec3(0.,.003,.002))*ch*breath;}
${HANG}float kpose(float w){float k=clamp(pose*1.25-w*.25,0.,1.);return k*k*(3.-2.*k);}`;

// the standing figure, and the pose it wakes up from
export const VS = HEAD + GEO + `
layout(location=0)in vec3 a0;layout(location=1)in vec3 a1;layout(location=2)in vec3 n0;layout(location=3)in vec3 n1;layout(location=4)in vec3 at;layout(location=6)in vec2 mu;layout(location=7)in vec2 mv;layout(location=8)in vec4 fib;uniform float on[10];out float U;out vec4 B;out vec3 H;
out vec3 P,N,O;out vec3 A;out vec4 L;
void main(){vec3 n=mix(n0,n1,kpose(at.y));vec3 p=place(a0,a1,n,at.y);O=lo+size*a1;int gi=int(mu.y*255.+.5);float hw=gi==11||gi==13?1.:neck(p);vec3 pv=nk+vec3(0.,turn.z*.5,.02);p=pv+swing(p-pv,hw);n=swing(n,hw);if(gi==13)p=trail(p,mu.x,mv.x);vec4 w=M*vec4(p,1.);U=gi<10?mu.x*mix(on[int(mv.x*255.+.5)],on[gi],mv.y):0.;H=gi<10?vec3(0.):gi==11?vec3(1.,mu.x,1.):gi==13?vec3(1.,mv.y,3.+floor(mv.x*255.+.5)):vec3(mu.x,0.,gi==12?-1.:0.);P=w.xyz;N=mat3(M)*n;A=at;L=LVP*vec4(w.xyz+N*.004,1.);B=fib;gl_Position=VP*w;}`;

// someone's own shape: the body it was, the body it is becoming and how far along. O is the sculpted figure, which the hair is drawn on
export const VS_SHAPE = HEAD + `uniform vec3 lo,size;uniform mat4 M,VP,LVP;uniform float pose;` + HANG + `
layout(location=0)in vec3 a0;layout(location=1)in vec3 a1;layout(location=2)in vec3 n0;layout(location=3)in vec3 n1;layout(location=4)in vec3 at;layout(location=5)in vec3 rest;layout(location=6)in vec2 mu;layout(location=7)in vec2 mv;layout(location=8)in vec4 fib;layout(location=9)in float s0;layout(location=10)in float s1;uniform float on[10];out float U;out vec4 B;out vec3 H;
out vec3 P,N,O;out vec3 A;out vec4 L;
void main(){vec3 n=mix(n0,n1,pose);vec3 p=mix(a0,a1,pose);O=lo+size*rest;int gi=int(mu.y*255.+.5);if(gi==13)p=trail(p,mu.x,mv.x);vec4 w=M*vec4(p,1.);U=gi<10?mu.x*mix(on[int(mv.x*255.+.5)],on[gi],mv.y):0.;H=gi<10?vec3(0.):gi==11?vec3(1.,mu.x,1.):gi==13?vec3(1.,mv.y,3.+floor(mv.x*255.+.5)):vec3(mu.x,0.,gi==12?-1.:0.);P=w.xyz;N=mat3(M)*n;A=vec3(mix(s0,s1,pose),at.yz);L=LVP*vec4(w.xyz+N*.004,1.);B=fib;gl_Position=VP*w;}`;

export const FS_DEPTH = HEAD + `out vec4 c;void main(){c=vec4(0.,0.,0.,1.);}`;

const COMMON = `
in float U;in vec4 B;in vec3 H;uniform vec3 glow,ho,hx;
in vec3 P,N,O;in vec3 A;in vec4 L;out vec4 col;
uniform vec3 eye;uniform float front,settle;uniform highp sampler2DShadow sh;uniform highp sampler2DArray chart;
float shadow(){vec3 s=L.xyz*.5+.5;if(any(lessThan(s.xy,vec2(.004)))||any(greaterThan(s.xy,vec2(.996))))return 1.;float r=0.,z=s.z-.0016;const float q=3.4/1536.;r=texture(sh,vec3(s.xy,z))+texture(sh,vec3(s.xy+vec2(q,q),z))+texture(sh,vec3(s.xy+vec2(-q,q),z))+texture(sh,vec3(s.xy+vec2(q,-q),z))+texture(sh,vec3(s.xy+vec2(-q,-q),z));if(r<.001||r>4.999)return r/5.;for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++)if(i*i+j*j!=0&&i*i+j*j!=8)r+=texture(sh,vec3(s.xy+vec2(i,j)*1.7/1536.,z));return r/25.;}
float cloth(){float g=(A.z*255.-128.)/127.;float f=max(fwidth(g),.002);return smoothstep(-f,f,g);}
float seam(){float g=(A.z*255.-128.)/127.;return exp(-pow((g-.13)/.05,2.));}
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}`;

const HAIR = `
float grain(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vh(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);i=mod(i,1024.);vec2 j=mod(i+1.,1024.);return mix(mix(grain(i),grain(vec2(j.x,i.y)),f.x),mix(grain(vec2(i.x,j.y)),grain(j),f.x),f.y);}
float lines(vec2 p){float w=length(vec2(dFdx(p.x),dFdy(p.x))),a=1.-smoothstep(.35,.95,w),b=1.-smoothstep(.35,.95,w*2.3),c=1.-smoothstep(.35,.95,w*.33);return .5+(vh(p*vec2(.33,.6)+31.)-.5)*.55*c+(vh(p)-.5)*.75*a+(vh(p*vec2(2.3,1.6)+7.)-.5)*.5*b;}
float strands(){
 if(H.x<.01||ho.y<-1.)return .5;
 if(H.z>2.5)return lines(vec2(H.y*6.+(H.z-3.)*17.,O.y/.05+(H.z-3.)*5.));
 if(H.z>.5)return lines(vec2(H.y*46.,O.y/.035));
 vec3 q=O-ho;
 if(dot(hx,hx)>.1){vec3 e2=cross(hx,vec3(1.,0.,0.));float a=atan(dot(q,vec3(1.,0.,0.)),dot(q,e2)),d=length(q);a+=.05*sin(d*38.);float pr=length(q-hx*dot(q,hx));return mix(.5,lines(vec2(a*50.+200.,d/.035)),smoothstep(.022,.060,pr));}
 float x=abs(q.x),t=1.-smoothstep(.036,.066,-q.y+.10*max(x-.045,0.)+.10*max(-.05-q.z,0.));
 float top=lines(vec2((q.x+.05*sin(q.z*16.)+.12*q.z)/.0019+90.,q.z/.030+40.)),r=atan(q.x,q.z+.01);
 float side=lines(vec2(r*88.+q.y*110.+300.,q.y/.0042+50.));
 return mix(side,top,t);}
vec3 comb(vec3 n,float h){vec3 a=dFdx(P),b=dFdy(P),r=cross(b,n),s=cross(n,a);float d=dot(a,r);return normalize(abs(d)*n-sign(d)*(dFdx(h)*r+dFdy(h)*s));}`;

// skin, clothes, hair and lit muscle
export const FS_SCULPT = HEAD + COMMON + HAIR + `
const vec3 ember=vec3(.17,.011,.008),skin=vec3(.17,.16,.15),wear=vec3(.018),kc=vec3(1.5,1.38,1.2),am0=vec3(.02,.02,.022),am1=vec3(.05),rc=vec3(1.35,1.25,1.1);const float mood=.55;
float ggx(vec3 n,vec3 l,vec3 v,float a){vec3 h=normalize(l+v);float d=max(dot(n,h),0.);a*=a;float q=d*d*(a*a-1.)+1.;return a*a/(3.1416*q*q)*.25;}
void main(){
 vec3 n=normalize(N),v=normalize(eye-P);float ao=A.x,cl=cloth();
 bool fc=H.z<-.002;float st=fc?.5:strands(),hq=fc?H.x:smoothstep(.12,.88,H.x+(st-.5)*1.1*(1.-H.z)*step(.03,H.x)*(1.-H.x)*2.),hs=fc?0.:smoothstep(.45,.95,H.x);n=comb(n,(st-.5)*.00062*hs);vec3 alb=mix(skin,wear,cl);alb=mix(alb,vec3(.040,.034,.029)*(1.+(st-.5)*1.1*hs),hq*.94);ao=mix(ao,ao*(.80+.40*st),hs);alb*=mix(1.,.55,seam()*cl);float m=smoothstep(.05,.30,U);
 // red muscle under the skin: fibers that run the way the muscle pulls, a groove where two muscles meet, and ends that
 // sink back into the skin where the tendon is. B is the spot on the chart of fibers, looked up at every pixel
 float fb=.5,gr=0.;vec3 red=skin;
 if(m>.001){vec4 at=textureLod(chart,vec3(B.xy,floor(B.z+.5)),0.);
  // skin between two sheets of the chart has no place on either, so it is plain
  float whole=(1.-step(.01,fwidth(B.z)+abs(fract(B.z+.5)-.5)))*at.w,clear=whole*smoothstep(.06,.30,at.y),y=O.y+abs(O.x)*.3;
  fb=mix(.5,lines(vec2(at.x*21.+y*34.+100.,y/.045)),clear);float fine=mix(.5,lines(vec2(at.x*58.+y*70.+300.,y/.02)),clear);
  gr=(1.-smoothstep(.05,.55,at.y))*whole;float tn=smoothstep(.45,1.02,mix(B.w,at.z,whole)+(fb-.5)*.5)*(1.-cl);
  n=comb(n,((fb-.5)*.0013+(fine-.5)*.0005)*m*(1.-cl)*(1.-.6*tn)*(1.-gr));
  red=mix(ember,glow,clamp(.5+(fb-.5)*1.25+(fine-.5)*.7,0.,1.));red*=mix(1.,.34,gr)*mix(.5,1.,ao);
  float rim0=1.-smoothstep(.05,.55,U);red*=1.-.45*rim0;m*=1.-.98*tn;}
 alb=mix(alb,mix(red,wear+red*.09,cl),m);
 float rough=mix(mix(.50,.47,hq),.80,cl);
 vec3 key=normalize(vec3(-.95,.95,.42)),rim=normalize(vec3(.80,.30,-.72)),rim2=normalize(vec3(-.9,.05,-.65));
 float s=shadow();float kd=max(dot(n,key),0.);float open=smoothstep(.11,.30,ao);
 float a2=ao*ao;
 float ki=mix(.30,1.,mood),ri=mix(1.7,1.,mood);vec3 c=alb*kd*s*kc*mix(.18,1.,ao)*ki;
 c+=mix(vec3(1.7),vec3(1.5,1.2,1.05),m)*ggx(n,key,v,mix(rough,mix(.40,.8,cl),m))*kd*s*.42*ki;
 c+=alb*mix(am0,am1,n.y*.5+.5)*a2*1.15;
 c+=alb*pow(max(dot(n,rim),0.),1.3)*rc*1.35*ri*ao*open+ggx(n,rim,v,.42)*max(dot(n,rim),0.)*rc*1.5*ri*ao*open;
 c+=alb*pow(max(dot(n,rim2),0.),1.5)*rc*.8*mix(1.8,.6,mood)*ao;
 c+=1.5*red*m*mix(1.,.5,cl)*.05*ao*(.4+.6*max(dot(n,v),0.));
 // the light travels outward through the body
 float d=front-A.y;float on=smoothstep(-.02,.20,d);
 float fres=pow(1.-max(dot(n,v),0.),3.);
 vec3 sleep=alb*vec3(.012,.014,.02)*ao+vec3(.030,.040,.060)*fres*ao;
 c=mix(sleep,c,on);
 float edge=exp(-pow((d-.045)/.045,2.))*(1.-settle);
 c+=vec3(1.0,.88,.68)*edge*(.34+.5*ao)*(1.-.7*cl);
 c*=mix(.5,1.,smoothstep(-.02,.20,P.y));c*=1.-.82*smoothstep(.08,.75,-U);
 c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
 c=pow(clamp(c,0.,1.),vec3(1./2.2));
 col=vec4(c+(hash(gl_FragCoord.xy)-.5)/200.,1.);}`;

export const VS_HEART = HEAD + `
layout(location=0)in vec3 a;layout(location=1)in vec3 n;uniform mat4 M,VP;uniform vec3 hc;uniform float hs;out vec3 P,N;out float Y;
void main(){vec4 w=M*vec4(hc+a*hs,1.);P=w.xyz;Y=a.y;N=mat3(M)*n;gl_Position=VP*w;}`;

export const FS_HEART = HEAD + `in vec3 P,N;in float Y;uniform float fl;out vec4 c;uniform vec3 eye,ca,cb,cr;uniform float ha;
void main(){vec3 n=normalize(N),v=normalize(eye-P);float k=max(dot(n,normalize(vec3(-.6,.8,.7))),0.),f=pow(1.-max(dot(n,v),0.),2.);
float e=max(dot(n,v),0.);vec3 q=mix(ca,cb,k)+cr*f*.25;c=vec4(q,ha*smoothstep(.0,.55,e)*mix(1.,smoothstep(-.70,-.18,Y),fl));}`;

export const VS_HALO = HEAD + `uniform mat4 M,VP;uniform vec3 hc;uniform float hs,asp;out vec2 u;
void main(){u=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vec4 p=VP*M*vec4(hc,1.);p.xy+=u*hs*2.5*vec2(1.,asp)*VP[0][0];gl_Position=p;}`;

export const FS_HALO = HEAD + `in vec2 u;out vec4 c;uniform float ha;uniform vec3 ct;void main(){float d=dot(u,u);float a=exp(-d*4.2)*(1.-smoothstep(.6,1.,d));c=vec4(mix(vec3(1.),ct,a*min(1.,ha*1.25)),1.);}`;

export const VS_BG = HEAD + `out vec2 u;void main(){u=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(u*2.-1.,.9999,1.);}`;

export const FS_BG = HEAD + `in vec2 u;out vec4 c;uniform vec3 b0,b1;uniform vec3 spot;uniform float asp;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 d=(u-spot.xy)*vec2(asp,1.);float k=exp(-dot(d,d)*5.5)*spot.z;c=vec4(mix(b0,b1,k)+(h(gl_FragCoord.xy)-.5)/170.,1.);}`;

// a lift: each point sits between two key poses. O is the same spot on the standing figure, which the fibers are drawn on
export const VS_CLIP = HEAD + HANG + `
uniform vec3 lo,size,slo,ssize;uniform mat4 M,VP,LVP;uniform float pose;uniform float on[10];
layout(location=0)in vec3 a0;layout(location=1)in vec3 a1;layout(location=2)in vec3 n0;layout(location=3)in vec3 n1;layout(location=4)in vec3 at;layout(location=6)in vec2 mu;layout(location=5)in vec3 rest;layout(location=7)in vec2 mv;layout(location=8)in vec4 fib;out float U;out vec4 B;out vec3 H;
out vec3 P,N,O;out vec3 A;out vec4 L;
void main(){vec3 n=mix(n0,n1,pose);vec3 p=lo+size*mix(a0,a1,pose);O=slo+ssize*rest;int gi=int(mu.y*255.+.5);if(gi==13)p=trail(p,mu.x,mv.x);vec4 w=M*vec4(p,1.);U=gi<10?mu.x*mix(on[int(mv.x*255.+.5)],on[gi],mv.y):0.;B=fib;H=gi<10?vec3(0.):gi==11?vec3(1.,mu.x,1.):gi==13?vec3(1.,mv.y,3.+floor(mv.x*255.+.5)):vec3(mu.x,0.,gi==12?-1.:0.);P=w.xyz;N=mat3(M)*n;A=at;L=LVP*vec4(w.xyz+N*.004,1.);gl_Position=VP*w;}`;

export const FS_CLIP = FS_SCULPT.replace('c*=mix(.5,1.,smoothstep(-.02,.20,P.y));', 'c*=.92;');

export const VS_PROP = HEAD + `
uniform mat4 M,VP,LVP;uniform vec3 move;layout(location=0)in vec3 a;layout(location=1)in vec3 n;layout(location=2)in vec3 k;out vec3 P,N,Q,K;out vec4 L;
void main(){Q=a;K=k;vec4 w=M*vec4(a+move,1.);P=w.xyz;N=mat3(M)*n;L=LVP*vec4(w.xyz+N*.006,1.);gl_Position=VP*w;}`;

export const FS_PROP = HEAD + `
in vec3 P,N,Q,K;in vec4 L;out vec4 c;uniform vec3 eye;uniform highp sampler2DShadow sh;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec3 n=normalize(N),v=normalize(eye-P),s=L.xyz*.5+.5;float r=0.,d=length(P.xz),e=min(min(s.x,1.-s.x),min(s.y,1.-s.y));bool fl=Q.y<.0005&&n.y>.9,rk=!fl&&Q.z<-.4;
 // the further a shadow falls, the softer and fainter it gets, so it never ends in an edge
 float wide=fl?1.6+7.*smoothstep(.15,1.3,d):rk?7.:2.2,j=h(gl_FragCoord.xy)*6.283;if(e<=0.||fl&&d>1.25)r=1.;else{mat2 tw=mat2(cos(j),sin(j),-sin(j),cos(j));for(int i=-2;i<=2;i+=2)for(int k=-2;k<=2;k+=2)r+=texture(sh,vec3(s.xy+tw*vec2(i,k)*wide/1536.,s.z-.002));if(r<.001||r>8.999)r/=9.;else{for(int i=-2;i<=2;i++)for(int k=-2;k<=2;k++)if((i&1)+(k&1)>0)r+=texture(sh,vec3(s.xy+tw*vec2(i,k)*wide/1536.,s.z-.002));r/=25.;}}
 r=mix(1.,r,smoothstep(.0,.10,e));if(fl)r=mix(r,1.,smoothstep(.25,1.25,d));if(rk)r=mix(r,1.,.6);
 vec3 key=normalize(vec3(-.95,.95,.42));vec3 a=K;
 if(fl){vec2 g=abs(fract(Q.xz+.5)-.5);float e=fwidth(Q.x)+fwidth(Q.z);a*=mix(.55,1.,smoothstep(.0,.008+e,min(g.x,g.y)));a*=.85+.3*h(floor(Q.xz*260.));}
 float kd=max(dot(n,key),0.);vec3 q=a*(kd*r*vec3(1.08,1.,.88)*1.15+vec3(.165,.160,.150)*(n.y*.35+.65));
 vec3 hv=normalize(key+v);q+=vec3(.5)*pow(max(dot(n,hv),0.),40.)*r*(fl?.02:.55);q+=a*pow(1.-max(dot(n,v),0.),3.)*(fl?.1:.8);
 if(fl)q=mix(q,vec3(.0125,.0120,.0112),smoothstep(.7,3.1,d));
 q=q*(2.51*q+.03)/(q*(2.43*q+.59)+.14);c=vec4(pow(clamp(q,0.,1.),vec3(1./2.2))+(h(gl_FragCoord.xy)-.5)/200.,1.);}`;

// a soft pool of light under a standing figure, with its own shadow in it
export const FS_POOL = HEAD + `
in vec3 P,N,Q,K;in vec4 L;out vec4 c;uniform vec3 eye;uniform float front;uniform highp sampler2DShadow sh;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec3 s=L.xyz*.5+.5;float r=0.,d=length(P.xz*vec2(1.,P.z>0.?1.5:1.)),e=min(min(s.x,1.-s.x),min(s.y,1.-s.y));
 float wide=2.+9.*smoothstep(.1,.8,d),j=h(gl_FragCoord.xy)*6.283;mat2 tw=mat2(cos(j),sin(j),-sin(j),cos(j));for(int i=-2;i<=2;i+=2)for(int k=-2;k<=2;k+=2)r+=texture(sh,vec3(s.xy+tw*vec2(i,k)*wide/1536.,s.z-.003));if(r<.001||r>8.999)r/=9.;else{for(int i=-2;i<=2;i++)for(int k=-2;k<=2;k++)if((i&1)+(k&1)>0)r+=texture(sh,vec3(s.xy+tw*vec2(i,k)*wide/1536.,s.z-.003));r/=25.;}
 r=mix(1.,r,smoothstep(.0,.10,e)*(1.-smoothstep(.25,.80,d)));float a=exp(-d*d*4.6)*(1.-smoothstep(.75,1.05,d))*mix(.12,1.,r)*clamp(front,0.,1.);
 c=vec4(vec3(.30,.285,.25),a*.62+(h(gl_FragCoord.xy+7.)-.5)/160.*step(.004,a));}`;

/** For the shadow only the place of each point matters, so the rest of the work is dropped. */
export const placeOnly = (vertex: string) => vertex
  .replace(/n=swing\(n,hw\);/, '')
  .replace(/vec4 w=M\*vec4\(p,1\.\);[\s\S]*$/, 'gl_Position=VP*M*vec4(p,1.);}');
