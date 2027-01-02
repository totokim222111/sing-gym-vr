import type { GameMode } from '../game/types';
import { LobbyPanelPreparation } from './lobbyPanelPreparation';
import {drawLobbyNav} from './lobbyNav';
import * as T from 'three';
import { chartStats, createRecordsStore, estimateKcal, runFromResult } from '../records';
import type { Difficulty, RunReceipt } from '../records';
import { difficulties } from '../records/difficulty';
import type { PlayChart as MenuChart } from '../game/types';
import type { LastResult } from '../game/results';
import { Board, SongRows, centerRect, drawPause, drawResult, drawSelect, drawSettings, drawWorkout, leftRect, listSize, pauseRect, settingsRect, settingsSize } from './boards';
import type { Area } from './boards';
import { MenuCoach } from './coach';
import { cycleChoice, drawLobbySongList, drawLobbySongs, lobbyBounds, lobbyHeight, lobbyWidth, makeLobbyListBoard, moodFixed, QuickChoices, type LobbyFocus } from './quickChoices';
import { clampListScroll, clampLobbyScroll, ensureLobbyRowVisible, listScrollbar, listScrollFromThumb, lobbyContentHeight, lobbyListBounds, lobbyPageSize, lobbyScrollbarId, lobbySongList, lobbyStickDelta, stepOrder, workoutLibrary, type LibraryOrder, type LibraryView } from './lobbySongs';
import { quickScrollbarId, type quickListLayout } from './quickList';
import { createFavorites, type FavoritesStore } from '../songs/favorites';
import type { LobbyChoiceKind } from '../flow/songConditions';
import type { RigCoachId } from '../coach/rig/selection';
import { C, Surface, menuFonts, outline, write } from './graphics';
import { previewStart, SongPreview } from './preview';
import { HoverMark, MenuRay, RayVisuals } from './ray';
import { showStartOrb } from '../objects/orbs/startOrb';
import { PunchLabels, startLabel } from './punchLabels';
import { ResultMotion } from './resultMotion';
import { resetBladeSettings,settingPages,settingRows,settingRowsPage,settingsTab,stepSetting,type SettingPage,type SettingsTab } from './settings';
import {partnerPresets} from '../partner/settings';
import { MenuTap } from './sound';
import type { MenuController, MenuEvents, MenuHand, MenuHost, MenuInput, MenuView, PunchTarget, Selection, SongEntry } from './types';
import { canStart, hasLevels, LevelPreference, randomLobbySong, resolveSelection } from './levelChoice';

import { awardsSize,categoriesSize,drawAward,drawLifetime,drawMilestoneCategories,drawMilestones,drawRecords,drawSessionAwards,drawSummary,recordsSize,summarySize } from './progressBoards';
import { drawNext,nextBounds,nextSize,type NextCard } from './nextBoard';
import { ladder,latestArtwork,prepareArtwork } from '../flow/achievements';
import { AwardArt } from './awardArt';
import { EnvironmentCards,environmentPageSize } from './environmentCards';
import { adviseLevel,getSongBest,milestones,milestoneIds,NEXT_CHOICES,type MilestoneStage } from '../progress';
import { timing } from '../flow/tuning';
import { drawPrompt,type FlowPrompt } from '../flow/prompt';
import { timingSpan } from '../flow/timingTrace';
import { volumeGain } from '../game/audioVolume';
import { glassReveal, glassScale } from '../ui/glass';
import { boardGlass } from '../ui/menuGlass';

const LEFT_ANGLE = 32 * Math.PI / 180;
const awardBounds={x:13,y:10,w:1174,h:796};
const EMPTY: readonly PunchTarget[] = [];
type Section = NonNullable<Parameters<typeof previewStart>[1]>[number];
type ChartState = Parameters<typeof drawSelect>[3];
type Pressed = { id: string; board: Board; area: Area; until: number; hand: MenuHand };
const chartKey = ({ songId, difficulty }: Selection) => JSON.stringify([songId, difficulty]);
const isLobbyListArea = (id?:string) => id===lobbyScrollbarId||!!id?.startsWith('song/')||!!id?.startsWith('libraryPage/');
const isScrollbar = (id?:string) => id===lobbyScrollbarId||id===quickScrollbarId;
const isQuickStripArea = (id?:string) => !!id&&(id.startsWith('quickStep/')||id.startsWith('quickList/'));

function validSections(input: unknown): Section[] {
  if (!Array.isArray(input)) return [];
  return input.filter((item): item is Section =>
    !!item && Number.isFinite(item.t) && typeof item.type === 'string' && Number.isFinite(item.energy));
}

export { resolveSelection };

class VRMenu implements MenuController {
  readonly root = new T.Group();
  readonly ready: Promise<void>;
  private center = new Board(800, 550, 'center-panel', centerRect);
  private settingsPanel = new Board(settingsSize.w, settingsSize.h, 'settings-panel', settingsRect, 4);
  private left = new Board(575, 550, 'left-panel', leftRect);
  private pause = new Board(415, 493, 'pause-panel', pauseRect, 4);
  private gallery = new Board(960,657,'archive-panel',{x:12,y:10,w:936,h:637});
  private categories = new Board(620,657,'archive-side',{x:10,y:10,w:600,h:637});
  private sessionBoard = new Board(960,775,'session-panel',{x:12,y:10,w:936,h:755});
  private sessionAwards = new Board(464,454,'session-awards',{x:9,y:10,w:446,h:434});
  private nextBoard = new Board(nextSize.w,nextSize.h,'next-workout',nextBounds,4);
  private awardBoard = new Board(1200,816,'award-panel',awardBounds,2,.85,false);
  private awardPlate = new Surface(1200,816,'award-glass',10,.50,0);
  private awardArt = new AwardArt();
  private awardPanels = new LobbyPanelPreparation();
  private shade = new T.Mesh(new T.PlaneGeometry(26,18),new T.MeshBasicMaterial({
    color:'#020712',transparent:true,depthTest:false,depthWrite:false,toneMapped:false,opacity:.84,
  }));
  private lobby = new Board(lobbyWidth,lobbyHeight,'song-selection',lobbyBounds,2);
  private lobbyList = makeLobbyListBoard(this.lobby);
  private quick = new QuickChoices();
  private quickList?:LobbyChoiceKind;
  private quickLayout?:ReturnType<typeof quickListLayout>;
  private quickOffset=0;
  private lobbyFocus?:LobbyFocus;
  private readonly favorites: FavoritesStore;
  private lobbySongs: ReturnType<typeof lobbySongList>;
  private order:LibraryOrder='library';
  private recentOnly=false;
  private importsOnly=false;
  private lobbyOffset = 0;
  private lobbyListDirty = true;
  private lobbyDrag?: { hand: MenuHand; grab: number };
  private modePanel=new Board(306,614,'mode-selection',{x:6,y:6,w:294,h:602},2);
  private hiitBoard?:Board;
  /** Where the back button of the records, medals and settings leads. */
  private home:'select'|'hiit'='select';
  private get backLabel(){return this.home==='hiit'?'돌아가기':'곡 선택';}
  private modeVeil?: Surface;
  private modeChanging = false;
  private modePanels = new LobbyPanelPreparation();
  private favoriteRevision=0;
  private fullBoards = [this.modePanel,this.lobby,this.lobbyList,this.quick.strip,this.center,this.settingsPanel,this.left,this.gallery,this.categories,this.sessionBoard,this.sessionAwards,this.nextBoard,this.awardBoard];
  private pauseBoards = [this.pause];
  private quickListBoards = [this.lobby];
  private rows = new SongRows(this.left);
  private coach:MenuCoach;
  private hover = new HoverMark();
  private motion = new ResultMotion(this.center, this.left);
  private resultArtReady=false;
  private awardPlateReady=false;
  private preview = new SongPreview();
  private pointers = { left: new MenuRay('left', this.root), right: new MenuRay('right', this.root) };
  private hands = [this.pointers.left, this.pointers.right];
  private rayVisuals = new RayVisuals(this.root);
  private records;
  private ranks=new Map<string,LastResult['rank']|null|undefined>();
  private tap: MenuTap;
  private audioContext?: AudioContext;
  private indexURL: URL;
  private listeners = new Map<keyof MenuEvents, Set<(value: never) => void>>();
  private activeView: MenuView | null = null;
  private primary?: MenuHand;
  private pressed?: Pressed;
  private selection: Selection;
  /** The player's chosen level; a song without it shows the nearest level and keeps this. */
  private preference = new LevelPreference();
  private profile;
  private settingPage:SettingsTab='play';
  private settingsRowPage=0;
  private settingHand=0;
  private environmentCards:EnvironmentCards;
  private environmentPage:number|null=null;
  private charts = new Map<string, Promise<MenuChart>>();
  private chart?: MenuChart;
  private chartState: ChartState = { status: 'idle' };
  private chartTicket = 0;
  private previewRequest?: AbortController;
  private previewSong?: string;
  private result?: { data: LastResult; receipt: RunReceipt };
  private targets: readonly PunchTarget[] = EMPTY;
  private punchLabels?: PunchLabels;
  private first = 0;
  private idleCue = 0;
  private prompt?:FlowPrompt;
  private foldValue=1;
  private pauseSettings=false;
  private targetDelta=new T.Vector3();
  private stamped=false;
  private totalsShown=false;
  private switching?:{at:number;action:()=>void};
  private switchPanels(action:()=>void){
    if(!this.activeView){action();return;}
    this.stopAudioPreview();
    this.switching={at:this.now,action};
  }
  fold(value:number){this.foldValue=value;}
  finishTally(){if(this.view==='results')this.age=Math.max(this.age,timing.results);}
  showPrompt(prompt:FlowPrompt){
    this.prompt=prompt;this.enter('prompt');
    this.left.root.visible=false;this.coach.root.visible=!!prompt.coach;if(prompt.coach)this.host.cue?.(prompt.coach);
  }
  private page=0;
  private awardPage=0;
  private award?:MilestoneStage;
  private category=0;
  private awardIndex=0;
  private awardStarted=0;
  private pendingAwards:readonly MilestoneStage[]=[];
  private summary?:ReturnType<NonNullable<MenuHost['workout']>['summary']>;
  private overview(view:'records'|'milestones'|'medal'|'unlock'|'choices'|'summary',reset=true){
    if(!this.host.workout)return;
    if(reset){
      this.page=this.awardPage=0;
      if(view==='milestones')this.category=0;
    }
    this.enter(view);
    this.center.root.visible=this.left.root.visible=false;
    this.nextBoard.root.visible=view==='choices';
    this.gallery.root.visible=this.categories.root.visible=view==='milestones'||view==='records';
    this.sessionBoard.root.visible=view==='summary';
    if(view==='summary')this.summary=this.host.workout.summary();
    this.sessionAwards.root.visible=view==='summary'&&!!this.summary?.unlocked.length;
    this.awardBoard.root.visible=view==='unlock'||view==='medal';
    this.shade.visible=view==='unlock';
    this.coach.root.visible=view==='summary'||view==='choices';
    this.awardBoard.surface.mesh.visible=view!=='unlock';
    if(this.awardBoard.root.visible&&this.award)this.awardArt.show(this.award,view==='unlock');
    if(view==='milestones')this.prepareGallery();
    if(view==='unlock'||view==='choices'||view==='summary'){
      this.paint(true);
      this.emit('postgame',view);
      if(view==='choices')this.host.lobbySelection?.(this.offered);
    }
  }
  private afterResult(){
    if(!this.pendingAwards.length){this.overview('choices');return;}
    this.awardIndex=0;this.awardStarted=0;
    this.award=this.pendingAwards[0];
    this.overview('unlock');
    this.prepareNextAward();
    this.emit('awardShown',this.award);
    this.coach.celebrate();
    this.emit('reward',undefined);
  }
  private advanceAward(){
    if(!this.awardBoard.surface.mesh.visible)return;
    if(++this.awardIndex===this.pendingAwards.length){this.overview('choices');return;}
    this.award=this.pendingAwards[this.awardIndex];
    this.awardArt.show(this.award,true);
    this.emit('awardShown',this.award);
    this.awardStarted=this.age;this.centerDirty=true;
    this.awardBoard.surface.mesh.visible=false;
    this.paint(true);
    this.prepareNextAward();
    this.coach.celebrate();
    this.emit('reward',undefined);
  }
  private prepareNextAward(){
    const index=this.awardIndex+1,stage=this.pendingAwards[index];
    const upload=this.host.warmMenuTexture;
    if(!stage||!upload){this.awardPanels.reset();return;}
    this.awardPanels.plan([this.pendingAwards,index],()=>this.nextAwardSteps(stage,index,upload));
  }
  private *nextAwardSteps(stage:MilestoneStage,index:number,upload:(texture:T.Texture)=>void){
    const art=this.awardArt.texture(stage);
    yield* this.awardPanels.upload(art,upload);
    const page=drawAward(this.awardBoard,this.host.workout!.progress,stage,index,this.pendingAwards.length,true,!!art,true)!;
    yield* this.awardPanels.upload(yield* page,upload);
  }
  private turnPage(by:number){
    const w=this.host.workout;if(!w)return;
    const pages=this.view==='milestones'?Math.ceil(milestoneIds.length/categoriesSize):
      this.view==='summary'?Math.ceil((w.session.results.length+w.session.trainings.length)/summarySize):Math.ceil(w.progress.records.length/recordsSize);
    const page=Math.max(0,Math.min(pages-1,this.page+by));
    if(this.page===page)return;
    this.page=page;
    if(this.view==='milestones'){this.category=page*categoriesSize;this.leftDirty=true;this.prepareGallery();}
    this.centerDirty=true;
  }

