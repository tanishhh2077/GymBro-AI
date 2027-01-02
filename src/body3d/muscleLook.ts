import { CHART, FOLD, folded, TURN } from './fibres';

/** The sheets of the trunk. */
const trunk = Array.from({ length: CHART.sheets - 1 }, (_, i) => i + 1).filter(folded);
const TRUNK = `bool trunk(float s){return ${trunk.map(s => `s==${s}.`).join('||')};}\n`, AROUND = (2 * Math.PI * TURN).toFixed(5);

/** Hands a point's place on the chart to the surface program: B is the place across on two sheets, on a limb as a direction
 * so that it closes without a seam, D the place up and how much of each shows,
 * C which sheets, the side it is on and how far from their edge. U is then how lit the brighter of the two is. The crease
 * under the chest belongs to no muscle, but with the chest and the waist both lit it must not stay a bare strip. */
export const LAID = `out vec4 B,C,D;${TRUNK}float lit(float s){return on[s>9.5?8:int(s)];}
vec2 facing(float u,float s){float a=(u-.5)*${AROUND};return trunk(s)?vec2(u,0.):vec2(cos(a),sin(a));}
void lay(vec4 f){vec3 k=floor((f.xyz+4.)/8.);float side=k.y/100.-1.;f.xyz-=8.*k;B=vec4(facing(f.x,k.x),facing(f.z,k.z));C=vec4(k.x,k.z,side,abs(side));vec2 l=vec2(lit(k.x),lit(k.z));float most=max(max(l.x,l.y),.001);if(k.x>0.)U=max(mu.x*most,min(k.x,k.z)>4.5&&min(k.x,k.z)<6.5&&max(k.x,k.z)==9.?min(l.x,l.y):0.);D=vec4(f.yw,l/most*(k.x==k.z?vec2(1.):smoothstep(.25,.5,vec2(.5-side*.5,.5+side*.5))));}
`;

/** The fine lines of hair and muscle, for both surface programs. They expect vh(). */
export const LINES = `
// fine lines fade out with distance, and a size that has faded is not worked out at all
float lines(vec2 p){float w=length(vec2(dFdx(p.x),dFdy(p.x))),a=1.-smoothstep(.35,.95,w),b=1.-smoothstep(.35,.95,w*2.3),c=1.-smoothstep(.35,.95,w*.33),s=.5;
 if(c>0.)s+=(vh(p*vec2(.33,.6)+31.)-.5)*.55*c;if(a>0.)s+=(vh(p)-.5)*.75*a;if(b>0.)s+=(vh(p*vec2(2.3,1.6)+7.)-.5)*.5*b;return s;}`;

/**
 * What a lit muscle looks like, for the app's and the landing page's surface programs. A flat red with lines on it looks
 * like a sticker, so the chart of fibers is read as a shape: round bellies with grooves between them, made of uneven
 * strands that hide and shade each other as the body turns, made of fine fibers. Even cords, hard shine and metal
 * tendons looked like a machine, so the strands vary, the shine is soft and the tendons are a dull tan. It expects lines(), vh(), chart, O, P and what lay() hands on.
 */
