// The drawing programs (GLSL, the graphics chip's own language) for the page's detailed figure. The metal is lit by a
// small imagined photo studio, so it reflects windows of light with shape to them instead of one even shine.

const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2DShadow;precision highp sampler3D;precision highp sampler2DArray;`;

// hair trails behind the head: free is how far along the lock a point is, over 128 for the ponytail. sway holds the
// ponytail's drift (x, z) and how far the short hair lags (y)
const MOVE = `
uniform vec3 lo,size,nk,sway;uniform mat4 M,VP,LVP;
vec3 trail(vec3 p,float free,float id){float k=free*255.;
 if(k>127.5){float w=(k-128.)/127.;w=w*(.25+.75*w);p.xz+=sway.xz*w;p.y+=dot(sway.xz,sway.xz)*w*2.4;return p;}
 k=min(1.,k/100.);k*=k*(.45+.9*id);return p+vec3(p.z-nk.z,0.,nk.x-p.x)*sway.y*k;}`;
// what the surface program needs: U how lit the muscle is, B where it is on the fiber chart, H hair, O the same spot on the standing figure
const SKIN = `
layout(location=4)in vec3 skin;layout(location=6)in vec2 mu;layout(location=7)in vec2 mv;layout(location=8)in vec4 fib;uniform float on[10];
out float U;out vec4 B,L;out vec3 H,P,N,O,A;
void dress(vec3 p,vec3 n,int gi,vec3 rest){vec4 w=M*vec4(p,1.);U=gi<10?mu.x*mix(on[int(mv.x*255.+.5)],on[gi],mv.y):0.;B=fib;A=skin;O=rest;
 H=gi<10?vec3(0.):gi==11?vec3(1.,mu.x,1.):gi==13?vec3(1.,mv.y,3.+floor(mv.x*255.+.5)):vec3(mu.x,0.,gi==12?-1.:0.);
 P=w.xyz;N=mat3(M)*n;L=LVP*vec4(P+N*.004,1.);gl_Position=VP*w;}`;

// standing, breathing, with a head that turns on its neck. The whole jaw goes with the skull, so the blend line slopes
// from under the chin up to the nape
export const STANDING = HEAD + MOVE + SKIN + `
uniform float breath,nd;uniform vec2 turn;
layout(location=1)in vec3 a1;layout(location=3)in vec3 n1;
vec3 swing(vec3 q,float w){float a=turn.x*w,b=turn.y*w,c=cos(b),s=sin(b);q=vec3(q.x,c*q.y-s*q.z,s*q.y+c*q.z);c=cos(a);s=sin(a);return vec3(c*q.x+s*q.z,q.y,c*q.z-s*q.x);}
float neck(vec3 p){return smoothstep(0.,nd*1.05,p.y-nk.y+.75*(p.z-nk.z))*smoothstep(-.06,0.,p.y-nk.y)*(1.-smoothstep(.10,.15,abs(p.x-nk.x)));}
void main(){vec3 n=n1,rest=lo+size*a1,c=(rest-vec3(0.,size.y*.735,.04))*vec3(5.,6.5,5.),p=rest+(n*.006+vec3(0.,.003,.002))*exp(-dot(c,c))*breath;
 int gi=int(mu.y*255.+.5);float w=gi==11||gi==13?1.:neck(p);vec3 pivot=nk+vec3(0.,nd*.5,.02);p=pivot+swing(p-pivot,w);n=swing(n,w);if(gi==13)p=trail(p,mu.x,mv.x);dress(p,n,gi,rest);}`;

// a lift: each point sits between two key poses. a5 is the standing figure, so the metal's grain stays put on the skin
export const LIFTING = HEAD + MOVE + SKIN + `
uniform float pose;uniform vec3 lo5,size5;
layout(location=0)in vec3 a0;layout(location=1)in vec3 a1;layout(location=2)in vec3 n0;layout(location=3)in vec3 n1;layout(location=5)in vec3 a5;
void main(){vec3 p=lo+size*mix(a0,a1,pose);int gi=int(mu.y*255.+.5);if(gi==13)p=trail(p,mu.x,mv.x);dress(p,mix(n0,n1,pose),gi,lo5+size5*a5);}`;

export const DEPTH = HEAD + `out vec4 c;void main(){c=vec4(0.,0.,0.,1.);}`;

const LIGHT = `
in vec4 L;uniform sampler2DShadow sh;
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec3 film(vec3 c){c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2))+(hash(gl_FragCoord.xy)-.5)/200.;}
// one window of light: how much of it a reflection sees, softer and dimmer the rougher the metal
float pane(vec3 r,vec3 to,vec2 wide,float soft){vec3 x=normalize(cross(vec3(0.,1.,0.),to)),y=cross(to,x);float z=dot(r,to);
 vec2 e=1./(1.+exp((abs(vec2(dot(r,x),dot(r,y)))/max(z,.05)-wide)/soft*3.2));
 return smoothstep(0.,.35,z)*e.x*e.y*min(1.,wide.x/soft*1.3)*min(1.,wide.y/soft*1.3);}
