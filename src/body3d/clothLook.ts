/**
 * What the top and the shorts look like, for the app's and the landing page's surface programs: a black ribbed knit with
 * some thickness, a stitched hem and a seam down each side. Over a lit muscle the yarn itself turns deep red. A flat
 * tint over smooth skin looked like paint. It expects lean(), vh(), O and P.
 */
export const CLOTH = `
// the leaned surface n, its color, how much light grazing it picks up, and how open the spot is
struct Knit{vec3 n,base;float sheen,open;};
// edge is how far inside the hem a spot is, about 3 cm to 1. lit is how lit the muscle under it is
Knit knit(vec3 n,float edge,float lit){
 // around the body in metres, the same on the left and right so that it closes without a break
 float round=atan(abs(O.x)+1e-5,O.z)*.15,turn=min(fwidth(round),.01);
 float rows=O.y/.0021,ribs=round/.0026,far=max(fwidth(rows),turn/.0026),close=1.-smoothstep(.14,.34,far);
 // every rib is a column of small slanted loops
 float rib=.5+.5*cos(ribs*6.2832),loop=.5+.5*cos((rows+abs(fract(ribs)-.5)*1.3)*6.2832);
 float hem=1.-smoothstep(.40,.43,edge),fold=exp(-pow((edge-.43)/.022,2.)),stitch=exp(-pow((edge-.33)/.018,2.))*step(.38,fract(round/.0042+O.y/.0042));
 float side=exp(-pow((O.z+.012)/.0011,2.))*step(.07,abs(O.x))*(1.-hem);
 // cloth pulls into long soft folds
 float soft=(vh(vec2(round/.05+O.y/.09+7.,O.y/.022+round/.11))-.5)*.0011+(vh(vec2(round/.10+31.,O.y/.055))-.5)*.0016;
 float h=.0011*smoothstep(.0,.09,edge)+.0004*hem-.0005*fold-.0005*side+.00015*stitch*close+soft*smoothstep(.45,1.,edge)+(rib*.6+loop*.4)*.00022*close;
 // the waist muscles end just under the waistband, so the shorts color in softly below it
 lit*=mix(smoothstep(.45,.95,edge),1.,smoothstep(1.06,1.08,O.y));
 Knit o;o.n=lean(n,vec2(dFdx(h),dFdy(h)));
 float yarn=mix(.72,.45+.35*rib+.25*loop,close);
 o.base=mix(vec3(.0125,.0125,.0135),vec3(.088,.008,.009),smoothstep(.05,.9,lit)*(1.-.75*hem))*yarn*1.3+vec3(.030,.029,.028)*stitch;
 o.sheen=.6+.4*yarn;o.open=(1.-.55*fold)*(1.-.5*side)*mix(.55,1.,smoothstep(.0,.10,edge));
 return o;}
// the thickness of the hem shades the skin right beside it
float beside(float edge){return 1.-.55*exp(-pow(min(edge,0.)/.10,2.))*step(edge,0.);}`;
