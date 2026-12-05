// Periodic box coverage in cell coordinates, independent of derivatives
// of the wrapped coordinate. A many-cell footprint converges to the duty cycle.
export const windowFilterGLSL=`
  vec2 bandIntegral(vec2 p,vec2 start,vec2 end){
    vec2 span=end-start;
    return floor(p)*span+clamp(fract(p)-start,vec2(0.),span);
  }
  vec2 boxBand(vec2 p,vec2 width,vec2 start,vec2 end){
    vec2 halfWidth=.5*max(width,vec2(.0001));
    return clamp((bandIntegral(p+halfWidth,start,end)-bandIntegral(p-halfWidth,start,end))/(2.*halfWidth),0.,1.);
  }
  float boxLine(float p,float width,float center,float radius){
    return boxBand(vec2(p-center+.5),vec2(width),vec2(.5-radius),vec2(.5+radius)).x;
  }
`;
