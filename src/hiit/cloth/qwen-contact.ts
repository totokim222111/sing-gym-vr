// v21 has a short flared skirt and two separate trouser openings.
// Only apply these post-skin constraints on tagged vertices of Qwen's body draw.
// Rest position selects the same side throughout a cross-step (nearest-leg
// switching can otherwise pull a whole pleat through the centre line).
export const qwenContactGLSL=`
  uniform vec3 legR,bendR,ankleR,legL,bendL,ankleL;
  vec3 qwenContact(vec3 p, vec3 rest, float region){
    if(region<.5)return p;
    float left=step(0.,rest.x);
    vec3 hip=mix(legR,legL,left);
    vec3 knee=mix(bendR,bendL,left);
    vec3 ankle=mix(ankleR,ankleL,left);
    vec3 thigh=normalize(knee-hip);
    vec3 shin=normalize(ankle-knee);
    if(region>3.5&&region<4.5){
      // Keep the tendon centred when the shoe rolls onto the ball of the foot.
      float h=rest.y-.132;
      float w=smoothstep(-.06,-.002,h)*(1.-smoothstep(.136,.238,h));
      vec3 lateral=normalize(cross(shin,vec3(0.,0.,-1.)));
      vec3 forward=normalize(cross(shin,lateral));
      float roll=1.-smoothstep(-.014,.096,h);
      // Integrate a smooth turn from the heel's vertical to the tibia.
      float turn=.5*(h+sqrt(h*h+.0036));
      vec3 centre=ankle+vec3(0.,h,0.)-(vec3(0.,1.,0.)+shin)*turn;
      forward=normalize(mix(forward,vec3(0.,0.,1.),roll*.7));
      float x=rest.x-sign(rest.x)*(.059+.012*h);
      float z=rest.z+.029-.1*h;
      vec3 d=x*lateral+z*forward;
      float r=length(d);
      float floorRadius=.035+.011*smoothstep(.016,.149,h);
      return mix(p,centre+d*(1.+max(0.,floorRadius-r)/max(.001,r)),w*.82);
    }
    if(region>2.5){
      // Keep the binding around each leg, including the rear of a lunge.
      float along=dot(p-hip,thigh);
      vec3 d=p-hip-along*thigh;
      float w=smoothstep(.020,.091,abs(rest.x))*(1.-smoothstep(.862,.944,rest.y));
      float radius=mix(.085,.076,smoothstep(.0,.20,along));
      float gap=length(d);
      // The gold facing must stay above the cloth even at maximum flexion.
      float outer=region>4.5?.004:0.;
      return p+d*(w*((clamp(gap,radius,radius+.004)+outer)/max(.001,gap)-1.));
    }
    if(region>1.5){
      // Round the knee around its instantaneous bend axis. Preserve both
      // the front cap and the natural narrowing behind the joint.
      float flex=smoothstep(.10,.88,1.-dot(thigh,shin));
      vec3 down=normalize(ankle-hip);
      vec3 fwd=normalize(thigh-shin+vec3(0.,0.,.001));
      vec3 right=normalize(cross(fwd,down));
      float y=rest.y-.55;
      float w=flex*(1.-smoothstep(.045,.123,abs(y)));
      // Sweep the rig's own knee section along the bisector. Shorten
      // only the inside of the bend as the two muscle groups approach.
      float u=smoothstep(-.092,.092,y);
      vec3 axis=normalize(mix(shin,thigh,u));
      float across=rest.x-sign(rest.x)*(.064+max(0.,y)*.045);
      float depth=rest.z-.017+abs(y)*.086;
      float inner=1.-smoothstep(-.026,.018,depth);
      vec3 centre=knee-y*mix(axis,down,.34)*mix(1.,.84,inner*flex);
      vec3 n=normalize(cross(axis,right));
      vec3 support=centre+right*across+n*(depth+.003*flex-.011*inner*flex);
      return mix(p,support,w);
    }
    // Span the two thighs with a continuous front panel. The upper part
    // and the back stay on their NeDO tracks. Let the hem rise on descent.
    vec3 across=normalize(legL-legR);
    float side=smoothstep(-.19,.19,rest.x);
    vec3 axis=mix(bendR-legR,bendL-legL,side);
    vec3 above=normalize(cross(axis,across));
    float raised=smoothstep(.08,.73,1.+normalize(axis).y);
    float depth=clamp(.951-rest.y,0.,.31);
    vec3 span=.5*(legR+legL)+rest.x*across*(1.+.22*raised);
    vec3 panel=span+normalize(axis)*depth+above*(.109+.32*(rest.z-.1));
    float front=smoothstep(-.036,.062,rest.z)*smoothstep(.0,.075,depth);
    // Direct the midline hem along the lap instead of down between the knees.
    float bridge=(1.-smoothstep(.065,.195,abs(rest.x)))*raised*front;
    panel+=above*.014*bridge+normalize(axis)*.060*bridge;
    p=mix(p,panel,front*raised);
    float t=clamp(dot(p-hip,thigh),.0,.39);
    vec3 d=p-hip-t*thigh;
    float distanceToLeg=length(d);
    float r=mix(.098,.078,smoothstep(.03,.34,t));
    return p+d*max(0.,r-distanceToLeg)/max(distanceToLeg,.001);
  }`;
