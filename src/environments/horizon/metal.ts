export const brushedAlloyGLSL=`
vec3 alloyLight(vec3 base,vec3 n,vec3 v,float rough,float warmth,float specular){
  vec3 key=lookKeyDirection,fill=normalize(vec3(.66,.36,.49));
  float keyFace=max(0.,dot(n,key)),skyFace=max(0.,dot(n,fill));
  float edge=pow(1.-max(0.,dot(n,v)),4.);
  float gloss=(1.-rough)*specular;
  float hot=pow(max(0.,dot(n,normalize(v+key))),mix(105.,46.,rough));
  float cool=pow(max(0.,dot(n,normalize(v+fill))),mix(80.,30.,rough));
  vec3 sky=vec3(.30,.40,.59);
  vec3 c=base*(.16+vec3(1.33,1.06,.78)*keyFace+sky*(.34+.76*skyFace));
  vec3 gleam=mix(vec3(.094,.116,.167),vec3(.59,.40,.24),warmth);
  c+=gloss*(gleam*hot+sky*cool*.30);
  c+=sky*edge*gloss*(.026+.081*skyFace)+gloss*vec3(.040,.025,.014)*keyFace*edge;
  return c;
}
vec3 alloyLight(vec3 base,vec3 n,vec3 v,float rough){
  return alloyLight(base,n,v,rough,1.,1.);
}`;