  private prepareGallery(){
    const category=this.category;
    const row=ladder(this.host.workout!.progress,milestoneIds[category]);
    void prepareArtwork(row.tiles).then(()=>{
      if(this.view==='milestones'&&this.category===category)this.centerDirty=true;
    });
  }

  private prepareEnvironments(){
    const page=this.environmentPage!;
    void this.environmentCards.prepare(page).then(()=>{
      if(this.environmentPage===page)this.centerDirty=true;
    });
  }
  private nextLine = Infinity;
  private now = 0;
  private alignmentNoticeUntil=0;
  private age = 0;
  private rowsAge = 0;
  private frame = 0;
  private nextPaint = 0;
  private centerDirty = false;
  private leftDirty = false;
  private loaded = false;
  private disposed = false;
  private releaseFonts?: () => void;

  constructor(private host: MenuHost) {
    if (host.showPunchLabels !== false) this.punchLabels = new PunchLabels(this.root);
    this.environmentCards = new EnvironmentCards();
    this.coach = new MenuCoach(!host.lobbyChoices,host.warmCoach);
    this.records = host.records ?? createRecordsStore();
    this.favorites = host.favorites ?? createFavorites(null);
    this.lobbySongs = lobbySongList(host.songs,this.favorites);
    this.tap = new MenuTap(host.audioContext);
    this.indexURL = new URL(host.songIndexURL ?? 'songs/index.json', document.baseURI);
    this.selection = resolveSelection(host.songs);
    this.profile = { ...host.profile(this.selection.difficulty) };
    this.root.name = 'menu';
    this.left.root.rotation.y = LEFT_ANGLE;
    this.categories.root.rotation.y=LEFT_ANGLE;
    this.sessionAwards.root.rotation.y=.40;
    const content=this.awardBoard.surface.mesh;
    content.renderOrder=12;content.material.depthTest=false;
    this.awardBoard.root.add(this.awardPlate.mesh,this.awardArt.mesh);

    this.shade.visible=false;this.shade.renderOrder=1;this.shade.position.z=-5;
    this.shade.onBeforeRender=(_renderer,scene)=>{this.shade.material.opacity=scene.userData.flowDay?.76:.84;};
    if(host.hiit){
      const {w,h,bounds}=host.hiit.size;
      this.hiitBoard=new Board(w,h,'partner-page',bounds,2);this.fullBoards.push(this.hiitBoard);
      host.hiit.changed=()=>{if(this.view==='hiit'){this.centerDirty=true;this.setTargets();}};
    }
    this.root.add(...this.fullBoards.map(board=>board.root),this.pause.root,this.shade,this.coach.root);
    this.root.visible = false;
    host.scene.add(this.root);
    const fonts = menuFonts().then(release => {
      if (this.disposed) release();
      else this.releaseFonts = release;
    });
    this.ready = Promise.all([fonts,this.coach.ready]).then(() => {
      this.coach.showVoice();
      if (this.disposed) return;
      if(!host.lobbyChoices)this.prepareResultMotion();
      this.loaded = true;
    });
  }

  prepareModeVeil() {
    if (!this.modeVeil) {
      const veil = this.modeVeil = new Surface(360,86,'mode-transition',10,1,0,false);
      veil.paint(c => {
        c.fillStyle='#071622';
        c.fillRect(0,0,360,86);
        write(c,'모드 전환 중…',180,43,29,C.cream,'center',undefined,'',700);
      });
      veil.mesh.position.set(0,this.host.eyeHeight()-.05,-2.3);
      veil.mesh.visible=false;
      this.root.add(veil.mesh);
    }
    return this.modeVeil.mesh;
  }

  setModeChanging(changing:boolean) {
    if(this.modeChanging===changing)return;
    this.modeChanging=changing;
    if(this.modeVeil)this.modeVeil.mesh.visible=changing;
    if(changing){
      this.stopAudioPreview();
      this.pressed=this.lobbyFocus=this.lobbyDrag=undefined;
      for(const board of this.fullBoards)board.root.visible=false;
      this.coach.root.visible=false;
      this.punchLabels?.update(EMPTY);
      this.hover.show();
      this.processInputs([],0);
    }else{
      this.lobby.root.visible=this.quickLobby;
      this.lobbyList.root.visible=this.quickLobby&&!this.quickList;
      this.coach.root.visible=this.view==='select';
      this.layout();
    }
  }

  showMode() {
    const age=this.age;
    this.lobbyFocus=this.lobbyDrag=undefined;
    this.chartTicket++;this.charts.clear();this.chart=undefined;
    this.showSelect({songId:this.selection.songId},false);if(this.host.hiit?.opened)this.showHiit();
    this.age=age;
  }

  prepareModePanels(mode:GameMode,upload:(texture:T.Texture)=>void,tick=true){
    const songs=this.host.modeSongs?.(mode);
    if(!songs||!this.host.lobbyChoices||!this.loaded||this.disposed)return true;
    const choices={...this.host.lobbyChoices(mode)};
    const {weight,voiceLanguage}=this.host.profile(this.selection.difficulty);
    const captions=this.host.modeCaptions?.(voiceLanguage)??[];
    const songId=this.selection.songId,level=this.preference.preferred,offset=this.lobbyOffset;
    const favorites=this.favorites;
    this.modePanels.plan([mode,songs,songId,level,offset,this.favoriteRevision,favorites.only,this.recentOnly,this.importsOnly,this.order,weight,
      this.host.workout?.progress,choices.venue,choices.mood,choices.housing,choices.coach,
      this.quick.revision,this.coach.lobbyCaptionKey,...captions],
      ()=>this.modePanelSteps(mode,songs,songId,level,offset,weight,choices,captions,upload));
    if(tick)this.modePanels.tick();
    return this.modePanels.ready;
  }

  private *modePanelSteps(mode:GameMode,songs:readonly SongEntry[],songId:string,level:Difficulty,offset:number,weight:number,
    choices:ReturnType<NonNullable<MenuHost['lobbyChoices']>>,captions:readonly string[],upload:(texture:T.Texture)=>void){
    const favorites=this.favorites;
    const list=this.library(songs,mode);
    const selected=this.selectionIn(list,songs,resolveSelection(songs,{songId,difficulty:level}));
    const selectedIndex=list.visible.findIndex(({song})=>song.id===selected.songId);
    const scroll=ensureLobbyRowVisible(clampLobbyScroll(offset,list.visible.length),selectedIndex,list.visible.length);
    const best=(id:string,difficulty:Difficulty)=>this.host.workout?.best(id,difficulty,mode);
    const ranks=new Map<string,LastResult['rank']|null|undefined>();
    const cache=this.modePanels;
    const rowPaint=drawLobbySongList(this.lobbyList,list,selected,scroll,favorites,
      id=>this.bestRank(id,mode,best,ranks),undefined,mode,true)!;
    yield* cache.upload(yield* rowPaint,upload);
    yield* cache.upload(yield* this.drawModePanel(mode,undefined,true)!,upload);
    const details=drawLobbySongs(this.lobby,songs.find(song=>song.id===selected.songId),selected,list,favorites,
      best(selected.songId,selected.difficulty),weight,undefined,mode,true)!;
    yield* cache.upload(yield* details,upload);
    yield* cache.upload(yield* this.quick.prepareStrip(choices)!,upload);
    if(this.punchLabels){
      this.punchLabels.prepareStart(mode==='sword');yield;
      this.punchLabels.uploadStart(upload);yield;
    }
    for(const caption of ['',...captions])yield* cache.upload(yield* this.coach.prepareLobbyCaption(caption),upload);
  }

