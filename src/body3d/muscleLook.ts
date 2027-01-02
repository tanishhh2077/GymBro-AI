import { CHART, FOLD, folded, TURN } from './fibres';

/** The sheets of the trunk. */
const trunk = Array.from({ length: CHART.sheets - 1 }, (_, i) => i + 1).filter(folded);
const TRUNK = `bool trunk(float s){return ${trunk.map(s => `s==${s}.`).join('||')};}\n`, AROUND = (2 * Math.PI * TURN).toFixed(5);

/** Hands a point's place on the chart to the surface program: B is the place across on two sheets, on a limb as a direction
 * so that it closes without a seam, D the place up and how much of each shows,
 * C which sheets, the side it is on and how far from their edge. U is then how lit the brighter of the two is. */
export const LAID = `out vec4 B,C,D;${TRUNK}float lit(float s){return on[s>9.5?8:int(s)];}
vec2 facing(float u,float s){float a=(u-.5)*${AROUND};return trunk(s)?vec2(u,0.):vec2(cos(a),sin(a));}
void lay(vec4 f){vec3 k=floor((f.xyz+4.)/8.);float side=k.y/100.-1.;f.xyz-=8.*k;B=vec4(facing(f.x,k.x),facing(f.z,k.z));C=vec4(k.x,k.z,side,abs(side));vec2 l=vec2(lit(k.x),lit(k.z));float most=max(max(l.x,l.y),.001);if(k.x>0.)U=mu.x*most;D=vec4(f.yw,l/most*(k.x==k.z?vec2(1.):smoothstep(.25,.5,vec2(.5-side*.5,.5+side*.5))));}
`;

/**
 * What a lit muscle looks like, for the app's and the landing page's surface programs. A flat red with lines on it looks
 * like a sticker, so the chart of fibers is read as a shape: round bellies with grooves between them, made of bundles,
 * made of fine fibers. The light then does the rest. It expects lines(), vh(), chart, O, P and what lay() hands on.
 */
export const MUSCLE = `
${TRUNK}// what light needs to know: the leaned surface n, a smoother wet film over it, the color, how much of it is red, and how open the spot is
struct Meat{vec3 n,film,red;float m,open;};
vec3 lean(vec3 n,vec2 dh){vec3 a=dFdx(P),b=dFdy(P),r=cross(b,n),s=cross(n,a);float d=dot(a,r);return normalize(abs(d)*n-sign(d)*(dh.x*r+dh.y*s));}
// how high a spot of the chart stands, 0 in the groove between two muscles and 1 on the belly
float rise(vec2 uv,float sheet){vec4 a=textureLod(chart,vec3(uv,sheet),0.);float r=clamp(a.y,0.,1.);return mix(.8,r*r*(3.-2.*r)*mix(1.,.72,clamp(a.z,0.,1.)),a.w);}
Meat meat(vec3 n,float near,float cloth,float ao){
 // near the edge of two muscles the skin has a place on both sheets, and is on the one whose side it is on
 vec2 torn=fwidth(C.xy)+abs(fract(C.xy+.5)-.5);vec4 bx4=dFdx(B),by4=dFdy(B);bool other=torn.x>.01||(torn.y<=.01&&C.z>0.);
 float sheet=floor((other?C.y:C.x)+.5);vec2 to=other?B.zw:B.xy,tx=other?bx4.zw:bx4.xy,ty=other?by4.zw:by4.xy;
 vec2 uv=vec2(0.,other?D.y:D.x),dx=vec2(0.,other?dFdx(D.y):dFdx(D.x)),dy=vec2(0.,other?dFdy(D.y):dFdy(D.x));
 // a lit muscle next to an unlit one ends along their smooth edge
 if(C.x+C.y>.01)near*=max(torn.x,torn.y)>.01?max(min(torn.x,torn.y)>.01?0.:other?D.w:D.z,smoothstep(.6,.74,D.z+D.w)):mix(D.z,D.w,smoothstep(-.3,.3,C.z));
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
 // bundles of uneven width, a few millimetres thick
 float bx=at.x*8.5+(vh(vec2(at.x*3.+40.,y/.07))-.5)*2.6,bw=length(vec2(dFdx(bx),dFdy(bx))),packs=length(vec2(dFdx(at.x),dFdy(at.x)))/size3,loose=1.-smoothstep(55.,130.,packs),seen=clear*loose*(1.-smoothstep(.10,.45,bw)),size=.10+1.05*vh(vec2(at.x*5.+70.,y/.10))*vh(vec2(at.x*2.+20.,y/.05+9.))*1.5;
 float bundle=mix(.7,1.-(.5-.5*cos(bx*6.2832))*size*.8,seen),tilt=-2.513*sin(bx*6.2832)*size*seen;
 float fb=mix(.5,lines(vec2(at.x*26.+y*20.+100.,y/.06)),clear*loose),fine=mix(.5,lines(vec2(at.x*70.+y*40.+300.,y/.03)),clear*loose);
 float end=smoothstep(.45,1.10,at.z*whole+(bundle-.7)*.5+(fb-.5)*.3)*(1.-cloth);
 Meat o;
 // the relief reaches further than the red, so the muscle grows out of the metal instead of lying on it
 float shape=smoothstep(.0,.55,near),bare=1.-cloth,strand=smoothstep(.25,.75,near);
 vec3 round=lean(n,vec2(dot(slope,dx),dot(slope,dy))*.0065*shape*(1.-.75*end)*bare);
 // the slope of a bundle is worked out, not measured between pixels, which would leave steps
 float thick=.0009*strand*bare*(1.-.75*end);o.film=lean(round,tilt*thick*vec2(dFdx(bx),dFdy(bx)));
 float h=((fb-.5)*.00038+(fine-.5)*.00020)*strand*bare*(1.-.3*end);
 o.n=lean(o.film,vec2(dFdx(h),dFdy(h)));
 o.m=smoothstep(.18,.85,near+((bundle-.7)*.7+(fb-.5)*.4)*(1.-near)*bare)*(1.-.95*end);
 o.open=mix(1.,mix(.30,1.,smoothstep(.0,.75,high)),bare*(1.-.6*end))*mix(1.,mix(.50,1.,smoothstep(.25,.85,bundle)),bare);
 o.open=mix(1.,o.open,smoothstep(.0,.4,near));
 // blood is darker deep down and paler where fibers bunch up on top
 float tone=.50+(vh(vec2(at.x*1.7+9.,y/.05))-.5)*.8+(fb-.5)*.35+(fine-.5)*.30+(high-.8)*.5;
 o.red=mix(vec3(.085,.006,.006),vec3(.41,.033,.025),clamp(mix(.45,tone,bare),0.,1.))*mix(.35,1.,smoothstep(.0,.8,o.m))*mix(.5,1.,ao);
 return o;}`;