// the studio: a large window by the main light, a tall strip behind each shoulder, a dark floor
vec3 studio(vec3 r,vec3 key,float rough,float lit){float s=.16+rough*1.25;
 return mix(vec3(.010,.010,.011),vec3(.046,.044,.042),smoothstep(-.35,.9,r.y))
  +vec3(1.62,1.49,1.29)*pane(r,key,vec2(.34,.60),s)*lit
  +vec3(1.25,1.17,1.03)*pane(r,normalize(vec3(.86,.16,-.48)),vec2(.20,1.5),s)
  +vec3(.40,.40,.41)*pane(r,normalize(vec3(-.90,.05,-.44)),vec2(.16,1.3),s);}`;

const FIBRES = `
float vh(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);i=mod(i,1024.);vec2 j=mod(i+1.,1024.);return mix(mix(hash(i),hash(vec2(j.x,i.y)),f.x),mix(hash(vec2(i.x,j.y)),hash(j),f.x),f.y);}
float lines(vec2 p){float w=length(vec2(dFdx(p.x),dFdy(p.x))),a=1.-smoothstep(.35,.95,w),b=1.-smoothstep(.35,.95,w*2.3),c=1.-smoothstep(.35,.95,w*.33);return .5+(vh(p*vec2(.33,.6)+31.)-.5)*.55*c+(vh(p)-.5)*.75*a+(vh(p*vec2(2.3,1.6)+7.)-.5)*.5*b;}
float strands(){
 if(H.x<.01)return .5;
 if(H.z>2.5)return lines(vec2(H.y*6.+(H.z-3.)*17.,O.y/.05+(H.z-3.)*5.));
 if(H.z>.5)return lines(vec2(H.y*46.,O.y/.035));
 vec3 q=O-ho;
 if(dot(hx,hx)>.1){vec3 e2=cross(hx,vec3(1.,0.,0.));float a=atan(dot(q,vec3(1.,0.,0.)),dot(q,e2)),d=length(q);a+=.05*sin(d*38.);float pr=length(q-hx*dot(q,hx));return mix(.5,lines(vec2(a*50.+200.,d/.035)),smoothstep(.022,.060,pr));}
 float x=abs(q.x),t=1.-smoothstep(.036,.066,-q.y+.10*max(x-.045,0.)+.10*max(-.05-q.z,0.));
 float top=lines(vec2((q.x+.05*sin(q.z*16.)+.12*q.z)/.0019+90.,q.z/.030+40.)),r=atan(q.x,q.z+.01);
 return mix(lines(vec2(r*88.+q.y*110.+300.,q.y/.0042+50.)),top,t);}
