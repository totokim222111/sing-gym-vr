import {FLOOR,LANDING,LYING} from './plan';

const f=(n:number)=>n.toFixed(3);

/** How things ride the wind. Owners: 1 the big balloon, 2 the one being filled, 3 the flagship,
 * 4 marker balloons, 5 streamers, 6 washing and bunting, 7 the vane. Shared by cloth and ropes, so both stay joined. */
export const windGLSL=`
  void ride(inout vec3 p,inout vec3 n,int owner,vec2 chart){
    if(owner==0)return;
    if(owner==1){
      float h=max(0.,p.y-(${f(FLOOR+LANDING.y+.1)}))/13.;
      p.xz+=vec2(sin(time*.39)+.4*sin(time*.23+1.),cos(time*.31)*.8)*.30*pow(h,1.4);
    }else if(owner==2){
      float s=clamp((p.z-${f(LYING.z0)})/${f(LYING.length)},0.,1.),h=p.y-(${f(FLOOR+LANDING.y)});
      p.y+=h*s*(.045*sin(time*.55-s*2.5)+.02*sin(time*.9+p.x));p.x+=.05*s*sin(time*.55-s*2.5)*(p.x-(${f(LYING.x)}));
    }else if(owner==3){p+=vec3(sin(time*.21)*.45,sin(time*.17)*.30,cos(time*.19)*.35);
    }else if(owner==4){float h=max(0.,p.y-5.9);p.xz+=vec2(sin(time*.43+p.x*.4),cos(time*.37+p.z*.1))*.075*h;
    }else if(owner==5){
      float a=min(chart.x,1.8),q=chart.x*2.5-time*2.3+p.y*.6;
      p.z+=sin(q)*.115*a;p.y+=sin(q*.62+1.)*.05*a;n=normalize(n+vec3(-cos(q)*.45*sign(n.z),0.,0.));
    }else if(owner==6){float q=time*.9+p.x*1.7;p.z+=sin(q)*.045*chart.y;n.x+=cos(q)*.10;
    }else{
      const vec2 pole=vec2(.4,13.6);float a=.5+.22*sin(time*.13)+.08*sin(time*.37),c=cos(a),s=sin(a);vec2 q=p.xz-pole;
      p.xz=pole+vec2(q.x*c+q.y*s,-q.x*s+q.y*c);n.xz=vec2(n.x*c+n.z*s,-n.x*s+n.z*c);
    }
  }`;

/** Dyes of the station, linear: cream, ochre, brick, deep blue, bottle green, slate. */
export const pigmentGLSL=`const vec3 DYE[6]=vec3[6](vec3(.823,.716,.503),vec3(.584,.275,.027),vec3(.245,.058,.020),vec3(.019,.051,.159),vec3(.028,.102,.067),vec3(.275,.366,.418));`;

