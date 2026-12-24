import type { EnvironmentMeta } from './types';

export const environments: readonly EnvironmentMeta[] = [
  {id:'classic',thumb:'environments/classic/thumb.webp',title:'클래식 하늘',description:'구름바다 위로 솟은 열기구 정거장, 바람 좋은 아침의 이륙 갑판입니다.'},
  {id:'abyss',fixedMood:'day',title:'심해 관측 돔',description:'산호초 끝에 선 유리 돔 위로 고래가 천천히 지나갑니다.',thumb:'environments/abyss/thumb.webp'},
  {id:'arena',fixedMood:'day',title:'챔피언 아레나',description:'만원 관중의 불빛이 물결치는 밤, 긴 런웨이 끝에서 타이틀 링이 기다립니다.',thumb:'environments/arena/thumb.webp'},
  {id:'aurora',fixedMood:'day',title:'오로라 빙원',description:'관측 기지 앞 얼어붙은 강에 오로라의 푸른 주름이 비칩니다.',thumb:'environments/aurora/thumb.webp'},
  {id:'autumn',title:'가을 숲',description:'은행잎과 단풍잎 사이로 늦은 햇살이 비치는 산책길',thumb:'environments/autumn/thumb.webp'},
  {id:'blossom',fixedMood:'day',title:'밤 벚꽃 정원',description:'꽃비가 흩날리는 돌길 옆, 종이등과 나무다리의 불빛이 연못에 번지는 정원',thumb:'environments/blossom/thumb.webp'},
  {id:'clockwork',title:'멈춘 시간의 정원',description:'구름 위의 멈춘 정원에서 황동 톱니바퀴만 음악에 맞춰 한 칸씩 돕니다.',thumb:'environments/clockwork/thumb.webp'},
  {id:'coast',thumb:'environments/coast/thumb.webp',title:'노을 해안',description:'노을이 바다로 내려앉는 화강암 방파제 끝에 하얀 등대가 서 있습니다.'},
  {id:'dreamwood',fixedMood:'day',title:'몽환의 숲',description:'푸른 달빛 아래, 버섯 갓이 오래된 이끼 돌길을 밝힙니다.',thumb:'environments/dreamwood/thumb.webp'},
  {id:'eclipse',fixedMood:'day',title:'일식 수상 무대',description:'수평선 너머로 빛 고리가 떠오르고 물가의 은빛 아치에 박자가 흐릅니다.',thumb:'environments/eclipse/thumb.webp'},
  {id:'geode',fixedMood:'day',title:'수정 대공동',description:'검은 지하 호수를 가로지르는 돌길에서 천장 틈의 햇살과 공중에 뜬 수정을 만납니다.',thumb:'environments/geode/thumb.webp'},
  {id:'horizon',fixedMood:'day',title:'사건의 지평선',description:'휘어진 빛이 감싼 블랙홀을 향해 뻗은 탐사선의 갑판',thumb:'environments/horizon/thumb.webp'},
  {id:'inverted',title:'거꾸로 선 도시',description:'구름바다 위 다리 끝에 거꾸로 매달린 도시의 큰 탑이 내려와 닿습니다.',thumb:'environments/inverted/thumb.webp'},
  {id:'ringworld',title:'고리 행성의 아침',description:'푸른 얼음 골짜기를 지나는 관측로 위로 거대한 고리 행성이 떠 있습니다.',thumb:'environments/ringworld/thumb.webp'},
  {id:'isles',thumb:'environments/isles/thumb.webp',title:'하늘섬',description:'구름바다 위 돌다리를 따라가면 달문 너머로 폭포를 품은 섬들이 떠 있습니다.'},
  {id:'lake',thumb:'environments/lake/thumb.webp',title:'산정 호수',description:'설산과 붉은 돛이 비치는 호수, 산장이 있는 섬까지 이어지는 나무 부두'},
  {id:'mirror',title:'하늘 거울',description:'발밑에 비친 새벽 하늘 위로 석회암 문들이 구름까지 이어집니다.',thumb:'environments/mirror/thumb.webp'},
  {id:'neogym',title:'미래 체육관',description:'항구의 아침 해가 높은 유리벽으로 길게 드는 목조 훈련장입니다.',thumb:'environments/neogym/thumb.webp'},
  {id:'palace',fixedMood:'day',title:'달빛 궁궐',description:'청사초롱이 밝힌 어도 끝, 보름달 아래 이층 정전의 문살에 불빛이 번집니다.',thumb:'environments/palace/thumb.webp'},
  {id:'rooftop',fixedMood:'day',title:'네온 옥상',description:'빗물 고인 옥상 너머로 푸른 간판과 야근 중인 사무실의 창빛이 겹치는 밤',thumb:'environments/rooftop/thumb.webp'},
  {id:'ruins',title:'사막 유적의 황혼',description:'모래에 묻힌 행렬길을 사자 석상이 지키고, 붉은 절벽 아래 성문이 기다립니다.',thumb:'environments/ruins/thumb.webp'},
  {id:'threemoons',fixedMood:'day',title:'세 개의 달',description:'세 달의 그림자가 엇갈리는 황혼의 현무암 고원입니다.',thumb:'environments/threemoons/thumb.webp'},
];

export function environmentId(id: string | null | undefined): string {
  return environments.find(item => item.id === id)?.id ?? 'classic';
}