  get view() { return this.activeView; }
  get selected() { return { ...this.selection }; }
  backToSongs(){if(!this.quickList)return false;this.activate('quickBack');return true;}
  get isUnfolded(){return this.age>=timing.unfold+timing.stagger&&this.foldValue===1;}
  get partnerPreview(){
    return this.settingsOpen&&this.settingPage==='coach'&&this.profile.partnerEnabled&&
      (this.view==='pause'||!!this.host.lobbyChoices);
  }
  setHiitPortrait(url:string){return this.coach.setHiitPortrait(url);}
  setCoach(id?:RigCoachId,random=false,warm=true){return this.coach.setCoach(id,random,warm);}
  private get quickLobby(){return !!this.host.lobbyChoices&&this.view==='select';}
  private get inLobby(){return this.quickLobby||this.view==='hiit';}
  private setLobbyOffset(offset:number){
    const next=clampLobbyScroll(offset,this.lobbySongs.visible.length);
    if(next===this.lobbyOffset)return;
    this.lobbyOffset=next;
    this.lobbyListDirty=true;
    this.nextLine=this.age+32;
  }
  private keepLobbySelectionVisible(){
    const {visible}=this.lobbySongs;
    const index=visible.findIndex(({song})=>song.id===this.selection.songId);
    this.setLobbyOffset(ensureLobbyRowVisible(this.lobbyOffset,index,visible.length));
  }
  private library(songs:readonly SongEntry[],mode:GameMode){
    const recent=this.host.workout?.progress.recent.filter(run=>(run.mode??'boxing')===mode).map(run=>run.songId);
    const options={order:this.order,recent,showRecent:this.recentOnly,showImports:this.importsOnly};
    const list=lobbySongList(songs,this.favorites,options);
    // A prepared mode switch must draw the same fallback as a live switch, before touching saved filters.
    if((list.only||list.latest||list.imports)&&!list.visible.some(({song})=>hasLevels(song))&&songs.some(hasLevels)){
      return lobbySongList(songs,{ids:this.favorites.ids,only:false},{...options,showRecent:false,showImports:false});
    }
    return list;
  }
  private selectionIn(list:ReturnType<typeof lobbySongList>,songs:readonly SongEntry[],current:Selection){
    if(list.visible.some(({song})=>song.id===current.songId&&hasLevels(song)))return current;
    const first=list.visible.find(({song})=>hasLevels(song))?.song;
    return first?resolveSelection(songs,{songId:first.id,difficulty:this.preference.preferred}):current;
  }
  private refreshLobbySongs(){
    this.lobbySongs=this.library(this.host.songs,this.profile.mode);
    this.recentOnly=this.lobbySongs.latest;
    this.importsOnly=this.lobbySongs.imports;
    if(this.favorites.only&&!this.lobbySongs.only)this.favorites.setOnly(false);
    this.lobbyListDirty=true;
  }
  private showQuickList(kind?:LobbyChoiceKind){
    this.quickList=kind;
    if(kind){
      this.stopAudioPreview();
      const choices=this.host.lobbyChoices!();
      this.quickLayout=this.quick.listLayout(kind,choices);
      this.quickOffset=this.quick.listStart(kind,choices,this.quickLayout);
    }else this.quickLayout=undefined;
    this.lobbyFocus=this.lobbyDrag=undefined;
    this.lobbyList.root.visible=!kind;
    this.lobby.areas.length=this.lobbyList.areas.length=0;
    this.centerDirty=this.lobbyListDirty=true;
    this.setTargets();
  }
  private redrawSelection(){
    this.centerDirty=true;
    this.host.lobbySelection?.(this.selection);
    this.setTargets();
  }
  primeLobby(initial:Selection,hiit=false){
    this.preference.preferred=initial.difficulty;
    this.showSelect(initial,false);if(hiit)this.showHiit();
    this.age=timing.unfold+timing.stagger;
    this.paint();this.layout();
  }
  revealLobby(){this.age=0;if(this.view==='select')this.requestPreview();}
  /** The lobby page of the mode with a partner. It takes the place of the song boards. */
  showHiit(){
    if(this.disposed||!this.host.hiit)return;
    this.profile={...this.host.profile(this.selection.difficulty)};
    this.home='hiit';this.enter('hiit');this.hiitBoard!.root.visible=true;
  }

  showSelect(initial?: Partial<Selection>, preview = true) {
    if (this.disposed) return;
    this.ranks.clear();
    this.selection = resolveSelection(this.host.songs, { ...this.selection, ...initial, difficulty: initial?.difficulty ?? this.preference.preferred });
    this.profile = { ...this.host.profile(this.selection.difficulty) };
    if(this.host.lobbyChoices){
      this.refreshLobbySongs();
      this.selection=this.selectionIn(this.lobbySongs,this.host.songs,this.selection);
      this.profile = { ...this.host.profile(this.selection.difficulty) };
    }
    this.home='select';this.enter('select');
    this.idleCue=0;
    this.nextLine = 32;
    if(this.quickLobby){
      this.keepLobbySelectionVisible();
      this.redrawSelection();
      if(preview)this.requestPreview();
      return;
    }
    const index = this.songIndex();
    const max = Math.max(0, this.host.songs.length - listSize);
    this.first = Math.min(max, Math.max(0, Math.min(index, Math.max(index - listSize + 1, this.first))));
    this.coach.show();
    this.loadSelection(preview);
  }

  showSettings(page:SettingPage='play') {
    if (this.disposed) return;
    if (this.activeView === null&&!this.host.lobbyChoices) this.loadSelection(false);
    this.profile = { ...this.host.profile(this.selection.difficulty) };
    this.enter('settings');this.settingPage=settingsTab(page);
    this.coach.show();
  }

  private prepareResultMotion(){
    if(this.resultArtReady)return;
    this.motion.bake();this.resultArtReady=true;
  }
  private readyResult?:LastResult;
  async prepareResults(result:LastResult,receipt:RunReceipt,upload:(texture:T.Texture)=>Promise<void>,signal:AbortSignal){
    signal.throwIfAborted();
    this.prepareResultMotion();
    if(this.host.workout){
      const w=this.host.workout,summary=w.summary();
      this.pendingAwards=[...(this.host.unlocks?.()??[])];
      await prepareArtwork([...this.pendingAwards,...summary.unlocked]);signal.throwIfAborted();
      // Avoid holding the screen black for every unlock. The next award is
      // prepared over several frames while the current illustration is visible.
      const stage=this.pendingAwards[0];
      if(stage){
        const art=this.awardArt.texture(stage);
        if(art)await upload(art);
        drawAward(this.awardBoard,w.progress,stage,0,this.pendingAwards.length,true,!!art);
        await upload(this.awardBoard.surface.texture);signal.throwIfAborted();
      }
      const choice={songId:result.songId,difficulty:result.difficulty};
      this.offers=undefined;
      this.paintNext(choice);
      await upload(this.nextBoard.surface.texture);
      const songPages=Math.min(2,Math.ceil((summary.results.length+summary.trainings.length)/summarySize));
      const awardPages=Math.min(2,Math.ceil(latestArtwork(summary.unlocked).length/awardsSize));
      this.sessionBoard.reservePages(songPages);
      this.sessionAwards.reservePages(awardPages);
      for(let page=0;page<songPages;page++){
        drawSummary(this.sessionBoard,w.progress,summary,page);await upload(this.sessionBoard.surface.texture);
      }
      for(let page=0;page<awardPages;page++){
        drawSessionAwards(this.sessionAwards,w.progress,summary,page);await upload(this.sessionAwards.surface.texture);
      }
      await this.coach.warmPostgame(this.profile.voiceLanguage,upload,signal);
      signal.throwIfAborted();
    }
    drawResult(this.center,result,!!this.host.workout);
    await upload(this.center.surface.texture);signal.throwIfAborted();
    for(const totals of [true,false]){
      drawWorkout(this.left,result,receipt,totals);await upload(this.left.surface.texture);signal.throwIfAborted();
    }
    this.readyResult=result;
  }
  showResults(result: LastResult, songId = result.songId, difficulty: Difficulty = result.difficulty,savedReceipt?:RunReceipt) {
    if (this.disposed) return;
    this.selection = { songId, difficulty };
    this.prepareResultMotion();
    const receipt = savedReceipt??this.records.addRun(runFromResult(result, songId, difficulty, this.host.coachId));
    const centerAreas=[...this.center.areas];
    this.enter('results');this.stamped=this.totalsShown=false;
    this.result = { data: result, receipt };
    this.coach.show(result.rank);
    if(this.readyResult===result){
      this.center.areas=centerAreas;this.centerDirty=this.leftDirty=false;
      this.motion.show(result,receipt.isNewBest);
    }
    this.readyResult=undefined;
  }

  announceAlignment(){if(this.view==='pause'){this.alignmentNoticeUntil=this.now+1.8;this.centerDirty=true;}}

  showVoice(caption?:import('../coach/voice/director').VoiceCaption){
    if(caption&&this.view&&this.view!=='unlock'&&this.view!=='medal')this.coach.root.visible=true;
    this.coach.showVoice(caption);
  }

  showPause(page?:SettingPage) {
    this.pauseSettings=!!page;this.alignmentNoticeUntil=0;
    if (this.disposed) return;
    this.profile = { ...this.host.profile(this.selection.difficulty) };
    this.enter('pause');
    if(page)this.settingPage=settingsTab(page);
  }

  hide() {
    this.awardPanels.reset();
    this.host.lobbySelection?.(undefined);
    this.switching=undefined;this.activeView = null;
    this.root.visible = false;
    this.pressed = this.primary = undefined;
    this.lobbyDrag=undefined;
    this.lobbyList.root.visible=false;
    this.lobbyList.areas.length=0;
    this.targets = EMPTY;
    showStartOrb(this.host.scene);
    this.punchLabels?.update(EMPTY);
    this.hover.show();
    for (const pointer of this.hands) pointer.hide();
    this.rayVisuals.hide();
    this.stopAudioPreview();
    this.chartTicket++;
  }

  unlockAudio() {
    if (this.disposed) return;
    if(this.host.audioContext)this.tap.use(this.host.audioContext);
    if (!this.host.audioContext && !this.audioContext && typeof AudioContext !== 'undefined') {
      this.audioContext = new AudioContext();
      this.tap = new MenuTap(this.audioContext);
    }
    this.tap.unlock();
    this.preview.unlock();
  }