/** Cloth of an envelope. chart.x counts the sixteen gores, chart.y runs from the mouth to the crown. */
export const clothGLSL=`
  flat varying vec3 dyeA,dyeB,dyeC;flat varying vec4 cut; // Design, burner phase, radius in metres, how full.
  float soft(float d){return clamp(d/max(fwidth(d),1e-4)+.5,0.,1.);}
  float wave(float x){return 1.-2.*abs(fract(x)-.5);}
  vec3 weave(vec2 q){
    float d=cut.x,g=q.x,y=q.y,gore=floor(g),in1=fract(g);
    float odd=mod(gore,2.),crown=soft(y-.86),skirt=soft(.13-y);vec3 c=mix(dyeA,dyeB,odd);
    if(d<.5){c=mix(c,dyeC,max(crown,skirt));}
    else if(d<1.5){float r=y*7.5+wave(g*.5)*1.15;float band=mod(floor(r),3.);float e=clamp(min(fract(r),1.-fract(r))/max(fwidth(r),1e-4),0.,1.);
      c=band<.5?dyeB:band<1.5?dyeA:mix(dyeA,dyeC,.85);c=mix(mix(dyeA,dyeB,.45),c,e);c=mix(c,dyeB,skirt);}
    else if(d<2.5){float b=soft(.215-abs(y-.52)),r=(y-.52)/.215;float dia=soft(1.-abs(r)-wave(g*.5)),core=soft(.42-abs(r)-wave(g*.5));
      c=mix(dyeA,mix(dyeB,mix(dyeA,dyeC,core),dia),b);c=mix(c,dyeB,max(crown,skirt));}
    else if(d<3.5){float r=y*6.2+.55*sqrt(max(0.,1.-pow(in1*2.-1.,2.)));float row=floor(r);float e=clamp(min(fract(r),1.-fract(r))/max(fwidth(r),1e-4),0.,1.);
      float pick=mod(row,3.);vec3 k=pick<.5?dyeA:pick<1.5?dyeB:mix(dyeA,dyeC,.9);c=mix(dyeA*.8,k,e);}
    else if(d<4.5){vec2 cell=vec2(gore,floor(y*11.+.5*odd));float r=hash(cell+cut.y*19.);
      c=r<.34?dyeA:r<.56?dyeB:r<.74?dyeC:r<.88?mix(dyeA,dyeB,.45):mix(dyeA,dyeC,.40);
      vec2 w=max(fwidth(vec2(g,y*11.+.5*odd)),vec2(1e-4));vec2 e=fract(vec2(g,y*11.+.5*odd));float seam=max(1.-min(e.y,1.-e.y)/max(.045,w.y),0.);c*=1.-.30*clamp(seam,0.,1.)*min(1.,.09/w.y);}
    else if(d<5.5){c=mix(dyeA,dyeA*vec3(.84,.79,.70),odd);c=mix(c,dyeB,soft(.055-abs(y-.30)));
      if(y>.30){vec2 n=vec2(g*.5+y*7.,g*.5-y*7.);vec2 w=max(fwidth(n),vec2(1e-4)),e=.5-abs(fract(n)-.5);vec2 l=clamp((.050-e)/w+.5,0.,1.)*min(vec2(1.),.10/w);c*=1.-.58*max(l.x,l.y);}
      c=mix(c,dyeC*.8,skirt);}
    else if(d<6.5){float r=(g+y*9.)/4.;float e=(.25-abs(fract(r)-.5));c=mix(dyeB,dyeA,clamp(e*4./max(fwidth(r)*4.,1e-4)+.5,0.,1.));float t=soft(.035-abs(fract(r)-.5));c=mix(c,dyeC,t);c=mix(c,dyeC,crown);}
    else{ // The flagship: broad stripes, a blue sash with diamonds, a scalloped crown.
      float sash=soft(.105-abs(y-.60)),line=soft(.120-abs(y-.60))-sash,r=(y-.60)/.105;
      float dia=soft(.86-abs(r)-wave(g+.5)*1.2),scal=soft(y-.845-.045*wave(g+.5)),hem=soft(.17+.03*wave(g+.5)-y);
      c=mix(c,dyeB*1.05,line);c=mix(c,mix(dyeC,dyeA,dia),sash);c=mix(c,dyeC,scal);c=mix(c,dyeC,hem);c=mix(c,dyeB,soft(y-.93));}
    return c;
  }
  /** Thin cloth with the light of the morning, or of its burner, inside. */
  vec3 envelope(vec2 q,vec3 n,vec3 v,float open,float ao,float warm){
    vec3 c=weave(q);float g=fract(q.x),y=q.y,R=cut.z,px=max(fwidth(q.x),1e-4),py=max(fwidth(y),1e-4);
    float near=1.-smoothstep(.02,.14,px),mouth=1.-smoothstep(.02,.30,y);
    vec2 metres=vec2(q.x*R*.39,y*R*3.1);
    // Load tapes on every gore, cross seams, a few mended places.
    float tape=clamp((.024-min(g,1.-g))/px+.5,0.,1.)*min(1.,.05/px);
    float row=y*13.,seam=clamp((.012-abs(fract(row+.5)-.5))/(py*13.)+.5,0.,1.)*min(1.,.024/(py*13.))*near;
    vec3 t=vec3(.5),u=vec3(.5);
    if(near>0.){t=texture2D(surface,metres*vec2(.21,.075)).rgb;u=texture2D(surface,metres*.43+.3).rgb;}
    vec2 patchAt=vec2(floor(q.x),floor(row));float mended=step(.965,hash(patchAt+7.+cut.y))*near;
    vec2 pq=abs(vec2(g,fract(row))-.5);float inside=step(max(pq.x*1.5,pq.y*1.35),.40),rim=inside-step(max(pq.x*1.5,pq.y*1.35),.355);
    c=mix(c,c*vec3(.80,.84,.92)+.02,mended*inside)*(1.-.45*mended*rim);
    c*=mix(1.,.88+.24*t.r,near);
    // The wall behind, where this line of sight leaves the envelope: if the sun stands on it, it shines through.
    float behind=max(0.,dot(n-2.*dot(n,v)*v,keyDir));
    // The gore swells between its tapes; folds gather towards the mouth and breathe.
    vec3 along=normalize(vec3(n.z,0.,-n.x)+1e-4);float swell=(g-.5)*.62*cut.w;
    float crease=(t.b-.5)*(.7+1.5*mouth+1.6*(1.-cut.w))+(u.b-.5)*.35;crease*=near*(1.+.22*sin(time*.5+q.x*1.3+y*5.));
    float gather=sin(q.x*6.2831853*3.)*mouth*mouth*.38*near;
    n=normalize(n+along*(swell+crease*.85+gather)+vec3(0.,crease*.60,0.));
    float facing=dot(n,keyDir);
    vec3 light=keyLight*max(0.,(facing+.05)/1.05)*open*1.06+fill(n)*ao*.86+LAMPLIGHT*lamp*warm;
    // Sun that entered on the far side leaves through the cloth, deeper in colour.
    vec3 deep=c*mix(vec3(1.),c/max(.05,max(c.r,max(c.g,c.b))),mix(.45,.22,night));
    float inner=(.07+.07*smoothstep(-.8,.7,facing)+1.05*behind*sqrt(behind))*(1.-.62*tape)*(1.-.30*seam)*mix(.55,1.,smoothstep(.0,.35,y));
    vec3 lit=c*light*(1.-.36*tape)*(1.-.16*seam)+deep*keyLight*inner;
    float fire=burner(cut.y)*mix(.06,1.,night);
    float lower=exp(-y*2.3);lit+=deep*vec3(1.,.60,.26)*fire*(1.75*lower+.30)*(1.-.40*tape)*(1.-.20*seam)*(.45+.55*max(0.,dot(n,v)));
    // Night keeps an ember in every envelope, so none goes black.
    lit+=deep*vec3(1.,.58,.25)*night*.11*(lower+.25);
    float sheen=pow(max(0.,dot(n,normalize(v+keyDir))),18.);return lit+keyLight*sheen*open*.045;
  }`;
export const PHASE={moored:.12,lying:.62,flagship:.37};
