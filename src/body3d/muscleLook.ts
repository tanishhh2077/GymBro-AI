/**
 * What a lit muscle looks like, for the app's and the landing page's surface programs. A flat red with lines on it looks
 * like a sticker, so the chart of fibers is read as a shape: round bellies with grooves between them, made of bundles,
 * made of fine fibers. The light then does the rest. It expects lines(), vh(), chart, O, B and P.
 */
export const MUSCLE = `
// what light needs to know: the leaned surface n, a smoother wet film over it, the color, how much of it is red, and how open the spot is
struct Meat{vec3 n,film,red;float m,open;};
vec3 lean(vec3 n,vec2 dh){vec3 a=dFdx(P),b=dFdy(P),r=cross(b,n),s=cross(n,a);float d=dot(a,r);return normalize(abs(d)*n-sign(d)*(dh.x*r+dh.y*s));}
// how high a spot of the chart stands, 0 in the groove between two muscles and 1 on the belly
float rise(vec2 uv,float sheet){vec4 a=textureLod(chart,vec3(uv,sheet),0.);float r=clamp(a.y,0.,1.);return mix(.8,r*(2.-r)*mix(1.,.72,clamp(a.z,0.,1.)),a.w);}
Meat meat(vec3 n,float near,float cloth,float ao){
 float sheet=floor(B.z+.5);vec4 at=textureLod(chart,vec3(B.xy,sheet),0.);
 // skin between two sheets of the chart has no place on either, so it is plain
 // neither has skin where a limb's sheet closes, which shows as the whole sheet squeezed into one triangle
 float packed=length(vec2(dFdx(B.x),dFdy(B.x)))/max(length(dFdx(P))+length(dFdy(P)),1e-6);
 float whole=(1.-step(.01,fwidth(B.z)+abs(fract(B.z+.5)-.5)))*(1.-step(12.,packed))*at.w,clear=whole*smoothstep(.22,.55,at.y),y=O.y+abs(O.x)*.3;
 // the slope of the belly, taken over a few spots of the chart so that it bends without creases
 vec2 e=vec2(2.2/160.,2.2/224.),dx=dFdx(B.xy),dy=dFdy(B.xy);
 vec2 slope=vec2(rise(B.xy+vec2(e.x,0.),sheet)-rise(B.xy-vec2(e.x,0.),sheet),rise(B.xy+vec2(0.,e.y),sheet)-rise(B.xy-vec2(0.,e.y),sheet))/(2.*e)*whole;
 float high=mix(.8,rise(B.xy,sheet),whole);
 // bundles of uneven width, a few millimetres thick
 float bx=at.x*8.5+(vh(vec2(at.x*3.+40.,y/.07))-.5)*1.5,bw=length(vec2(dFdx(bx),dFdy(bx))),seen=clear*(1.-smoothstep(.10,.45,bw)),size=.10+1.05*vh(vec2(at.x*5.+70.,y/.10))*vh(vec2(at.x*2.+20.,y/.05+9.))*1.5;
 float bundle=mix(.7,1.-(.5-.5*cos(bx*6.2832))*size*.8,seen),tilt=-2.513*sin(bx*6.2832)*size*seen;
 float fb=mix(.5,lines(vec2(at.x*26.+y*20.+100.,y/.06)),clear),fine=mix(.5,lines(vec2(at.x*70.+y*40.+300.,y/.03)),clear);
 float end=smoothstep(.45,1.10,mix(B.w,at.z,whole)+(bundle-.7)*.5+(fb-.5)*.3)*(1.-cloth);
 Meat o;
 // the relief reaches further than the red, so the muscle grows out of the metal instead of lying on it
 float shape=smoothstep(.0,.55,near),bare=1.-cloth,strand=smoothstep(.25,.75,near);
 vec3 round=lean(n,vec2(dot(slope,dx),dot(slope,dy))*.0065*shape*(1.-.75*end)*mix(1.,.10,cloth));
 // the slope of a bundle is worked out, not measured between pixels, which would leave steps
 float thick=.0009*strand*bare*(1.-.92*end);o.film=lean(round,tilt*thick*vec2(dFdx(bx),dFdy(bx)));
 float h=((fb-.5)*.00038+(fine-.5)*.00020)*strand*bare*(1.-.6*end);
 o.n=lean(o.film,vec2(dFdx(h),dFdy(h)));
 o.m=smoothstep(.18,.85,near+((bundle-.7)*.7+(fb-.5)*.4)*(1.-near)*bare)*(1.-.95*end);
 o.open=mix(1.,mix(.30,1.,smoothstep(.0,.75,high)),bare*(1.-.6*end))*mix(1.,mix(.50,1.,smoothstep(.25,.85,bundle)),bare);
 // blood is darker deep down and paler where fibers bunch up on top
 float tone=.50+(vh(vec2(at.x*1.7+9.,y/.05))-.5)*.8+(fb-.5)*.35+(fine-.5)*.30+(high-.8)*.5;
 o.red=mix(vec3(.065,.004,.005),vec3(.36,.030,.022),clamp(mix(.45,tone,bare),0.,1.))*mix(.35,1.,smoothstep(.0,.8,o.m))*mix(.5,1.,ao);
 return o;}`;