  on<K extends keyof MenuEvents>(event: K, handler: (value: MenuEvents[K]) => void) {
    const set = this.listeners.get(event) ?? new Set<(value: never) => void>();
    this.listeners.set(event, set);
    const listener = handler as (value: never) => void;
    set.add(listener);
    return () => { set.delete(listener); };
  }

  textureBytes() {
    const textures = new Set(this.coach.textures());
    textures.add(this.hover.texture);
    for(const texture of this.awardArt.textures())textures.add(texture);
    for(const board of [...this.fullBoards,this.pause])for(const texture of board.surface.textures())textures.add(texture);
    this.root.traverse(item => {
      if (item instanceof T.Mesh && item.material instanceof T.MeshBasicMaterial && item.material.map) {
        textures.add(item.material.map);
      }
    });
    let bytes = 0;
    for (const texture of textures) {
      const image = texture.image as HTMLCanvasElement | HTMLImageElement;
      let width = image.width, height = image.height;
      for (;;) {
        bytes += width * height * 4;
        if (!texture.generateMipmaps || (width === 1 && height === 1)) break;
        width = Math.max(1, width >> 1);
        height = Math.max(1, height >> 1);
      }
    }
    return bytes;
  }

  punchTargets() { return this.modeChanging ? EMPTY : this.targets; }

  punch(id: string, hand?: MenuHand) {
    if (this.modeChanging || hand && this.host.lobbyHitsBlocked?.() || this.pressed || !this.targets.some(target => target.id === id && (!target.hand || !hand || hand === target.hand))) return;
    this.activate(id, hand);
  }

  update(time: number, dt: number) {
    if(this.preview.engaged){
      this.preview.volumeScale=volumeGain(this.profile.musicVolume);
      this.preview.voiceScale=this.host.musicScale?.()??1;
      this.preview.update(time);
    }
    const view = this.view;
    if (!view || !this.loaded) return;
    if(this.modeChanging){
      for(const board of this.fullBoards)board.root.visible=false;
      this.coach.root.visible=false;
      this.rayVisuals.update(this.hands,undefined);
      return;
    }
    this.now = time;
    if(this.switching){
      this.fold(1-Math.min(1,(time-this.switching.at)/timing.fold));
      if(this.foldValue<=0){
        const {action}=this.switching;this.switching=undefined;action();return;
      }
    }
    if(this.alignmentNoticeUntil&&time>=this.alignmentNoticeUntil){this.alignmentNoticeUntil=0;this.centerDirty=true;}
    this.age += Math.max(0, dt);
    this.rowsAge += Math.max(0, dt);
    this.frame++;
    if (view === 'select' && this.age >= this.nextLine) {
      const spoken=this.host.cue?.(this.idleCue%3===2?'signature':'lobby_idle');
      if(spoken)this.idleCue++;
      this.nextLine = this.age + (spoken?42:3);
    }
    if(view==='results'&&!this.totalsShown&&this.age>=timing.best){this.totalsShown=true;this.leftDirty=true;}
    if(view==='unlock'){
      const elapsed=this.age-this.awardStarted;
      this.awardArt.reveal(elapsed);
      this.awardBoard.surface.mesh.visible=elapsed>=timing.unfold;
      if(elapsed>=.035)this.awardPanels.tick();
    }
    this.paint();
    this.layout();
    if(this.host.lobbyFrameGap?.()){
      this.pressed=this.lobbyDrag=undefined;
      this.processInputs([],0);
    }else if(this.foldValue===1)this.processInputs(this.host.inputs(),dt);
    if (view !== this.view) return;
    this.rayVisuals.update(this.hands, this.primary);

    const primary = this.primary && this.pointers[this.primary];
    const pressed = this.pressed;
    const board = pressed?.board ?? (primary ? primary.hit.board : undefined);
    const area = pressed?.area ?? (primary ? primary.hit.area : undefined);
    if(this.quickLobby){
      this.hover.show();
      const focus=this.lobbyDrag?{id:this.quickList?quickScrollbarId:lobbyScrollbarId,pressed:true}:area?{id:area.id,pressed:!!pressed}:undefined;
      if(focus?.id!==this.lobbyFocus?.id||focus?.pressed!==this.lobbyFocus?.pressed){
        const old=this.lobbyFocus;
        this.lobbyFocus=focus;
        if(isLobbyListArea(focus?.id)||isLobbyListArea(old?.id))this.lobbyListDirty=true;
        if((focus&&!isLobbyListArea(focus.id)&&!isQuickStripArea(focus.id))||
          (old&&!isLobbyListArea(old.id)&&!isQuickStripArea(old.id)))this.centerDirty=true;
        this.quick.update(this.host.lobbyChoices!(),this.now,!this.quickList,isQuickStripArea(focus?.id)?focus:undefined);
      }
      this.paint();
    }else this.hover.show(board,area,!!pressed);
    if (view === 'select' && !this.quickLobby || view === 'settings') {
      const row = (id?: string) => id?.startsWith('song/') ? Number(id.slice(5)) - this.first : -1;
      this.rows.update(this.rowsAge, dt, this.songIndex() - this.first, row(area?.id), row(pressed?.id));
    } else if (view === 'results') {
      if(!this.stamped&&this.age>=timing.rank){this.stamped=true;this.emit('rankStamp',undefined);}
      this.motion.update(this.age);
    }
    if (this.coach.root.visible) this.coach.update(time,this.host.eyeHeight());
  }

  dispose() {
    if (this.disposed) return;
    this.hide();
    this.stopAudioPreview(true);
    this.disposed = true;
    this.root.removeFromParent();
    this.releaseFonts?.();
    if (this.audioContext) void this.audioContext.close().catch(() => {});
    this.listeners.clear();
    this.charts.clear();
    this.modePanels.reset();
    this.quick.dispose();this.rows.dispose(); this.motion.dispose(); this.coach.dispose(); this.hover.dispose();
    for(const board of [...this.fullBoards,this.pause])board.dispose();
    this.modeVeil?.dispose();
    this.awardArt.dispose();this.awardPlate.dispose();this.shade.geometry.dispose();this.shade.material.dispose();
    this.rayVisuals.dispose();
    this.punchLabels?.dispose();
    this.root.clear();
  }

  private emit<K extends keyof MenuEvents>(name: K, data: MenuEvents[K]) {
    for (const callback of this.listeners.get(name) ?? []) callback(data as never);
  }

  private songIndex() {
    return this.host.songs.findIndex(item => item.id === this.selection.songId);
  }

  private enter(view: MenuView) {
    this.awardPanels.reset();
    if(view==='unlock'&&!this.awardPlateReady){
      this.awardPlate.paint(c=>outline(c,awardBounds));this.awardPlateReady=true;
    }
    if((this.view==='select'||this.view==='choices')&&view!==this.view)this.host.lobbySelection?.(undefined);
    this.quickList=this.lobbyFocus=this.lobbyDrag=undefined;
    this.quickLayout=undefined;
    this.settingPage='play';this.settingsRowPage=0;this.environmentPage=null;
    for(const board of this.fullBoards)board.root.visible=false;
    this.shade.visible=false;
    this.fold(1);this.activeView = view;
    this.root.visible = true;
    this.center.root.visible = this.left.root.visible = view !== 'pause'&&!this.inLobby;
    if(view==='settings'){
      this.center.root.visible=false;
      this.settingsPanel.root.visible=true;
    }
    this.coach.root.visible = view !== 'pause';
    this.coach.setLobby(this.inLobby);
    this.lobby.root.visible=this.lobbyList.root.visible=this.quickLobby;
    if(view==='settings'&&this.host.lobbyChoices)this.left.root.visible=false;
    this.coach.showVoice();
    this.pause.root.visible = view === 'pause';
    // Prevent a newly visible screen from receiving clicks on the previous canvas.
    for(const board of [...this.fullBoards,this.pause])board.areas.length=0;
    this.hover.show();
    this.age = this.rowsAge = 0;
    this.centerDirty = this.leftDirty = this.lobbyListDirty = true;
    this.pressed = undefined;
    this.result = undefined;
    this.motion.hide();
    this.rows.hide();
    this.nextLine = Infinity;
    this.stopAudioPreview();
    this.setTargets();
  }

  private layout() {
    const eye = this.host.eyeHeight();
    const y = eye - .05;
    this.center.root.position.set(0, y, -2.3);
    this.settingsPanel.root.position.copy(this.center.root.position);
    this.lobby.root.position.set(0,eye-.028,-2.24);
    this.modePanel.root.visible=(this.view==='select'||this.view==='hiit')&&!this.quickList&&!!this.host.selectMode;
    this.hiitBoard?.root.position.copy(this.lobby.root.position);
    this.modePanel.root.position.set(-1.327,eye+.145,-2.115);
    this.modePanel.root.rotation.y=.30;
    this.lobbyList.root.position.copy(this.lobby.root.position);
    this.quick.strip.root.position.set(0,eye-.687,-2.24);
    if(this.host.lobbyChoices)this.quick.update(this.host.lobbyChoices(),this.now,this.quickLobby&&!this.quickList,
      isQuickStripArea(this.lobbyFocus?.id)?this.lobbyFocus:undefined);
    this.left.root.position.set(-2.3 * Math.sin(LEFT_ANGLE), y, -2.3 * Math.cos(LEFT_ANGLE));
    this.pause.root.position.set(0, y, -1.2);
    const records=this.view==='records',summary=this.view==='summary',next=this.view==='choices';
    this.gallery.root.position.set(records?-.46:.18,y,-2.4);
    this.nextBoard.root.position.set(0,y+.01,-2.3);
    this.sessionBoard.root.position.set(.08,y+.02,-2.47);
    this.sessionAwards.root.position.set(-1.46,y+.02,-2.47);
    this.awardBoard.root.position.set(0,y+.04,-2.12);
    this.shade.position.y=eye;
    this.categories.root.position.set(records?1.04:-2.46*Math.sin(.69),y,records?-2.4:-2.46*Math.cos(.69));
    this.categories.root.rotation.y=records?-.24:LEFT_ANGLE;
    const settings=this.view==='settings';
    const coachX=this.partnerPreview&&this.profile.partnerSide==='right'?-1.36:1.36;
    this.coach.layout(summary?1.76:settings?coachX:this.inLobby?1.635:next?1.56:1.54,summary?-2.78:settings?-2.47:this.inLobby?-2.22:next?-2.12:-2.15,summary?.74:settings?.92:this.inLobby||next?.85:1);
    for(const board of [...this.fullBoards,this.pause]){
      const delayed=board===this.left||board===this.quick.strip||board===this.sessionAwards||board===this.categories&&!records;
      const reveal=glassReveal(this.age-(delayed?timing.stagger:0))*this.foldValue;
      board.root.scale.setScalar(glassScale(reveal));
      const glass=boardGlass(board.root);
      if(glass)glass.opacity=reveal;
    }
    for (const target of this.targets) target.position.y = eye - (target.id==='start'?.575:.55);
    if(!this.modeChanging)this.punchLabels?.update(this.targets,this.profile.mode==='sword');
    this.root.updateWorldMatrix(true, false);
  }