export const MUSCLE = `
${TRUNK}// what light needs to know: the leaned surface n, a smoother wet film over it, the color, how much of it is red, and how open the spot is
struct Meat{vec3 n,film,red;float m,open,shade;};
// a muscle is packed strands of uneven width, soft and a little flat on top, never a row of cables. This is how deep their
// surface lies at a spot of the row, counted in strand widths: the gaps open and close along the way, so strands merge and split
// How each strand runs depends only on which one it is, and the line of sight mostly stays on one or two, so the last is kept:
// working it out again at every step was most of the cost of a lit muscle. y must not change within one spot.
float kept=-1e9,wander,mine,next;
float sunk(float q,float y){float id=floor(q),f=q-id,b=f<.5?id:id+1.,e=abs(q-b);
 if(b!=kept){kept=b;wander=.08+.92*smoothstep(.18,.80,vh(vec2(b*7.3+.5,y/.10+b*3.1)));mine=vh(vec2((b-1.)*3.7+.5,y/.16+b));next=vh(vec2(b*3.7+.5,y/.16+b+1.));}
 float own=mix(mine,next,smoothstep(-.16,.16,q-b));
 return .24*own+wander*(.24*exp(-e*e/.010)+.16*(1.-smoothstep(.0,.5,e)))+.05;}
vec3 lean(vec3 n,vec2 dh){vec3 a=dFdx(P),b=dFdy(P),r=cross(b,n),s=cross(n,a);float d=dot(a,r);return normalize(abs(d)*n-sign(d)*(dh.x*r+dh.y*s));}
// how high a spot of the chart stands, 0 in the groove between two muscles and 1 on the belly
float rise(vec2 uv,float sheet){vec4 a=textureLod(chart,vec3(uv,sheet),0.);float r=clamp(a.y,0.,1.);return mix(.8,r*r*(3.-2.*r)*mix(1.,.72,clamp(a.z,0.,1.)),a.w);}
// how much of the light is left where a lit muscle meets an unlit one, along their smooth edge
float border(){if(C.x+C.y<=.01)return 1.;vec2 torn=fwidth(C.xy)+abs(fract(C.xy+.5)-.5);bool other=torn.x>.01||(torn.y<=.01&&C.z>0.);
 return max(torn.x,torn.y)>.01?max(min(torn.x,torn.y)>.01?0.:other?D.w:D.z,smoothstep(.6,.74,D.z+D.w)):mix(D.z,D.w,smoothstep(-.3,.3,C.z));}
Meat meat(vec3 n,float near,float cloth,float ao,vec3 v,vec3 key){
 // near the edge of two muscles the skin has a place on both sheets, and is on the one whose side it is on
 vec2 torn=fwidth(C.xy)+abs(fract(C.xy+.5)-.5);vec4 bx4=dFdx(B),by4=dFdy(B);bool other=torn.x>.01||(torn.y<=.01&&C.z>0.);
 float sheet=floor((other?C.y:C.x)+.5);vec2 to=other?B.zw:B.xy,tx=other?bx4.zw:bx4.xy,ty=other?by4.zw:by4.xy;
 vec2 uv=vec2(0.,other?D.y:D.x),dx=vec2(0.,other?dFdx(D.y):dFdx(D.x)),dy=vec2(0.,other?dFdy(D.y):dFdy(D.x));
 // a lit muscle next to an unlit one ends along their smooth edge
 near*=border();
 // left and right of the trunk share a sheet, folded at the middle of the body
 if(trunk(sheet)){float side=to.x<${FOLD}?-1.:1.;uv.x=${FOLD}+abs(to.x-${FOLD});dx.x=tx.x*side;dy.x=ty.x*side;}
 else{float turn=dot(to,to)*${AROUND};uv.x=.5+atan(to.y,to.x)/${AROUND};dx.x=(to.x*tx.y-to.y*tx.x)/turn;dy.x=(to.x*ty.y-to.y*ty.x)/turn;}
 vec4 at=textureLod(chart,vec3(uv,sheet),0.);float size3=max(length(dFdx(P))+length(dFdy(P)),1e-6);
 // where three muscles meet the skin has no place on any, so it is the bottom of a groove
 float gap=smoothstep(.0,.38,max(torn.x,torn.y)>.01?C.w:abs(C.z));
 float fits=1.-step(.01,other?torn.y:torn.x),whole=fits*at.w;gap*=mix(.15,1.,fits);
 float clear=whole*smoothstep(.30,.65,at.y)*smoothstep(.1,.6,gap),y=O.y+abs(O.x)*.3;
 // the slope of the belly, taken over a few spots of the chart so that it bends without creases
 vec2 e=vec2(2.6/${CHART.wide}.,2.2/${CHART.high}.);
 vec2 slope=vec2(rise(uv+vec2(e.x,0.),sheet)-rise(uv-vec2(e.x,0.),sheet),rise(uv+vec2(0.,e.y),sheet)-rise(uv-vec2(0.,e.y),sheet))/(2.*e)*whole*gap;
 float high=min(mix(.8,rise(uv,sheet),whole),gap);
 // strands of uneven width, about half a centimetre thick
 float bx=at.x*7.5+(vh(vec2(at.x*2.6+40.,y/.18))-.5)*1.8+(vh(vec2(at.x*6.+11.,y/.12))-.5)*.8,bw=length(vec2(dFdx(bx),dFdy(bx))),packs=length(vec2(dFdx(at.x),dFdy(at.x)))/size3,loose=1.-smoothstep(70.,150.,packs);
 float bare=1.-cloth,end=smoothstep(.45,1.10,at.z*whole)*bare,strand=smoothstep(.25,.75,near)*bare,seen=clear*loose*strand*(1.-.8*end)*(1.-smoothstep(.16,.5,bw));
 // the relief reaches further than the red, so the muscle grows out of the metal instead of lying on it
 float shape=smoothstep(.0,.55,near);
 vec3 round=lean(n,vec2(dot(slope,dx),dot(slope,dy))*.0046*shape*(1.-.75*end)*bare),film=round;
 float hit=bx,deep=.35,lit=1.,top=.8;
 if(seen>.01){
  // the direction across the strands. The line of sight is followed down into the row until it meets a strand, so near
  // ones hide the ones behind them and the gaps open and close as the body turns
  vec3 a=dFdx(P),b=dFdy(P),r=cross(b,n),t=cross(n,a),g=(dFdx(bx)*r+dFdy(bx)*t)*sign(dot(a,r));g=normalize(g-n*dot(g,n)+1e-9);
  float go=clamp(-dot(v,g)/max(dot(v,n),.30),-1.6,1.6)*seen,d=0.,was=0.;
  for(int i=0;i<12;i++){if(d>=sunk(bx+go*d,y))break;was=d;d+=.08;}
  for(int i=0;i<4;i++){float mid=(was+d)*.5;if(mid>=sunk(bx+go*mid,y))d=mid;else was=mid;}
  hit=bx+go*d;deep=d;
  float side=(sunk(hit+.05,y)-sunk(hit-.05,y))*10.;film=normalize(mix(round,normalize(round+g*side*.62),seen));
  // and the same toward the light: a strand shades its neighbor
  float up=dot(key,n),over=clamp(dot(key,g)/max(up,.25),-2.,2.),block=0.;
  for(int i=1;i<6;i++){float h=d-float(i)*.13;if(h<0.)break;block=max(block,(h-sunk(hit+over*(d-h),y))*3.);}
  lit=1.-clamp(block,0.,1.)*seen*.6;top=mix(.8,1.-smoothstep(.15,.75,d),seen);}
 // fine fibers along each strand
 float ax=at.x+(hit-bx)/7.5,fb=mix(.5,lines(vec2(ax*30.+y*20.+100.,y/.06)),clear*loose),fine=mix(.5,lines(vec2(ax*75.+y*40.+300.,y/.03)),clear*loose);
 Meat o;o.film=film;o.shade=lit;
 float h=((fb-.5)*.00022+(fine-.5)*.00014)*strand*(1.-.3*end);
 o.n=lean(film,vec2(dFdx(h),dFdy(h)));
 o.m=smoothstep(.18,.85,near+((top-.7)*.7+(fb-.5)*.4)*(1.-near)*bare);
 o.open=mix(1.,mix(.42,1.,smoothstep(.0,.6,high)),bare)*mix(1.,mix(.38,1.,smoothstep(.0,.7,top)),bare);
 o.open=mix(1.,o.open,smoothstep(.0,.4,near));
 // flesh is never one red: darker deep down, paler where it is stretched, and no two strands are quite the same
 float own=vh(vec2(floor(hit)*5.1+.5,y/.12))-.5,tone=.55+own*.55*seen+(vh(vec2(at.x*1.7+9.,y/.06))-.5)*.6+(fb-.5)*.38+(fine-.5)*.28+(high-.8)*.35+(top-.8)*.45;
 vec3 flesh=mix(vec3(.055,.009,.008),vec3(.285,.033,.026),clamp(mix(.45,tone,bare),0.,1.));
 // the strands run out into tendon one by one, a dull warm tan and not the metal of the skin
 float cord=smoothstep(.48,1.0,end+(top-.8)*.35+(fb-.5)*.45+own*.3*seen);
 o.red=mix(flesh,vec3(.190,.128,.100)*(.75+.3*fb+.25*fine),cord*.9)*mix(.45,1.,smoothstep(.0,.8,o.m))*mix(.5,1.,ao);
 return o;}`;
