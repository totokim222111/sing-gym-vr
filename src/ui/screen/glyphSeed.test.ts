import { parseSync,Visitor } from 'rolldown/utils';
import { expect,it } from 'vitest';
import playSource from '../../app/play.ts?raw';
import { glyphSeed } from './atlas';

it.each([
  ['src/app/play.ts',playSource],
])('includes Korean glyphs from the string literals in %s', (path,source)=>{
  const {program,errors}=parseSync(path,source);
  expect(errors).toEqual([]);
  const missing=new Set<string>();
  function collect(value:string){
    for(const glyph of value.match(/[가-힣ㄱ-ㅎㅏ-ㅣ]/gu)??[]){
      if(!glyphSeed.includes(glyph))missing.add(glyph);
    }
  }
  new Visitor({
    Literal(node){if(typeof node.value==='string')collect(node.value);},
    TemplateElement(node){collect(node.value.cooked??node.value.raw);},
  }).visit(program);
  expect([...missing].sort(),`Missing glyphs in ${path}: ${[...missing].sort().join(' ')}`).toEqual([]);
});