  private drawModePanel(current:GameMode|'hiit',activeFocus?:LobbyFocus,prepare=false){
    return drawLobbyNav(this.modePanel,current,activeFocus,prepare,this.host.hiit?.title);
  }

  private paint(force=false) {
    if(this.quickLobby&&!this.quickList&&this.lobbyListDirty){
      const paintStart=performance.now();
      drawLobbySongList(this.lobbyList,this.lobbySongs,this.selection,this.lobbyOffset,this.favorites,id=>this.bestRank(id),this.lobbyFocus,this.profile.mode);
      this.lobbyListDirty=false;
      timingSpan('lobby/song-list-paint',paintStart);
    }
    if ((!this.centerDirty && !this.leftDirty) || !force&&this.frame < this.nextPaint) return;
    switch (this.view) {
      case 'choices':if(this.centerDirty)this.paintNext(this.selection);break;
      case 'summary':{
        const w=this.host.workout!,s=this.summary!;
        if(this.centerDirty)drawSummary(this.sessionBoard,w.progress,s,this.page);
        if(this.leftDirty&&s.unlocked.length)drawSessionAwards(this.sessionAwards,w.progress,s,this.awardPage);break;
      }
      case 'records':{
        const p=this.host.workout!.progress;
        if(this.centerDirty)drawRecords(this.gallery,p,this.page,this.backLabel);
        if(this.leftDirty)drawLifetime(this.categories,p);break;
      }
      case 'milestones':{
        const p=this.host.workout!.progress;
        if(this.centerDirty)drawMilestones(this.gallery,p,this.category);
        if(this.leftDirty)drawMilestoneCategories(this.categories,p,this.page,this.category,this.backLabel);
        break;
      }
      case 'medal':case 'unlock':
        if(this.centerDirty&&this.award)drawAward(this.awardBoard,this.host.workout!.progress,this.award,
          this.view==='unlock'?this.awardIndex:0,this.view==='unlock'?this.pendingAwards.length:1,this.view==='unlock',this.awardArt.mesh.visible);
        break;
      case 'hiit':
        if(this.centerDirty){if(this.host.selectMode)this.drawModePanel('hiit');this.host.hiit!.draw(this.hiitBoard!);}
        break;
      case 'prompt':
        if(this.prompt&&this.centerDirty)drawPrompt(this.center,this.prompt);
        break;
      case 'select':
        if(this.centerDirty&&this.host.selectMode)this.drawModePanel(this.profile.mode,this.lobbyFocus);
        if(this.centerDirty){
          if(this.quickLobby){
            const paintStart=performance.now();
            if(this.quickList)this.quick.drawList(this.lobby,this.quickList,this.host.lobbyChoices!(),this.quickOffset,this.lobbyFocus);
            else drawLobbySongs(this.lobby,this.host.songs[this.songIndex()],this.selection,this.lobbySongs,this.favorites,
              this.records.best(this.selection.songId,this.selection.difficulty),this.profile.weight,this.lobbyFocus,this.profile.mode);
            timingSpan('lobby/board-paint',paintStart,{list:this.quickList??null});
          }else if(this.environmentPage!==null)this.environmentCards.draw(this.center,this.profile,this.environmentPage);
          else drawSelect(this.center,this.host.songs[this.songIndex()],this.selection,this.chartState,
            this.records.best(this.selection.songId,this.selection.difficulty),!!this.host.workout,this.environmentTitle());
        }
        break;
      case 'settings':
        if(this.centerDirty){
          this.center.root.visible=this.environmentPage!==null;
          this.settingsPanel.root.visible=!this.center.root.visible;
          if(this.environmentPage!==null)this.environmentCards.draw(this.center,this.profile,this.environmentPage);
          else drawSettings(this.settingsPanel,this.profile,this.settingPage,this.environmentTitle(),!!this.host.lobbyChoices,this.settingHand,this.settingsRowPage,this.backLabel);
        }
        break;
      case 'results':
        if (this.result && this.centerDirty) {
          const { data, receipt } = this.result;
          drawResult(this.center,data,!!this.host.workout);

          this.motion.show(data, receipt.isNewBest);
        }
        if(this.result&&this.leftDirty)drawWorkout(this.left,this.result.data,this.result.receipt,this.totalsShown);
        break;
      case 'pause':
        if (this.centerDirty) drawPause(this.pause,this.profile,this.settingPage,this.alignmentNoticeUntil>0,this.pauseSettings,this.settingHand,this.settingsRowPage);
        break;
    }
    if (this.leftDirty && !this.quickLobby && (this.view === 'select' || this.view === 'settings'&&!this.host.lobbyChoices)) {
      this.rows.draw(this.host.songs,this.first,id=>this.bestRank(id),
        this.host.workout?id=>getSongBest(this.host.workout!.progress,id,this.profile.mode)?.score:undefined);
    }
    this.centerDirty = this.leftDirty = false;
    this.nextPaint = this.frame + 2;
  }

  private bestRank(id:string,mode=this.profile.mode,best=this.records.best,cache=this.ranks){
    if(!cache.has(id)){
      const ranks=['S','A','B','C','D'] as const;
      const records=difficulties.map(difficulty=>best(id,difficulty));
      const rank=this.host.workout&&getSongBest(this.host.workout.progress,id,mode)?.run?.rank;
      cache.set(id,rank??ranks.find(rank=>records.some(record=>record?.rank===rank))??(records.some(record=>record?.plays)?null:undefined));
    }
    return cache.get(id);
  }

  private loadSelection(preview: boolean) {
    if(this.quickLobby){
      this.redrawSelection();
      if(preview)this.requestPreview();
      return;
    }
    const selected = this.selection;
    const song = this.host.songs[this.songIndex()];
    const path = song?.charts[selected.difficulty];
    const ticket = ++this.chartTicket;
    this.chart = undefined;
    this.chartState = { status: path ? 'loading' : 'idle' };
    this.centerDirty = true;
    this.setTargets();
    if (!song || !path) return;
    const id = chartKey(selected);
    let job = this.charts.get(id);
    if (!job) {
      job = Promise.resolve().then(() => this.host.loadChart(selected.songId, selected.difficulty)).then(chart => {
        if (chart.songId !== selected.songId || chart.difficulty.id !== selected.difficulty) throw new Error('곡과 채보가 일치하지 않습니다.');
        return chart;
      });
      this.charts.set(id, job);
      void job.catch(() => { if (this.charts.get(id) === job) this.charts.delete(id); });
    }
    if(preview)this.requestPreview();
    void job.then(chart => {
      if (ticket !== this.chartTicket || this.disposed) return;
      this.chart = chart;
      this.refreshEstimate();
      this.setTargets();
    }).catch(() => {
      if (ticket !== this.chartTicket || this.disposed) return;
      this.chartState = { status: 'error' };
      this.centerDirty = true;
    });
  }

  private refreshEstimate() {
    if (!this.chart) return;
    this.chartState = { status: 'ready', stats: chartStats(this.chart), kcal: estimateKcal(this.chart, this.profile.weight) };
    this.centerDirty = true;
  }

  private requestPreview(toggle = false, selected: Selection | undefined = this.selection) {
    const song = this.host.songs.find(item => item.id === selected?.songId);
    const path = song?.charts[selected!.difficulty];
    if (!song || !path || this.host.previewAvailable?.() === false) return;
    if (toggle && (this.previewSong === song.id || this.preview.songId === song.id)) {
      this.stopAudioPreview();
      return;
    }
    if (this.previewSong === song.id) return;
    this.previewRequest?.abort();
    this.previewRequest = this.previewSong = undefined;
    if (this.preview.songId === song.id) return;
    this.preview.cancelPending();
    if (this.preview.songId === song.id) return;
    this.previewSong = song.id;
    const request = new AbortController();
    this.previewRequest = request;
    void this.loadPreview(song, path, selected!, request, performance.now() / 1000).finally(() => {
      if (this.previewRequest !== request) return;
      this.previewRequest = this.previewSong = undefined;
    });
  }

  private async loadPreview(song: SongEntry, chartPath: string, selected: Selection, request: AbortController, time: number) {
    try {
      const chartURL = new URL(chartPath, this.indexURL);
      const chart = this.charts.get(chartKey(selected)) ?? (!song.audio || chartURL.protocol === 'blob:'
        ? this.host.loadChart(song.id, selected.difficulty)
        : undefined);
      const metadata = await chart;
      if (request.signal.aborted) return;
      const audio = song.audio ? new URL(song.audio, this.indexURL) : metadata?.audio && new URL(metadata.audio, chartURL);
      if (!audio) return;
      let sections = validSections((metadata as (MenuChart & { sections?: unknown }) | undefined)?.sections);
      if (!sections.length && (song.analysis || chartURL.protocol !== 'blob:')) {
        const analysisURL = song.analysis ? new URL(song.analysis, this.indexURL) : new URL('analysis.json', chartURL);
        try {
          const response = await fetch(analysisURL, { signal: request.signal });
          if (response.ok) sections = validSections((await response.json())?.sections);
        } catch { /* Fall back to the chart or song duration. */ }
      }
      if (!request.signal.aborted) this.preview.queue(song.id, audio.href, previewStart(metadata?.duration ?? song.duration, sections), time);
    } catch { /* Preview can be unavailable independently of the selection. */ }
  }

  stopAudioPreview(immediate = false) {
    this.previewRequest?.abort();
    this.previewRequest = this.previewSong = undefined;
    this.preview.stop(immediate);
    this.host.stopPausedMusicPreview?.(immediate);
  }