vec3 comb(vec3 n,float h){vec3 a=dFdx(P),b=dFdy(P),r=cross(b,n),s=cross(n,a);float d=dot(a,r);return normalize(abs(d)*n-sign(d)*(dFdx(h)*r+dFdy(h)*s));}`;

/** Cast metal skin, dark hair, matte shorts, and red muscle that shows through the metal where it is lit. */
export const SURFACE = HEAD + `
in float U;in vec4 B;in vec3 H,P,N,O,A;out vec4 col;uniform mat4 M;uniform vec3 eye,key,ho,hx;uniform sampler3D grain;uniform sampler2DArray chart;` + LIGHT + `
const vec3 EMBER=vec3(.17,.011,.008),GLOW=vec3(.74,.085,.045);
float shadow(){vec3 s=L.xyz*.5+.5;if(any(lessThan(s.xy,vec2(.004)))||any(greaterThan(s.xy,vec2(.996))))return 1.;float r=0.;for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++)r+=texture(sh,vec3(s.xy+vec2(i,j)*1.7/1536.,s.z-.0016));return r/25.;}` + FIBRES + `
// a slow unevenness from the casting, then the fine grain a blasted surface keeps. xyz leans the surface, w is its height
vec4 casting(vec3 p){return (texture(grain,p*7.)-.5)*.16+(texture(grain,p.yzx*33.+.37)-.5)*.34+(texture(grain,p.zxy*97.+.71)-.5)*.9;}
void main(){
 vec3 n=normalize(N),v=normalize(eye-P);float ao=A.x,edge=(A.z*255.-128.)/127.,f=max(fwidth(edge),.002),cloth=smoothstep(-f,f,edge),seam=exp(-pow((edge-.13)/.05,2.));
 bool brow=H.z<-.002;float st=brow?.5:strands(),hair=brow?H.x:smoothstep(.12,.88,H.x+(st-.5)*1.1*(1.-H.z)*step(.03,H.x)*(1.-H.x)*2.),lock=brow?0.:smoothstep(.45,.95,H.x);
 // curves smaller than a pixel would sparkle, so they count as roughness
 vec3 dx=dFdx(n),dy=dFdy(n);float tight=min(.20,dot(dx,dx)+dot(dy,dy));
 n=comb(n,(st-.5)*.0005*lock);
 vec4 g=casting(O);n=normalize(n+mat3(M)*g.xyz*mix(.20,.10,max(hair,cloth)));
 float near=smoothstep(.02,.85,U),m=0.;vec3 red=vec3(0.);
 if(near>.001){vec4 at=textureLod(chart,vec3(B.xy,floor(B.z+.5)),0.);
  // skin between two sheets of the chart has no place on either, so it is plain
  float whole=(1.-step(.01,fwidth(B.z)+abs(fract(B.z+.5)-.5)))*at.w,groove=(1.-smoothstep(.05,.55,at.y))*whole,clear=whole*smoothstep(.06,.30,at.y),y=O.y+abs(O.x)*.3,
   fb=mix(.5,lines(vec2(at.x*21.+y*34.+100.,y/.045)),clear),fine=mix(.5,lines(vec2(at.x*58.+y*70.+300.,y/.02)),clear),tendon=smoothstep(.45,1.10,mix(B.w,at.z,whole)+(fb-.5)*.5)*(1.-cloth);
  // the red thins out along its fibers and sinks back into the metal, so it has no edge
  m=smoothstep(.10,.80,near+((fb-.5)*.55+(fine-.5)*.25)*(1.-near))*(1.-.93*tendon);
  n=comb(n,((fb-.5)*.0012+(fine-.5)*.0005)*near*(1.-cloth)*(1.-groove));
  red=mix(EMBER,GLOW,clamp(.42+(fb-.5)*1.3+(fine-.5)*.7,0.,1.))*mix(1.,.30,groove)*mix(.45,1.,ao);}
 float s=shadow(),kd=max(dot(n,key),0.),nv=max(dot(n,v),.001);
 float rough=mix(.36+g.w*.30+.16*(1.-ao),.44,hair);rough=mix(mix(rough,.86,cloth),.40,m*(1.-cloth));rough=min(1.,sqrt(rough*rough+tight*1.6));
 vec3 f0=mix(vec3(.50,.465,.415),vec3(.56,.52,.46),clamp(.5+g.w*1.4,0.,1.));
 f0=mix(mix(mix(f0,vec3(.13,.112,.095)*(.45+1.1*st),hair),vec3(.030),cloth),vec3(.060,.045,.04),m);
 vec3 base=mix(mix(vec3(.060,.055,.049),vec3(.020,.017,.015),hair),vec3(.016,.0155,.015)*(1.+g.w),cloth);
 base=mix(base*mix(1.,.55,seam*cloth),mix(red*1.35,vec3(.016)+red*.10,cloth),m);
 vec3 mirror=f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-nv,5.);
 float seen=clamp(pow(nv+ao,mix(2.2,1.2,rough))-1.+ao,0.,1.); // folds see less of the studio
 vec3 c=studio(reflect(-v,n),key,rough,mix(.10,1.,s)*smoothstep(-.25,.25,dot(n,key)))*mirror*seen*1.25;
 c+=base*(kd*s*vec3(1.5,1.38,1.18)*mix(.3,1.,ao)+mix(vec3(.06),vec3(.16,.157,.153),n.y*.5+.5)*ao*ao);
 c+=base*pow(max(dot(n,normalize(vec3(.80,.30,-.72))),0.),1.4)*vec3(1.2,1.12,1.)*ao;
 c+=red*m*mix(1.,.3,cloth)*.17*ao*(.35+.65*nv);
 col=vec4(film(c*mix(.5,1.,smoothstep(-.02,.30,P.y))),1.);}`;

export const IRON = HEAD + `
uniform mat4 M,VP,LVP;uniform vec3 move;layout(location=0)in vec3 a;layout(location=1)in vec3 n;layout(location=2)in vec3 k;out vec3 P,N,Q,K;out vec4 L;
void main(){Q=a;K=k;vec4 w=M*vec4(a+move,1.);P=w.xyz;N=mat3(M)*n;L=LVP*vec4(P+N*.006,1.);gl_Position=VP*w;}`;
/** The bar, plates and bench, lit by the same studio. The floor is only the shadow on it: the further it falls, the softer and fainter. */
export const IRON_SURFACE = HEAD + `
in vec3 P,N,Q,K;out vec4 c;uniform vec3 eye,key;uniform float floorShade;` + LIGHT + `
void main(){vec3 n=normalize(N),v=normalize(eye-P),s=L.xyz*.5+.5;float r=0.,d=length(P.xz);bool ground=Q.y<.0005&&n.y>.9&&K.x<0.;
 float e=min(min(min(s.x,1.-s.x),min(s.y,1.-s.y)),(1.-s.z)*4.),wide=ground?1.6+7.*smoothstep(.15,1.3,d):2.2,j=hash(gl_FragCoord.xy)*6.283;mat2 tw=mat2(cos(j),sin(j),-sin(j),cos(j));
 for(int i=-2;i<=2;i++)for(int k=-2;k<=2;k++)r+=texture(sh,vec3(s.xy+tw*vec2(i,k)*wide/1536.,s.z-.002));r=mix(1.,r/25.,smoothstep(0.,.10,e));
 if(ground){c=vec4(0.,0.,0.,(1.-r)*floorShade*(1.-smoothstep(.25,1.35,d)));return;}
 bool steel=K.x>.2;float rough=steel?.30:.62,nv=max(dot(n,v),.001);vec3 f0=steel?K:vec3(.045),mirror=f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-nv,5.);
 vec3 q=studio(reflect(-v,n),key,rough,mix(.12,1.,r)*smoothstep(-.25,.25,dot(n,key)))*mirror*1.25;
 if(!steel)q+=K*(max(dot(n,key),0.)*r*vec3(1.5,1.38,1.18)+vec3(.20)*(n.y*.35+.65));
 c=vec4(film(q),1.);}`;