  private setTargets() {
    const y = this.host.eyeHeight() - .55;
    const target = (id: PunchTarget['id'], label: string, color: string, x = 0, hand?: MenuHand): PunchTarget =>
      ({ id, label, position: new T.Vector3(x, id==='start'?y-.025:y, id==='start'?-.81:-.78), color, hand,scale:id==='start'?1.08:id==='retry'?.82:1 });
    switch (this.view) {
      case 'select': this.targets = canStart(this.host.songs,this.selection)&&(this.quickLobby?!!this.selection.songId&&!this.quickList:this.chartState.status === 'ready'&&this.environmentPage===null) ? [target('start', startLabel(this.profile.mode==='sword'), C.yellow, .02)] : EMPTY; break;
      case 'hiit': this.targets = this.host.hiit!.startable?[target('start', startLabel(this.profile.mode==='sword'), C.yellow, .02)]:EMPTY; break;
      case 'settings': this.targets = EMPTY; break;
      case 'results': this.targets = this.host.workout?EMPTY:this.nextSelection()?[target('retry','다시',C.edge,-.28,'left'),target('next','다음 곡',C.yellow,.28,'right')]:[target('retry','다시',C.yellow)]; break;
      default: this.targets = EMPTY;
    }
    showStartOrb(this.host.scene,this.targets[0]?.id==='start'?this.targets[0].color:undefined);
    if (this.loaded&&!this.modeChanging) this.punchLabels?.update(this.targets,this.profile.mode==='sword');
  }

  private environmentTitle(){
    return this.environmentCards.options.find(entry=>entry.id===this.profile.environment)?.title??'장소 선택';
  }

  private setListOffset(offset:number){
    if(!this.quickLayout){this.setLobbyOffset(offset);return;}
    const {content,bounds}=this.quickLayout;
    const next=clampListScroll(offset,content,bounds.h);
    if(next===this.quickOffset)return;
    this.quickOffset=next;
    this.centerDirty=true;
  }

  private processInputs(inputs: readonly MenuInput[], dt: number) {
    const boards = this.view === 'pause' ? this.pauseBoards : this.quickList ? this.quickListBoards : this.fullBoards;
    const list=this.quickLayout;
    const scrollBoard=list?this.lobby:this.lobbyList;
    const content=list?.content??lobbyContentHeight(this.lobbySongs.visible.length);
    const viewHeight=list?.bounds.h??lobbyListBounds.h;
    const listTop=list?.bounds.y??0;
    const offset=list?this.quickOffset:this.lobbyOffset;
    const drag = this.lobbyDrag;
    let command: { pointer: MenuRay; area: Area; board: Board } | undefined;
    let scroll = 0;
    let stickDelta = 0, wheel = 0;
    if(this.quickLobby&&content>viewHeight&&!drag)for(const input of inputs){
      if(input.wheelY!==undefined)wheel+=input.wheelY;
      else{
        const delta = lobbyStickDelta(input.stickY,dt);
        if(Math.abs(delta)>Math.abs(stickDelta))stickDelta=delta;
      }
    }
    let quickStep: {kind:LobbyChoiceKind;dir:number}|undefined;
    let back = false;
    let seen = 0;
    for (const input of inputs) {
      const pointer = this.pointers[input.hand];
      const first = !pointer.present;
      pointer.present = true;
      seen |= input.hand === 'left' ? 1 : 2;
      const previous = pointer.hovered;
      pointer.hovered = pointer.read(input, boards);
      const click = !first && input.trigger && !pointer.trigger;
      const grabScrollbar = !!input.pointerHeld && !pointer.pointerHeld && isScrollbar(pointer.hovered);
      const exit = !first && input.buttonB && !pointer.back;
      const stick = !this.quickLobby && Math.abs(input.stickY) > .56 ? Math.sign(input.stickY) : 0;
      const scrollTick = !!stick && !first && (stick !== pointer.stick || this.now >= pointer.repeatAt);
      if (stick && (first || scrollTick)) pointer.repeatAt = this.now + (stick === pointer.stick ? .14 : .34);
      if (!this.primary || click || grabScrollbar || exit || scrollTick || pointer.hovered !== previous && !first && !!pointer.hovered ||
          pointer.prevOrigin.distanceToSquared(input.rayOrigin) > .06 ** 2 ||
          pointer.prevDirection.dot(input.rayDir) < .9987) {
        if (!first || !this.primary) this.primary = input.hand;
        pointer.prevOrigin.copy(input.rayOrigin);
        pointer.prevDirection.copy(input.rayDir).normalize();
      }
      if (pointer.hovered && pointer.hovered !== previous && !drag &&
          (!(stickDelta||wheel)||pointer.hit.board!==scrollBoard)) this.host.haptic(input.hand, .15, 15);
      if(drag?.hand===input.hand){
        this.primary=input.hand;
        if(!(input.pointerHeld??input.trigger))this.lobbyDrag=undefined;
        else{
          const y=pointer.yOn(scrollBoard);
          if(y!==undefined)this.setListOffset(listScrollFromThumb(y-listTop-drag.grab,content,viewHeight));
        }
      }
      if(!drag&&click&&!pointer.hit.area){
        for(const target of this.targets){
          if(target.id==='start'&&pointer.hit.board)continue;
          const delta=this.targetDelta.copy(target.position).sub(pointer.origin);
          const distance=delta.dot(pointer.direction);
          if(distance>0&&distance<pointer.hit.distance&&delta.addScaledVector(pointer.direction,-distance).lengthSq()<(.19*(target.scale??1))**2){
            this.activate(target.id,input.hand);pointer.trigger=true;return;
          }
        }
      }
      if ((click||grabScrollbar) && pointer.hit.area && pointer.hit.board) command = { pointer, area: pointer.hit.area, board: pointer.hit.board };
      if (scrollTick) scroll = stick;
      const stickX=Math.abs(input.stickX??0)>.56?Math.sign(input.stickX!):0;
      if(this.quickLobby&&!first&&stickX&&Math.abs(input.stickX!)>Math.abs(input.stickY)&&stickX!==pointer.stickX){
        const kind=pointer.hit.area?.id.split('/')[1] as LobbyChoiceKind|undefined;
        if(pointer.hit.board===this.quick.strip&&kind)quickStep={kind,dir:stickX};
      }
      pointer.stickX=stickX;
      back ||= exit;
      pointer.trigger = input.trigger;
      pointer.pointerHeld = !!input.pointerHeld;
      pointer.back = input.buttonB;
      pointer.stick = stick;
    }
    for (const pointer of this.hands) {
      if (!(seen & (pointer.hand === 'left' ? 1 : 2))) {
        if (this.primary === pointer.hand) this.primary = undefined;
        if (this.lobbyDrag?.hand === pointer.hand) this.lobbyDrag = undefined;
        pointer.hide();
      }
    }
    if(drag){
      if(this.lobbyDrag)this.primary=drag.hand;
      return;
    }
    if (this.pressed) {
      if (this.now >= this.pressed.until) {
        const { id, hand, board } = this.pressed;
        this.pressed = undefined;
        this.activate(id, hand, board===this.lobbyList);
      }
      return;
    }
    if(back&&this.view==='unlock'){this.activate('awardSkip');}
    else if(back&&this.view==='medal'){this.activate('gallery');}
    else if(back&&(this.view==='milestones'||this.view==='records')){this.activate('back');}
    else if(back&&this.quickList){this.activate('quickBack');}
    else if(back&&this.environmentPage!==null){this.activate('environmentBack');}
    else if (back && (this.view === 'settings' || this.view === 'pause')) {
      this.activate(this.view === 'settings' ? 'back' : 'resume');
    } else if (command) {
      const { pointer, area, board } = command;
      this.host.haptic(pointer.hand, .4, 30);
      this.tap.play();
      if(isScrollbar(area.id)){
        const thumb=listScrollbar(offset,content,viewHeight);
        const boardY=pointer.yOn(scrollBoard);
        if(!thumb||boardY===undefined)return;
        const y=boardY-listTop;
        const onThumb=y>=thumb.y&&y<=thumb.y+thumb.height;
        const grab=onThumb?y-thumb.y:thumb.height/2;
        this.lobbyDrag={hand:pointer.hand,grab};
        if(!onThumb)this.setListOffset(listScrollFromThumb(y-grab,content,viewHeight));
      }else this.pressed = { id: area.id, board, area, until: this.now + (area.id.startsWith('quickStep/')?.048:.075), hand: pointer.hand };
    } else if(quickStep){
      this.tap.play();this.activate('quickStep/'+quickStep.kind+'/'+quickStep.dir);
    } else if(stickDelta||wheel){
      this.setListOffset(offset+stickDelta+wheel);
    } else if(scroll && (this.view==='summary'||this.view==='records'||this.view==='milestones')){
      this.turnPage(scroll);
    } else if(scroll&&this.environmentPage!==null){
      this.activate('environmentPage/'+scroll);
    } else if(scroll&&this.settingsOpen){
      if(!this.turnSettingsRows(scroll)&&this.view==='settings'&&!this.host.lobbyChoices)this.scroll(scroll);
    } else if(scroll&&this.view==='select'){
      this.scroll(scroll);
    }
  }

  private get settingsOpen(){return this.view==='settings'||this.view==='pause'&&this.pauseSettings;}

  private turnSettingsRows(step:number){
    const paused=this.view==='pause';
    const rows=settingRows(this.settingPage,this.profile,paused,!paused&&!!this.host.lobbyChoices,this.settingHand);
    const {count,index}=settingRowsPage(rows,this.settingsRowPage+step);
    if(this.settingsRowPage!==index){
      this.settingsRowPage=index;
      this.centerDirty=true;
    }
    return count>1;
  }

  private scroll(step: number) {
    const next = Math.max(0, Math.min(Math.max(0, this.host.songs.length - listSize), this.first + step));
    if (this.first === next) return;
    if(this.view==='select')this.nextLine=this.age+32;
    this.first = next;
    this.rowsAge = 0;
    this.leftDirty = true;
  }

  private nextLibrary(choice:Selection){
    return workoutLibrary(this.lobbySongs,this.host.songs,choice.songId);
  }
  /** The songs offered after a workout, kept while the board is open so a choice never shuffles them. */
  private offers?:{key:string;songs:readonly {id:string;reason:string}[];picked:number;seen:Set<string>};
  private nextOffers(choice:Selection){
    const {songs,allowed,label}=this.nextLibrary(choice);
    const key=JSON.stringify([this.profile.mode,choice,label]);
    if(this.offers?.key!==key){
      const picked=this.offers?.songs[this.offers.picked]?.id;
      this.offers={key,songs:[],picked:0,seen:new Set()};
      this.offerSongs(choice,picked);
    }
    return {songs,allowed,label,offers:this.offers!};
  }
  /** Ask the host for songs that were not offered yet; `keep` stays selected when it is among them. */
  private offerSongs(choice:Selection,keep?:string){
    const offers=this.offers!,{allowed}=this.nextLibrary(choice);
    const ask=()=>this.host.recommendSet?.(choice,{allowed,skip:offers.seen});
    let found=ask();
    if(offers.songs.length&&found?.every(({song})=>offers.seen.has(song.id))){
      // Every song had its turn, so a new round begins with those that are not on the board now.
      offers.seen=new Set(offers.songs.map(({id})=>id));found=ask();
    }
    const single=found?undefined:this.host.recommend?.(choice,allowed);
    const list=found??(single&&single.song.id!==choice.songId?[single]:[]);
    offers.songs=list.map(({song,reason})=>({id:song.id,reason}));
    offers.picked=Math.max(0,offers.songs.findIndex(({id})=>id===keep));
    for(const {id} of offers.songs)offers.seen.add(id);
  }
  /** The song and level the start button begins, or undefined when only the last song is left. */
  private get offered():Selection|undefined{
    const id=this.offers?.songs[this.offers.picked]?.id;
    return id===undefined?undefined:{...this.selection,songId:id};
  }
  /** Repaint, and start loading the song that the start button now begins. */
  private offerChanged(){this.centerDirty=true;this.host.lobbySelection?.(this.offered);}
  private nextCard(song:SongEntry,reason:string):NextCard{
    const levels:NextCard['levels']={};
    for(const difficulty of difficulties)if(song.charts[difficulty]){
      const best=this.records.best(song.id,difficulty);
      levels[difficulty]={hpm:song.stats?.[difficulty]?.hpm,rank:best?.rank,plays:best?.plays??0};
    }
    return {id:song.id,title:song.title,artist:song.artist??'',duration:song.duration,bpm:song.bpm,reason,
      favorite:this.favorites.ids.has(song.id),levels};
  }
  private paintNext(choice:Selection){
    const {songs,label,offers}=this.nextOffers(choice),{difficulty}=choice;
    const current=this.host.songs.find(song=>song.id===choice.songId);
    const again=current?.charts[difficulty]?current:undefined;
    const cards=offers.songs.flatMap(({id,reason})=>{
      const song=this.host.songs.find(song=>song.id===id);
      return song?[this.nextCard(song,reason)]:[];
    });
    const replay=!cards.length&&!!again;
    const open=Object.fromEntries(difficulties.map(d=>[d,songs.some(song=>!!song.charts[d])])) as Record<Difficulty,boolean>;
    const playable=songs.filter(song=>song.charts[difficulty]),others=playable.filter(song=>song.id!==choice.songId);
    const summary=this.host.workout?.summary(),runs=summary?.results??[];
    drawNext(this.nextBoard,{
      cards:replay?[this.nextCard(again!,'방금 한 곡')]:cards,picked:replay?0:offers.picked,difficulty,open,
      advice:adviseLevel(runs[runs.length-1],d=>open[d]),
      list:label,total:playable.length,again:again?.title,replay,more:others.length>NEXT_CHOICES,random:others.length>0,
      session:{songs:runs.length,seconds:summary?.totals.seconds??0,kcal:summary?.totals.kcal??0},
    });
  }
  private nextSelection() {
    const index = this.songIndex();
    for (let offset = 1; offset < this.host.songs.length; offset++) {
      const song = this.host.songs[(Math.max(index, 0) + offset) % this.host.songs.length];
      if (hasLevels(song)) return this.preference.select(this.host.songs, song.id);
    }
  }

  private changeSettings(patch:Partial<import('./types').MenuSettings>){
    Object.assign(this.profile,patch);
    if(patch.coach)this.coach.setCoach(patch.coach);
    this.centerDirty=true;
    this.emit('settingsChanged',patch);
    if(patch.musicVolume){
      if(this.view==='settings'&&this.settingPage==='voice')this.requestPreview();
      if(this.view==='pause'&&this.pauseSettings&&this.settingPage==='voice')this.host.previewPausedMusic?.();
    }
    if(patch.mood)this.profile.mood=this.host.profile(this.selected.difficulty).mood;
    if(patch.separateHands!==undefined)Object.assign(this.profile,this.host.profile(this.selected.difficulty));
    if(this.settingsOpen)this.turnSettingsRows(0);
  }

  private filterLibrary(view:LibraryView):void{
    if(!this.quickLobby||this.quickList)return;
    if(view==='recent'&&!this.lobbySongs.hasRecent||view==='favorites'&&!this.lobbySongs.hasFavorites)return;
    if(view==='imports'&&!this.lobbySongs.hasImports)return;
    this.favorites.setOnly(view==='favorites');
    this.recentOnly=view==='recent';
    this.importsOnly=view==='imports';
    this.refreshLobbySongs();
    const selection=this.selectionIn(this.lobbySongs,this.host.songs,this.selection);
    const changed=selection.songId!==this.selection.songId;
    this.selection=selection;
    this.profile={...this.host.profile(selection.difficulty)};
    this.keepLobbySelectionVisible();
    this.redrawSelection();
    if(changed)this.requestPreview();
  }

  lobbyKey(code:string,repeat=false){
    if(this.quickList||this.modeChanging||this.switching||this.pressed||!this.isUnfolded)return false;
    if(this.view==='hiit'){if(repeat||code!=='Enter')return false;this.unlockAudio();this.activate('start');return true;}
    if(!this.quickLobby){
      if(!this.host.workout||repeat)return false;
      const click=(board:Board,id:string)=>{
        if(!board.root.visible||!board.surface.mesh.visible||!board.areas.some(area=>area.id===id))return false;
        this.unlockAudio();this.activate(id);return true;
      };
      if(this.view==='results'&&code==='Enter')return click(this.center,'afterResult');
      if(this.view==='unlock'){
        if(code==='Enter')return click(this.awardBoard,'awardSkip')||click(this.awardBoard,'awardNext');
        if(code==='ArrowRight')return click(this.awardBoard,'awardNext');
      }
      if(this.view==='choices'&&!this.centerDirty){
        if(code==='Enter'){
          return ['next','retry','toSelect'].some(id=>click(this.nextBoard,id));
        }
        if(code==='KeyR')return click(this.nextBoard,'random');
        if(code==='KeyN')return click(this.nextBoard,'nextMore');
        if(code==='Space'){this.unlockAudio();this.requestPreview(true,this.offered);return true;}
        if(code==='ArrowUp'||code==='ArrowDown')
          return click(this.nextBoard,'pick/'+((this.offers?.picked??0)+(code==='ArrowDown'?1:-1)));
        if(code==='ArrowLeft'||code==='ArrowRight'){
          const step=code==='ArrowRight'?1:-1;
          for(let i=difficulties.indexOf(this.selection.difficulty)+step;i>=0&&i<difficulties.length;i+=step)
            if(click(this.nextBoard,'nextDifficulty/'+difficulties[i]))return true;
        }
      }
      if(this.view==='summary'){
        if(code==='Enter')return click(this.sessionBoard,'toSelect');
        if(code==='PageUp'||code==='PageDown')return click(this.sessionBoard,'page/'+(code==='PageUp'?-1:1));
      }
      return false;
    }
    const rows=this.lobbySongs.visible;
    const at=rows.findIndex(({song})=>song.id===this.selection.songId);
    const next=(id:string)=>{this.unlockAudio();this.activate(id);return true;};
    if(['ArrowDown','ArrowUp','Home','End','PageDown','PageUp'].includes(code)){
      const forward=code==='Home'||code==='ArrowDown'||code==='PageDown';
      const step=forward?1:-1;
      const start=code==='Home'?0:code==='End'?rows.length-1:
        Math.max(0,Math.min(rows.length-1,at+step*(code.startsWith('Page')?lobbyPageSize:1)));
      for(let i=start;i>=0&&i<rows.length;i+=step)if(hasLevels(rows[i].song)){
        if(at!==i)next('song/'+rows[i].index);
        break;
      }
      return true;
    }
    if(code==='ArrowLeft'||code==='ArrowRight'){
      const dir=code==='ArrowRight'?1:-1;
      for(let i=difficulties.indexOf(this.selection.difficulty)+dir;i>=0&&i<difficulties.length;i+=dir)
        if(rows[at]?.song.charts[difficulties[i]])return next('difficulty/'+difficulties[i]);
      return true;
    }
    if(repeat)return false;
    if(code==='Enter')return next('start');
    if(code==='Space'){this.unlockAudio();this.requestPreview(true);return true;}
    if(code==='KeyM')return next('mode/'+(this.profile.mode==='sword'?'boxing':'sword'));
    if(code==='KeyR')return next('randomSong');
    if(code==='KeyF')return next('favorite');
    if(code==='KeyI'&&this.lobbySongs.hasImports)return next('importedSongs');
    return false;
  }

  private activate(id: string, hand?: MenuHand, clickedLobbyRow=false) {
    if (!this.view || this.modeChanging) return;
    const [type, parameter, step] = id.split('/');
    if(this.view==='select')this.nextLine=this.age+32;
    switch (type) {
      case 'mode':
        if(parameter==='hiit'){
          const page=this.host.hiit;if(this.view!=='select'||!page)break;
          // It is done with gloves on. From dual sword, the hands change first and showMode() comes back to this page.
          if(this.profile.mode==='sword'&&this.host.selectMode){
            page.open(true);if(this.host.selectMode('boxing')!==true)this.showMode();
          }else this.switchPanels(()=>{this.showHiit();page.open(true);});
          break;
        }
        if(this.inLobby&&this.host.selectMode&&(parameter==='sword'||parameter==='boxing')){
          if(this.view==='hiit')this.host.hiit!.open(false);
          if(parameter===this.profile.mode){if(this.view==='hiit')this.switchPanels(()=>this.showSelect());break;}
          if(this.host.selectMode(parameter)!==true){
            this.chartTicket++;this.charts.clear();this.chart=undefined;this.stopAudioPreview();
            this.showSelect({songId:this.selection.songId});
          }
        }
        break;
      case 'exit':this.emit('exit',undefined);break;
      case 'records': case 'summary': this.overview(type);break;
      case 'afterResult':
        if(this.view==='results'&&this.host.workout){
          if(this.age<timing.results)this.finishTally();
          else this.afterResult();
        }
        break;
      case 'awardNext':if(this.view==='unlock')this.advanceAward();break;
      case 'awardSkip':
        if(this.view==='unlock'&&this.awardBoard.surface.mesh.visible)this.overview('choices');
        break;
      case 'category':
        this.category=Number(parameter);this.centerDirty=this.leftDirty=true;this.prepareGallery();break;
      case 'gallery':this.overview('milestones',this.view!=='medal');break;
      case 'medal':{
        const stage=milestones.find(s=>s.id===parameter&&s.level===Number(step));
        if(stage&&(this.host.workout?.progress.unlocked[stage.id]??0)>=stage.level){this.award=stage;this.overview('medal',false);}break;
      }
      case 'awardPage':{
        const pages=Math.ceil(latestArtwork(this.summary?.unlocked??[]).length/awardsSize);
        this.awardPage=Math.max(0,Math.min(pages-1,this.awardPage+Number(parameter)));this.leftDirty=true;break;
      }
      case 'page':this.turnPage(Number(parameter));break;
      case 'random':{
        const song=this.host.random?.(this.selection,this.nextLibrary(this.selection).allowed);if(song)this.emit('random',{...this.selection,songId:song.id});break;
      }
      case 'prompt':this.emit('prompt',parameter);break;
      case 'favorite':{
        const song=this.host.songs[this.songIndex()];
        if(!this.quickLobby||this.quickList||!song)break;
        this.favorites.toggle(song.id);
        this.favoriteRevision++;
        this.refreshLobbySongs();
        this.filterLibrary(this.lobbySongs.latest?'recent':this.lobbySongs.only?'favorites':this.lobbySongs.imports?'imports':'all');
        break;
      }
      case 'allSongs':this.filterLibrary('all');break;
      case 'recentSongs':this.filterLibrary('recent');break;
      case 'importedSongs':this.filterLibrary(this.lobbySongs.imports?'all':'imports');break;
      case 'favoritesOnly':this.filterLibrary(this.lobbySongs.only?'all':'favorites');break;
      case 'libraryPage':
        if(this.quickLobby&&!this.quickList){
          this.setLobbyOffset(this.lobbyOffset+Number(parameter)*lobbyListBounds.h);
        }
        break;
      case 'sortSongs':{
        if(!this.quickLobby||this.quickList||this.lobbySongs.latest)break;
        this.order=stepOrder(this.order);this.refreshLobbySongs();
        this.keepLobbySelectionVisible();this.centerDirty=true;
        break;
      }
      case 'randomSong':{
        const {visible}=this.lobbySongs;
        if(visible.length<2){this.requestPreview();break;}
        // 최근 곡을 피하는 host.random을 먼저 쓰고, 보이는 목록 밖이면 목록 안에서 고른다. 이 모드 채보가 없는 곡은 고르지 않는다.
        const song=randomLobbySong(visible,this.selection.songId,this.host.random?.(this.selection,this.nextLibrary(this.selection).allowed)?.id);
        if(!song){this.requestPreview();break;}
        this.selection=this.preference.select(this.host.songs,song.id);
        this.profile={...this.host.profile(this.selection.difficulty)};
        this.keepLobbySelectionVisible();
        this.lobbyListDirty=true;
        this.redrawSelection();
        this.requestPreview();
        this.host.cue?.('song_pick');
        break;
      }
      case 'quickList':{
        const kind=parameter as LobbyChoiceKind;
        if(kind==='mood'&&moodFixed(this.host.lobbyChoices!()))break;
        this.showQuickList(kind);
        this.quick.prepareList(kind,this.host.lobbyChoices!().venue,()=>{if(this.quickList===kind)this.centerDirty=true;},this.profile.mode==='sword');
        break;
      }
      case 'quickBack':
        this.showQuickList();break;
      case 'quickPick':case 'quickStep':{
        const kind=parameter as LobbyChoiceKind;
        const choices=this.host.lobbyChoices!();
        if(kind==='mood'&&moodFixed(choices))break;
        const id=type==='quickStep'?cycleChoice(kind,choices[kind],Number(step),choices.mode==='sword'):step;
        this.host.changeLobbyChoice?.(kind,id);
        this.quick.move(kind,this.now,Number(step)||1);
        if(type==='quickPick')this.showQuickList();
        break;
      }
      case 'song': {
        const song = this.host.songs[Number(parameter)];
        if (!song || !hasLevels(song)) return;
        if(this.quickLobby&&!this.lobbySongs.visible.some(row=>row.song.id===song.id))return;
        if (song.id === this.selection.songId) {
          if(this.view==='select')this.requestPreview(true);
          break;
        }
        if (this.view === 'settings') this.showSelect({ songId: song.id });
        else if (song.id !== this.selection.songId) {
          this.selection = this.preference.select(this.host.songs, song.id);
          this.profile = { ...this.host.profile(this.selection.difficulty) };
          if(this.quickLobby){
            if(!clickedLobbyRow)this.keepLobbySelectionVisible();
            this.lobbyListDirty=true;
          }
          this.loadSelection(true);
        }
        this.host.cue?.('song_pick');
        break;
      }
      case 'difficulty':{
        const chosen = difficulties.includes(parameter as Difficulty) && parameter !== this.selection.difficulty
          ? this.preference.choose(this.host.songs, this.selection, parameter as Difficulty) : undefined;
        if (chosen) {
          this.selection = chosen;
          this.profile = { ...this.host.profile(this.selection.difficulty) };
          this.loadSelection(false);
            this.host.cue?.('diff_'+parameter);
        }
        break;
      }
      case 'nextDifficulty':{
        const difficulty=parameter as Difficulty;
        if(this.view==='choices'&&difficulties.includes(difficulty)&&difficulty!==this.selection.difficulty&&this.nextLibrary(this.selection).songs.some(song=>song.charts[difficulty])){
          this.selection={...this.selection,difficulty};
          this.preference.preferred=difficulty;
          this.profile={...this.host.profile(difficulty)};
          this.stopAudioPreview();
          this.nextOffers(this.selection);this.offerChanged();
          this.host.cue?.('diff_'+difficulty);
        }
        break;
      }
      case 'pick':{
        const offers=this.offers,index=Number(parameter);
        if(this.view!=='choices'||!offers?.songs[index])break;
        const again=offers.picked===index;
        offers.picked=index;this.offerChanged();
        this.requestPreview(again,this.offered);
        if(!again)this.host.cue?.('song_pick');
        break;
      }
      case 'nextMore':
        if(this.view==='choices'&&this.offers){
          this.stopAudioPreview();
          this.offerSongs(this.selection);this.offerChanged();
        }
        break;
      case 'scroll': this.scroll(parameter === 'up' ? -1 : 1); break;
      case 'settings': this.switchPanels(()=>this.showSettings()); break;
      case 'back': this.switchPanels(()=>{if(this.home==='hiit')this.showHiit();else this.showSelect();}); break;
      case 'partner': if(this.view==='hiit')this.host.hiit!.choose(parameter); break;
      case 'environments':{
        const index=this.environmentCards.options.findIndex(entry=>entry.id===this.profile.environment);
        this.environmentPage=this.view==='select'?0:Math.floor(Math.max(0,index)/environmentPageSize);
        this.left.root.visible=false;this.centerDirty=true;this.setTargets();this.prepareEnvironments();break;
      }
      case 'environmentBack':
        this.environmentPage=null;this.left.root.visible=true;this.centerDirty=this.leftDirty=true;this.setTargets();break;
      case 'environmentPage':
        if(this.environmentPage!==null){
          const pages=Math.ceil(this.environmentCards.options.length/environmentPageSize);
          this.environmentPage=Math.max(0,Math.min(pages-1,this.environmentPage+Number(parameter)));this.centerDirty=true;this.prepareEnvironments();
        }
        break;
      case 'environment':
        if(this.environmentCards.options.some(entry=>entry.id===parameter))this.changeSettings({environment:parameter});
        break;
      case 'settingPage':
        if(this.settingsOpen&&settingPages.some(page=>page===parameter)){
          if(this.settingPage==='voice'&&parameter!=='voice')this.stopAudioPreview();
          if(this.settingPage!==parameter)this.settingsRowPage=0;
          this.settingPage=parameter as SettingsTab;this.environmentPage=null;this.centerDirty=true;
        }
        break;
      case 'settingsRows':
        if(this.settingsOpen)this.turnSettingsRows(Number(parameter));
        break;
      case 'resetBlade': this.changeSettings(resetBladeSettings());break;
      case 'editGloveHand': this.settingHand=1-this.settingHand;this.centerDirty=true;break;
      case 'resetGlove':
        this.emit('resetGlove',undefined);
        this.profile={...this.host.profile(this.selected.difficulty)};
        this.settingHand=0;this.centerDirty=true;break;
      case 'partnerAngle': {
        const preset=partnerPresets.find(p=>String(p.angle)===parameter);
        if(preset&&this.settingsOpen&&this.settingPage==='coach'&&this.profile.partnerEnabled)
          this.changeSettings({partnerAngle:preset.angle});
        break;
      }
      case 'setting': {
        const patch = stepSetting(this.profile, parameter, Number(step));
        if (Object.keys(patch).length) this.changeSettings(patch);
        break;
      }
      case 'recalibrate': this.emit('recalibrateGlove', undefined); break;
      case 'triggerAlign': if(this.settingsOpen)this.emit('triggerAlign',undefined);break;
      case 'practice': this.emit('practice', { hand }); break;
      case 'start':
        if(this.view==='hiit'){if(this.host.hiit!.startable)this.emit('hiit',undefined);break;}
        if(this.view==='select'&&this.chartState.status==='error'&&canStart(this.host.songs,this.selection)){this.emit('start',{...this.selection});break;}
        if (this.view !== 'select' || (this.quickLobby?this.quickList||!this.selection.songId:this.chartState.status !== 'ready')) break;
        // A level the song lacks in this mode never starts.
        if (!canStart(this.host.songs, this.selection)) break;
        this.emit('start', { ...this.selection });
        break;
      case 'retry': this.emit('retry', { ...this.selection }); break;
      case 'pauseSettings':case 'pauseMain':
        if(type==='pauseMain')this.stopAudioPreview();
        this.pauseSettings=type==='pauseSettings';this.settingsRowPage=0;this.centerDirty=true;break;
      case 'align': this.emit('align', undefined); break;
      case 'resume': this.emit('resume', undefined); break;
      case 'restart': this.emit('restart', undefined); break;
      case 'next': {
        if(this.view==='choices'){if(this.offered)this.emit('next',this.offered);break;}
        const {allowed}=this.nextLibrary(this.selection);
        const suggestion=this.host.recommend?.(this.selection,allowed);
        const selected = suggestion?{...this.selection,songId:suggestion.song.id}:allowed?undefined:this.nextSelection();
        if (selected) this.emit('next', selected);
        break;
      }
      case 'toSelect':
        this.switchPanels(()=>{this.showSelect();this.emit('toSelect',{...this.selection});});
        break;
    }
  }
}

export function createMenu(host: MenuHost): MenuController {
  return new VRMenu(host);
}
