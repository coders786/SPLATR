import {exhibitStock} from './shop-exhibit.js';
import {shopDecision} from './shop-decision.js';
import {powerDelta,effortLabel,primaryAction,purchaseReceipt,shelfSummary,SHELVES} from './store-ux.js';
import {visualStoryFrame,visualStudyTime} from './visual-story.js';
import {shopAbility,playerText,playerCanvas} from './shop-language.js';
import {SLOT_LABELS,shopItems,classifyItem,shopStudy,shopSwapNotice} from './shop-catalog.js';
import {PART_PERKS} from './part-perks.js';
import {shopDemoFrame} from './shop-demo.js';
import {storyRole} from './equipment-stories.js';
import {prependIcon,iconNode} from './ui-icons.js';
import {shopItemIconNode} from './shop-item-icons.js';
import {createShopFeedback} from './shop-feedback.js';
import {readGesture} from './gesture.js';
import {swordProfile,SWORD_BUILDS} from './swords.js';
import {createSwordDesk} from './sword-desk.js';
import {powerReadout,buildReadout} from './power-readout.js';
import { HYBRIDS, mutationMatches, mutationTitle } from './hybrids.js';
import { ITEMS,SLOTS,loadEquipment,normalizeEquipment,randomEquipment,buyEquipment } from './equipment.js';
import { corePalette } from './harmony.js';
import {drawStoreItem,drawGarageCombat,STORE_PERFORMANCES,visualOnlyContext,drawPartComparison,drawWorldArchitectureStudy,resolveCoreMechanism,drawCoreMechanismStudy,resolveAssemblyConstruction,drawAssemblyStudy,clearAssemblyCache,createArtBake,drawShopItemStudy,drawPartPerkDemo,dashElement,drawShopDemo,drawShopCardArt,drawPreviewScene,evaluatePreviewPose,drawEquipmentStory} from './art/splatr-art-engine.js';
const drawLabCard=(ctx,width,height,equipment,slot,time=0,active=false,motion=true)=>drawStoreItem(ctx,width,height,{equipment,slot,time,motion:motion&&active,thumbnail:true});
const drawLabScene=(ctx,equipment,time,mode,scene,options)=>drawPreviewScene(ctx,{equipment,time,mode,state:scene.state,options});
import {createGarageCombat} from './garage-combat.js';
const choreography=(time,mode)=>evaluatePreviewPose(mode,time).pose;
import {labPoint,labPullTarget} from './lab-input.js';

export function createCustomize({storage,unlimited=false,wallet,ownedParts,purchase,resetInput,aimMode=()=> 'direct',motion=()=>true,snap=()=>{},leave=null}){
 let state=loadEquipment(storage.get('equipment','{}')),slot='head',selected=state.equipped.head,action='slice',openedAt=0,forgeAt=-Infinity,fusionAt=-Infinity,lastMutation='',selectedPreset=0,hovered=null,frameNo=0,lastTime=0,accumulator=0;
 let itemFilter='all',itemQuery='',raf=0,disposed=false,lastPaint=-Infinity;
 const thumbBake=createArtBake({surface:()=>document.createElement('canvas'),maxEntries:20});
 let activePointer=null,press=null,renderedEquipment=null,recipePreview=null,pendingBuild=null;
 let assemblyIndex=0;
 let compareView='look';let storyStep=null;const storySurface=document.createElement('canvas');storySurface.width=640;storySurface.height=400;
 let demoPlaying=true,demoStarted=0,demoHeld=0,demoKey='';let cards=[],codexCards=[];const scene=createGarageCombat(),cursor={x:0,y:0},gaze={x:0,y:0};
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
 const button=(text,fn,cls='')=>{const b=el('button',cls,text);b.type='button';b.onclick=fn;const glyph={'lab-exit':'back','codex-close':'back','destination-parts':'mix','randomize':'dice','power-info':'info','destination-discoveries':'guide','destination-sword':'practice'}[cls];if(glyph)prependIcon(b,glyph);return b;};
 const root=el('dialog','customize shape-lab');root.setAttribute('aria-label','Garage');root.dataset.section='parts';root.dataset.cinema='true';root.dataset.clarity='true';root.dataset.airy='true';
 root.innerHTML=`<header><div class="lab-brand"><small>SPLATR / FIELD SUPPLY</small><h2>THE GARAGE</h2><p>FIND YOUR EDGE. BUILD YOUR NEXT RUN.</p></div><div class="custom-wallet"></div></header><div class="custom-view-switch"></div><div class="custom-layout"><section class="custom-shop"><nav aria-label="Equipment slots"></nav><div class="custom-grid"></div><article class="custom-detail" aria-live="polite"></article></section><section class="custom-lab"><div class="custom-lab-label"><b>◈ LIVE BUILD</b><span>DRAG / RELEASE / REPEAT</span></div><canvas width="640" height="400" tabindex="0" role="application" aria-label="Playable build sandbox. Aim at a dummy and release; in slingshot mode, pull back. Space fires toward the dummy."></canvas><div class="equipped-pills" aria-label="Equipped slot connections"></div><div class="custom-actions" aria-label="Sandbox test mode"></div><div class="custom-presets"></div><button class="custom-hybrid" type="button"></button><p class="custom-note">Real selected gear in an isolated combat sandbox. No credits earned.</p><button class="custom-recipes" type="button">◈ HYBRID RECIPES <span>BUILD LIBRARY →</span></button></section></div><footer><b class="inspection-tag">INSPECT</b><span class="inspection-divider" aria-hidden="true">•</span><span class="inspection-name"></span><span class="custom-status" role="status"></span><span class="core-signature"></span></footer>`;
 const feedback=createShopFeedback(root,motion);
 const receipt=el('p','shop-receipt');receipt.setAttribute('role','status');receipt.setAttribute('aria-live','polite');receipt.setAttribute('aria-atomic','true');root.querySelector('footer').before(receipt);
 const previewDecision=el('section','preview-decision');previewDecision.setAttribute('aria-label','Selected part action');
 const decisionCopy=el('div','preview-decision-copy'),decisionStatus=el('small'),decisionName=el('strong'),decisionHint=el('p');decisionStatus.setAttribute('role','status');decisionStatus.setAttribute('aria-live','polite');decisionCopy.append(decisionStatus,decisionName,decisionHint);
 const previewPurchase=button('',()=>{},'preview-purchase');previewDecision.append(decisionCopy,previewPurchase);receipt.before(previewDecision);
 root.dataset.tools='off';
 const previewToggle=button('SHOW PRACTICE CONTROLS',()=>{const on=root.dataset.tools!=='on';root.dataset.tools=on?'on':'off';previewToggle.textContent=on?'HIDE PRACTICE CONTROLS':'SHOW PRACTICE CONTROLS';previewToggle.setAttribute('aria-expanded',String(on));if(!on){clearDrag();scene.reset();}},'shop-preview-toggle');previewToggle.setAttribute('aria-expanded','false');previewToggle.setAttribute('aria-label','Show or hide practice controls');previewToggle.title='Practice';root.querySelector('.custom-lab>canvas').after(previewToggle);
 root.querySelector('.custom-lab-label').firstChild.textContent='SELECTED PART / LIVE DEMO';
 const demoControls=el('div','shop-demo-controls');
 const demoMode=el('select','shop-demo-mode');demoMode.setAttribute('aria-label','Preview type');demoMode.onchange=()=>{demoKey='';};for(const [value,label]of [['compare','COMPARE PARTS'],['mechanism','INSPECT THE CORE'],['assembly','INSPECT THE BUILD'],['story','SEE THE ABILITY'],['dash','ELEMENTAL DASH'],['slash','WEAPON SLASH'],['arrow','DRAG ARROW']]){const option=el('option','',label);option.value=value;demoMode.append(option);}
 const demoName=el('strong','shop-demo-name'),demoState=el('span','shop-demo-state','LOOPING DEMO');
 const demoPlay=button('PAUSE',()=>{const now=performance.now();storyStep=null;if(demoPlaying)demoHeld=now-demoStarted;else demoStarted=now-demoHeld;demoPlaying=!demoPlaying;demoPlay.textContent=demoPlaying?'PAUSE':'PLAY';demoPlay.setAttribute('aria-pressed',String(demoPlaying));},'shop-demo-play');demoPlay.setAttribute('aria-label','Play or pause the selected item demonstration');demoPlay.setAttribute('aria-pressed','true');demoControls.append(demoMode,demoState,demoPlay);root.querySelector('.custom-lab-label').after(demoName);root.querySelector('.custom-lab>canvas').after(demoControls);
 const abilityGuide=el('article','shop-ability-guide');abilityGuide.setAttribute('aria-label','How this item works');demoControls.after(abilityGuide);
 const compareSummary=el('section','compare-summary');compareSummary.setAttribute('aria-label','What changes with this part');root.querySelector('.custom-lab>canvas').after(compareSummary);
 const compareViews=el('div','compare-views');compareViews.setAttribute('role','group');compareViews.setAttribute('aria-label','Comparison view');
 for(const [value,label]of [['look','Look'],['power','Power']]){const b=button(label,()=>{compareView=value;for(const child of compareViews.children)child.setAttribute('aria-pressed',String(child===b));storyStep=null;demoStarted=performance.now();demoHeld=0;},'compare-view');b.dataset.view=value;b.setAttribute('aria-pressed',String(value===compareView));compareViews.append(b);}
 root.querySelector('.custom-lab>canvas').before(compareViews,compareSummary);
 const compareButton=button('COMPARE',()=>{clearDrag();scene.reset();demoMode.value=demoMode.value==='compare'?('story'):'compare';demoKey='';root.dataset.tools='off';previewToggle.textContent='SHOW PRACTICE CONTROLS';previewToggle.setAttribute('aria-expanded','false');root.querySelector('.custom-lab').scrollTop=0;},'compare-part');compareButton.setAttribute('aria-label','Compare selected part with your equipped part');root.querySelector('.custom-lab-label').append(compareButton);
 function stageIcon(node,name){if(node.dataset.cinemaIcon!==name||!node.querySelector('svg')){node.replaceChildren(iconNode(name));const label=node.classList.contains('shop-demo-play')?(name==='pause'?'Pause':'Play'):node.classList.contains('compare-part')?(name==='play'?'Ability':'Compare'):node.classList.contains('assembly-inspect')?'Build':node.classList.contains('shop-preview-toggle')?'Practice':'';if(label)node.append(el('span','tool-caption',label));node.dataset.cinemaIcon=name;}}
 const filmRail=el('nav','visual-story-rail');filmRail.setAttribute('aria-label','Preview steps');
 for(const [i,glyph,label] of [[0,'body','Look at the fitted part'],[1,'tap','See the action'],[2,'sparkle','See the result']]){const b=button('',()=>{clearDrag();scene.reset();root.dataset.tools='off';storyStep=i;demoPlaying=false;demoKey='';lastPaint=-Infinity;},'visual-story-step');b.append(iconNode(glyph));b.setAttribute('aria-label',label);b.title=label;b.dataset.step=i;filmRail.append(b);}
 root.querySelector('.custom-lab>canvas').after(filmRail);
 const stageInfo=button('',()=>showPower(ITEMS.find(it=>it.id===selected)),'visual-story-info');stageInfo.append(iconNode('info'));stageInfo.setAttribute('aria-label','Optional power details');stageInfo.title='Details';
 root.querySelector('.custom-lab-label').append(demoPlay,stageInfo,previewToggle);
 stageIcon(compareButton,'mix');stageIcon(previewToggle,'practice');
 const assemblyInspect=button('ASSEMBLY',()=>{assemblyIndex=0;enterAssembly();},'assembly-inspect');assemblyInspect.setAttribute('aria-label','Inspect assembled build');assemblyInspect.title='Build';assemblyInspect.setAttribute('aria-pressed','false');root.querySelector('.custom-lab-label').append(assemblyInspect);
 // One native disclosure owns secondary preview tools. Closed tools leave
 // the tab order, while a named summary remains keyboard/touch discoverable.
 const previewTools=el('details','preview-tools'),toolsSummary=el('summary','','Tools'),toolsPanel=el('div','preview-tools-panel');
 previewTools.append(toolsSummary,toolsPanel);toolsPanel.append(compareButton,stageInfo,previewToggle,assemblyInspect);
 stageInfo.append(el('span','tool-caption','Details'));
 for(const tool of [compareButton,previewToggle,assemblyInspect])tool.addEventListener('click',()=>{previewTools.open=false;toolsSummary.focus({preventScroll:true});});
 previewTools.addEventListener('keydown',e=>{if(e.key==='Escape'&&previewTools.open){e.preventDefault();e.stopPropagation();previewTools.open=false;toolsSummary.focus({preventScroll:true});}});
 root.addEventListener('pointerdown',e=>{if(!previewTools.contains(e.target))previewTools.open=false;});
 const previewContext=el('div','preview-context'),contextState=el('small'),contextName=el('strong');previewContext.append(contextState,contextName);
 const previewBar=root.querySelector('.custom-lab-label');previewBar.append(previewContext,previewTools);
 filmRail.append(demoPlay);
 const assemblyGallery=el('nav','assembly-gallery');assemblyGallery.setAttribute('aria-label','Read-only assembly reference builds');
 const assemblyPrev=button('←',()=>{assemblyIndex=(assemblyIndex+HYBRIDS.length)%(HYBRIDS.length+1);enterAssembly();},'assembly-prev');assemblyPrev.setAttribute('aria-label','Previous assembly example');
 const assemblyCurrent=button('YOUR PREVIEW',()=>{assemblyIndex=0;enterAssembly();},'assembly-current');assemblyCurrent.setAttribute('aria-label','Return to your selected parts');
 const assemblyNext=button('→',()=>{assemblyIndex=(assemblyIndex+1)%(HYBRIDS.length+1);enterAssembly();},'assembly-next');assemblyNext.setAttribute('aria-label','Next assembly example');
 assemblyGallery.append(assemblyPrev,assemblyCurrent,assemblyNext);
 const assemblyCaption=el('p','assembly-caption');assemblyCaption.setAttribute('role','status');assemblyGallery.hidden=assemblyCaption.hidden=true;
 demoControls.after(assemblyGallery,assemblyCaption);
 function enterAssembly(){clearDrag();scene.reset();root.dataset.tools='off';previewToggle.textContent='SHOW PRACTICE CONTROLS';previewToggle.setAttribute('aria-expanded','false');demoMode.value='assembly';demoKey='';lastPaint=-Infinity;root.querySelector('.custom-lab').scrollTop=0;}
 demoMode.onchange=()=>{clearDrag();scene.reset();assemblyIndex=0;demoKey='';lastPaint=-Infinity;};
 root.querySelector('.custom-shop>nav').after(root.querySelector('.custom-detail'));
 document.body.append(root);
 const codex=el('dialog','mutation-codex');codex.setAttribute('aria-label','Build library');codex.innerHTML='<header><div><small>THE ALCHEMY ARCHIVE</small><h2>DISCOVERIES</h2><p>Mix to discover.</p></div></header><div class="codex-grid"></div>';
 codex.querySelector('header small').textContent='YOUR MUTATION JOURNAL';
 codex.querySelector('header').append(button('BACK',()=>codex.close(),'codex-close'));document.body.append(codex);
 const swordDesk=createSwordDesk({resetInput,motion});
 const destinations=el('div','shop-destinations');destinations.setAttribute('aria-label','Shop destinations');
 destinations.append(button('MIX PARTS',()=>{root.dataset.section='parts';root.dataset.pane='shop';recipePreview=null;render();},'destination-parts'),button('DISCOVERIES',()=>openCodex(),'destination-discoveries'),button('PRACTICE',()=>swordDesk.open(previewBuild(),state.equipped),'destination-sword'));root.querySelector('header').append(destinations);
 const mixIntro=el('p','mix-intro','MIX · TRY · EQUIP');mixIntro.prepend(iconNode('mix'));root.querySelector('.custom-shop').prepend(mixIntro);
 const discoveryNotice=el('p','mix-discovery');discoveryNotice.setAttribute('role','status');root.querySelector('.custom-lab-label').after(discoveryNotice);let lastDiscovery='';
 const powerSheet=el('dialog','power-sheet');powerSheet.setAttribute('aria-label','Power details');document.body.append(powerSheet);
 function showPower(it){const p=powerReadout(it,previewBuild()),copy=shopAbility(it.id);powerSheet.replaceChildren(el('small','',it.name),el('h2','',copy.headline),el('p','power-sheet-chips',p.chips.join(' · ')));for(const [label,text]of [['WHAT IT DOES',p.detail],['HOW TO USE IT',copy.use],['WATCH FOR THIS',copy.limit]]){const section=el('section');section.append(el('h3','',label),el('p','',text));powerSheet.append(section);}powerSheet.append(el('p','shop-time-note','Short timings are approximate. Some windows stretch with slow motion.'),button('BACK',()=>powerSheet.close()));powerSheet.querySelector('h2').prepend(shopItemIconNode(it.id));powerSheet.showModal();}
 powerSheet.addEventListener('keydown',e=>e.stopPropagation());powerSheet.addEventListener('keyup',e=>e.stopPropagation());
 const save=()=>{for(const h of mutationMatches(state.equipped))if(h.complete&&!state.discovered.includes(h.id)){state.discovered.push(h.id);lastDiscovery=h.title;}storage.set('equipment',JSON.stringify(state));};
 function sync(){for(const id of ownedParts())if(ITEMS.some(x=>x.id===id)&&!state.owned.includes(id))state.owned.push(id);save();}
 function previewBuild(){return normalizeEquipment(recipePreview?{...state.equipped,...recipePreview.parts}:{...state.equipped,[slot]:selected});}
 function status(text,tone='info'){root.querySelector('.custom-status').textContent='— '+text;receipt.textContent=text;receipt.dataset.tone=tone;feedback.pulse(receipt,'reveal');}
 function inspect(){const it=ITEMS.find(x=>x.id===selected);root.querySelector('.inspection-name').textContent=it.name.toUpperCase();root.querySelector('.custom-status').textContent=state.equipped[slot]===selected?'EQUIPPED':state.owned.includes(selected)?'OWNED · EQUIP TO USE':'PREVIEW · BUY AND EQUIP';}

 function snapTo(){forgeAt=performance.now();snap();const key=mutationMatches(previewBuild()).filter(h=>h.complete).map(h=>h.id).join('|');if(key&&key!==lastMutation)fusionAt=forgeAt;lastMutation=key;}
 const exitButton=button('BACK',()=>root.close(),'lab-exit');exitButton.setAttribute('aria-label','Back');root.querySelector('header').append(exitButton);
 const view=root.querySelector('.custom-view-switch');view.append(button('SHOP',()=>root.dataset.pane='shop'),button('TRY',()=>root.dataset.pane='preview'));root.dataset.pane='shop';prependIcon(view.firstElementChild,'shop');prependIcon(view.lastElementChild,'play');
 root.addEventListener('close',()=>{clearDrag();resetInput();scene.dispose();});
 for(const dialog of [root,codex]){dialog.addEventListener('keydown',e=>e.stopPropagation());dialog.addEventListener('keyup',e=>e.stopPropagation());}
 for(const b of destinations.children){b.setAttribute('aria-label',b.textContent);b.title=b.textContent;}
 const groupNav=el('nav','shop-groups');groupNav.setAttribute('aria-label','Shop categories');
 root.querySelector('.custom-shop>nav').before(groupNav);
 const slotNav=root.querySelector('.custom-shop>nav:not(.shop-groups)');slotNav.classList.add('shop-slots');
 function selectSlot(next){recipePreview=null;hovered=null;slot=next;selected=state.equipped[slot];demoMode.value='story';demoKey='';storyStep=null;itemFilter='all';filter.value='all';itemQuery='';search.value='';gridViewport.scrollTop=0;render();status(`${SLOT_LABELS[slot].toUpperCase()} / Select a part to preview. Nothing is bought or equipped by browsing.`);}
 // ── A CATEGORY ANSWERS "IS THERE ANYTHING FOR ME IN HERE?" (defect S6) ──
 //
 // The pill used to say just the category name, so the only way to learn
 // whether you could afford anything inside one was to open it and read every
 // card. The badge now carries the shop's own arithmetic: how many items in
 // this category are buyable right now, and how many are being saved for.
 //
 // It is refreshed with the wallet (`updateShelfBadges`), because the whole
 // point is that it is TRUE at the moment it is read.
 const shelfBadge=(group)=>{
  const items=group.slots.flatMap((sl)=>shopItems(sl,{owned:state.owned,wallet:wallet()}));
  return shelfSummary(items,{owned:state.owned,coins:wallet()});
 };
 const updateShelfBadges=()=>{
  for(const b of groupNav.children){
   const group=SHELVES.find((g)=>g.id===b.dataset.group);if(!group)continue;
   const summary=shelfBadge(group);
   b.dataset.buy=String(summary.buy);b.dataset.save=String(summary.save);
   b.dataset.affordable=String(summary.hasAffordable);
   const badge=b.querySelector('.shop-group-badge');
   if(badge)badge.textContent=summary.label;
   /* S12c: the full sentence truncates in a 100px pill. CSS cannot choose
      between two strings, so the compact form is precomputed and swapped in
      by class; the title and aria-label keep the full wording for anyone who
      needs it. */
   if(badge)badge.dataset.full=summary.label||'';
   if(badge&&summary.compact)badge.dataset.compact=summary.compact;
   b.setAttribute('aria-label',`${group.label}${summary.label?', '+summary.label.toLowerCase():''}`);
   b.title=`${group.label}${summary.label?' — '+summary.label:''}`;
  }
 };
 // ── THE FIRST DECISION IS A SHELF, NOT A SLOT (defect S4) ────────────────
 //
 // The nav used to offer two pills: "GEAR & MODS" and "STYLE / SKINS". The
 // first one contained EIGHT of the ten slots, so the category step answered
 // nothing -- a player looking for "more focus" opened a pill that listed
 // nearly the whole shop, and the only real structure was the slot row
 // underneath it.
 //
 // `SHELVES` was written for this and then sat unused while the pills were
 // built from `SHOP_GROUPS` instead: two taxonomies for ten slots, one of them
 // dead. It is the better one, because it is organised by the DECISION a
 // player arrives with ("how do I cut", "how do I read a fight") rather than
 // by the fact that a slot exists. The slots are not deleted -- they become
 // what they always were, a filter INSIDE a shelf.
 //
 // Four pills, each with the shelf's own promise in words, so the choice can
 // be made without opening anything.
 for(const group of SHELVES){
  const b=button(group.label,()=>selectSlot(group.slots.includes(slot)?slot:group.slots[0]),'shop-group');
  b.dataset.group=group.id;prependIcon(b,group.icon);
  b.append(el('small','shop-group-blurb',group.blurb),el('small','shop-group-badge'));
  groupNav.append(b);
 }
 updateShelfBadges();
 for(const s of SLOTS){const b=button(SLOT_LABELS[s],()=>selectSlot(s));prependIcon(b,s==='slash'?'crescent':s==='dash'?'bolt':['pointer','radar','trajectory'].includes(s)?'target':s);b.dataset.slot=s;b.setAttribute('aria-label',SLOT_LABELS[s]);slotNav.append(b);}
 const browse=el('div','shop-browse'),breadcrumb=el('span','shop-breadcrumb');
 const filter=el('select','shop-filter');filter.setAttribute('aria-label','Item availability');
 for(const [value,label]of [['all','All items'],['owned','Owned'],['affordable','Can afford'],['challenge','Challenges']]){const o=el('option','',label);o.value=value;filter.append(o);}
 filter.onchange=()=>{itemFilter=filter.value;render();};
 const search=el('input','shop-search');search.type='search';search.placeholder='Find a part…';search.setAttribute('aria-label','Search items in this slot');search.maxLength=80;
 search.oninput=()=>{itemQuery=search.value;gridViewport.scrollTop=0;render();};search.hidden=true;filter.hidden=true;const earnHint=el('span','shop-earn-hint');earnHint.hidden=true;
 browse.append(breadcrumb,earnHint,search,filter);root.querySelector('.custom-detail').after(browse);

 for(const mode of ['slice','aim','dash','bounce','hit']){const b=button(mode.toUpperCase(),()=>{clearDrag();action=mode;openedAt=performance.now();scene.reset();updateModes();});prependIcon(b,{slice:'blade',aim:'target',dash:'bolt',bounce:'bank',hit:'shield'}[mode]);b.dataset.action=mode;root.querySelector('.custom-actions').append(b);}
 function updateModes(){for(const b of root.querySelectorAll('[data-action]'))b.setAttribute('aria-pressed',String(b.dataset.action===action));}
 const presets=root.querySelector('.custom-presets');
 for(let i=0;i<3;i++){
  const b=button(String(i+1),e=>{recipePreview=null;selectedPreset=i;if(e.shiftKey||!state.presets[i])storePreset(i);else{state.equipped=normalizeEquipment(state.presets[i],state.owned);selected=state.equipped[slot];save();snapTo();render();status(`PRESET ${i+1} LOADED / Shift-click a chip or use the store arrow to replace it.`);}},'preset-chip');
  b.dataset.preset=String(i);b.setAttribute('aria-label',`Preset ${i+1}. Click to load, Shift-click to save.`);b.oncontextmenu=e=>{e.preventDefault();selectedPreset=i;storePreset(i);};presets.append(b);
 }
 presets.append(button('',()=>storePreset(selectedPreset),'preset-store'),button('MIX',()=>{recipePreview=null;state.equipped=randomEquipment(state.owned);selected=state.equipped[slot];save();snapTo();render();status('NEW BLOODLINE / Owned parts only. Presets unchanged.');},'randomize'));
 presets.querySelector('.preset-store').setAttribute('aria-label','Save preset');presets.querySelector('.preset-store').title='Save preset';prependIcon(presets.querySelector('.preset-store'),'save');
 presets.querySelector('.preset-store').setAttribute('aria-label','Save current build to selected preset');
 function storePreset(i){if(state.presets[i]&&!confirm(`Replace preset ${i+1}?`))return;state.presets[i]={...state.equipped};save();render();status(`PRESET ${i+1} STORED / Click its chip to recall this build.`);}
 function renderPills(eq){const host=root.querySelector('.equipped-pills');host.replaceChildren();const matches=mutationMatches(eq).filter(x=>x.complete),linked=new Set(matches.flatMap(x=>Object.keys(x.parts)));
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox',`0 0 ${SLOTS.length*80} 48`);svg.setAttribute('aria-hidden','true');
  for(const h of matches){const indices=Object.keys(h.parts).map(s=>SLOTS.indexOf(s)).sort((a,b)=>a-b);for(let i=1;i<indices.length;i++){const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',`M${40+indices[i-1]*80} 10 V${32+(i%2)*6} H${40+indices[i]*80} V10`);svg.append(path);}}
  host.append(svg);for(const s of SLOTS){const pill=el('span',linked.has(s)?'linked':'',s.toUpperCase());pill.title=ITEMS.find(x=>x.id===eq[s]).name;host.append(pill);}
  for(const nav of root.querySelectorAll('[data-slot]'))nav.dataset.linked=String(linked.has(nav.dataset.slot));
 }
 function render(){
  assemblyIndex=0;
  const savedScroll=root.querySelector('.custom-grid').scrollTop;
  for(const b of destinations.children)b.setAttribute('aria-pressed',String(b.classList.contains('destination-'+root.dataset.section)));
  const eq=previewBuild(),palette=corePalette(eq.core);renderedEquipment=eq;scene.configure(eq);root.dataset.motion=String(motion());root.style.setProperty('--core',palette.primary);root.style.setProperty('--core-secondary',palette.secondary);{const wb=root.querySelector('.custom-wallet');
   wb.textContent=unlimited?'∞':wallet().toLocaleString();
   /* S15b: a zero balance with no explanation is a dead end. The Garage is the
      first screen a new player opens, and 0 CR beside 60+ priced items answers
      nothing. One line says where credits come from -- and only when the
      balance cannot buy the cheapest thing on the shelves, so it never nags. */
   const cheapest=Math.min(...ITEMS.filter(i=>Number.isFinite(i.price)&&i.price>0).map(i=>i.price));
   wb.dataset.empty=String(!unlimited&&wallet()<cheapest);
 }prependIcon(root.querySelector('.custom-wallet'),'coin');root.querySelector('.custom-wallet').setAttribute('aria-label',`${wallet()} credits`);
  // The shelf, not the old two-pill group. `shopGroup` resolves through
  // SHOP_GROUPS, which lumped eight slots into "GEAR & MODS" -- the breadcrumb
  // was still printing that name after the nav had already moved to shelves,
  // so the panel contradicted the pill the player had just pressed.
  const group=SHELVES.find(g=>g.slots.includes(slot))||SHELVES[0];root.dataset.group=group.id;
  for(const b of groupNav.children)b.setAttribute('aria-pressed',String(b.dataset.group===group.id));
  updateShelfBadges();
  for(const b of slotNav.children){b.hidden=!group.slots.includes(b.dataset.slot);b.setAttribute('aria-pressed',String(b.dataset.slot===slot));}
  contextState.textContent=`${SLOT_LABELS[slot]} · ${selected===state.equipped[slot]?'Equipped':state.owned.includes(selected)?'Owned':'Trying'}`;contextName.textContent=ITEMS.find(i=>i.id===selected)?.name||'';
  /* S15b: 0 CR beside sixty priced items is a dead end unless it says how to
     change that. The line is a sibling of the breadcrumb, in the same row, and
     it disappears the moment the wallet can afford the cheapest thing. */
  const earnHint=root.querySelector('.shop-earn-hint');
  if(earnHint){
    const cheapest=Math.min(...ITEMS.filter(i=>Number.isFinite(i.price)&&i.price>0).map(i=>i.price));
    const broke=!unlimited&&wallet()<cheapest;
    earnHint.hidden=!broke;
    if(broke)earnHint.textContent=`0 CR \u00b7 clear rounds in a run to earn credits`;
  }
  breadcrumb.textContent=`${group.label} / ${SLOT_LABELS[slot]} · ${ITEMS.filter(i=>i.slot===slot&&state.owned.includes(i.id)).length}/${ITEMS.filter(i=>i.slot===slot).length} owned`;
  /* S9b: on a short window the shelf genuinely scrolls. A cut-off last row
     reads as "that is everything"; the breadcrumb already carries the real
     count, so it also says when the shelf is showing only part of it. Updated
     on scroll as well as on render, because the answer changes as you look. */
  const stateShelfCount=()=>{
   const total=gridViewport.children.length;if(!total)return;
   const vis=Math.min(total,[...gridViewport.children].filter(c=>{const r=c.getBoundingClientRect(),g=gridViewport.getBoundingClientRect();return r.top<g.bottom-2;}).length);
   const base=`${group.label} / ${SLOT_LABELS[slot]} · ${ITEMS.filter(i=>i.slot===slot&&state.owned.includes(i.id)).length}/${ITEMS.filter(i=>i.slot===slot).length} owned`;
   breadcrumb.textContent=vis<total?`${base} · showing ${vis}`:base;
  };
  stateShelfCount();gridViewport.onscroll=stateShelfCount;

  const trying=!!recipePreview||selected!==state.equipped[slot];root.dataset.preview=String(trying);root.querySelector('.custom-lab-label b').textContent=trying?'FREE PREVIEW':'YOUR EQUIPPED BUILD';root.querySelector('.custom-note').textContent=trying?'Real selected gear; practice is free and earns no credits.':aimMode()==='pull'?'Real gear practice. Pull back and release. No credits earned.':'Real gear practice. Drag toward a target and release. No credits earned.';
  discoveryNotice.textContent=lastDiscovery?`DISCOVERED / ${lastDiscovery}`:'';discoveryNotice.hidden=!lastDiscovery;
  const sword=swordProfile(eq);root.querySelector('.custom-hybrid').textContent=`${sword.tier.toUpperCase()} / ${sword.name} · ${sword.buildTitle}`;root.querySelector('.core-signature').textContent=`${eq.core.toUpperCase()} / CORE BLOODLINE`;
  root.querySelector('.custom-lab-label span').textContent=buildReadout(eq).label;root.dataset.sword=sword.family;root.dataset.tier=sword.tier;
  renderPills(eq);updateModes();for(const b of presets.querySelectorAll('[data-preset]')){b.setAttribute('aria-pressed',String(Number(b.dataset.preset)===selectedPreset));b.dataset.filled=String(!!state.presets[Number(b.dataset.preset)]);}
  const grid=root.querySelector('.custom-grid');grid.replaceChildren();cards=[];
  for(const it of shopItems(slot,{owned:state.owned,wallet:wallet(),filter:itemFilter,query:itemQuery})){
   const b=button('',()=>{recipePreview=null;lastDiscovery='';storyStep=null;selected=it.id;snapTo();render();inspect(it);const notice=shopSwapNotice(swordProfile(state.equipped),swordProfile(previewBuild()));status(`PREVIEW / ${it.name}. ${notice||powerReadout(it).short} · ${state.equipped[slot]===it.id?'Already equipped.':state.owned.includes(it.id)?'Owned. Equip to use next run.':'Try-on only. Buy and equip when ready.'}`,'preview');feedback.pulse(root.querySelector('.custom-detail'),'reveal');root.querySelector(`[data-item="${it.id}"]`)?.focus({preventScroll:true});},'custom-card');b.dataset.item=it.id;b.dataset.owned=String(state.owned.includes(it.id));b.dataset.equipped=String(state.equipped[slot]===it.id);b.setAttribute('aria-pressed',String(selected===it.id));b.setAttribute('aria-label',`${it.name}, ${state.owned.includes(it.id)?'owned':it.price===null?(it.id==='glass'?'unlock by reaching Wave 5':it.id==='oni'?'unlock by defeating a Crown at 1 health':'challenge locked'):it.price+' CREDITS'}`);
   const stockState=exhibitStock(it,{owned:state.owned.includes(it.id),equipped:state.equipped[slot]===it.id,selected:selected===it.id,coins:wallet()});b.dataset.stock=stockState.state;
   const canvas=el('canvas');canvas.width=300;canvas.height=184;canvas.setAttribute('aria-hidden','true');const label=el('div','card-caption');const price=el('span','card-price',state.owned.includes(it.id)?'':it.price===null?(it.id==='glass'?'WAVE 5':it.id==='oni'?'CROWN / 1 HP':'CHALLENGE'):String(it.price));if(!state.owned.includes(it.id)&&it.price!==null)price.prepend(iconNode('coin'));label.append(el('strong','',it.name),el('small','shelf-benefit',powerReadout(it).short),price);
   // A price is an amount; an effort is a decision. Show both.
   if(!state.owned.includes(it.id)&&it.price!==null&&it.price>0)label.append(el('small','card-effort',effortLabel(it.price)));const category=classifyItem(it);label.append(el('small','item-class',category.label+' · '+category.trigger));const role=storyRole(it),badge=el('span','part-role');badge.append(shopItemIconNode(it.id));badge.title=it.name+' · '+role.label+(role.cosmetic?' · No combat change':'');badge.setAttribute('aria-label',badge.title);const stock=el('span','item-stock');stock.textContent=stockState.state==='trying'?'':stockState.label;stock.hidden=!stock.textContent;const tryingTag=el('span','card-trying','Trying');tryingTag.hidden=selected!==it.id||state.equipped[slot]===it.id;b.append(canvas,label,badge,stock,tryingTag);grid.append(b);
   const entry={button:b,canvas,eq:normalizeEquipment({...state.equipped,[slot]:it.id}),slot,id:it.id,started:0,lastStory:null};cards.push(entry);b.onpointerenter=()=>{hovered=it.id;entry.started=performance.now();inspect(it);};b.onpointerleave=()=>{entry.started=0;hovered=null;inspect();};b.onblur=()=>{entry.started=0;hovered=null;};b.onfocus=()=>{hovered=it.id;entry.started=performance.now();inspect(it);};thumbBake.paint(playerCanvas(canvas.getContext('2d')),JSON.stringify(entry.eq)+':'+slot,300,184,c=>drawLabCard(c,300,184,entry.eq,slot,18,false,false));
  }
  sizeCards();
  if(!grid.children.length){const empty=el('div','shop-empty');empty.append(el('p','','No matching parts.'),button('Show all',()=>{itemFilter='all';filter.value='all';itemQuery='';search.value='';render();},'shop-show-all'));grid.append(empty);}
  const it=ITEMS.find(x=>x.id===selected),detail=root.querySelector('.custom-detail'),power=powerReadout(it,eq);detail.replaceChildren();
  root.dataset.selectedSlot=slot;root.dataset.selectionState=state.equipped[slot]===selected?'equipped':state.owned.includes(selected)?'owned':'preview';
  const ability=shopAbility(it.id);abilityGuide.replaceChildren();
  previewDecision.hidden=!!recipePreview;
  // ── WHAT CHANGES: THE DELTA, NOT TWO NUMBERS TO SUBTRACT ─────────────────
  //
  // This panel used to render two cards — "Wearing: X" and "Trying: Y" — and
  // leave the subtraction to the player. That is the exact complaint the store
  // UX literature names first (users forced to do unnecessary arithmetic), and
  // it was the panel's only content. It now leads with the change, states each
  // cost as a cost, and collapses everything that did not move.
  const currentPart=ITEMS.find(x=>x.id===state.equipped[slot]);
  const currentPower=powerReadout(currentPart,eq);
  const delta=powerDelta(currentPower,power);
  compareSummary.replaceChildren(el('small','compare-kicker','WHAT CHANGES'));
  if(!delta.changed){
   compareSummary.append(el('p','compare-none','NO STAT CHANGE / this part is a different way to play the same numbers.'));
  }else{
   const rows=el('div','compare-rows');
   for(const text of delta.gains){const row=el('p','compare-delta compare-gain');row.append(el('b','','+'),el('span','',text.replace(/^[^\s]+\s/,'')));row.prepend(el('small','',text.replace(/\s*[+−].*$/,'')));rows.append(row);}
   for(const text of delta.costs){const row=el('p','compare-delta compare-cost');row.append(el('b','','−'),el('span','',text.replace(/^[^\s]+\s/,'')));row.prepend(el('small','',text.replace(/\s*[+−].*$/,'')));rows.append(row);}
   compareSummary.append(rows);
   if(delta.same.length){const sameRow=el('details','compare-same');sameRow.append(el('summary','',`Unchanged (${delta.same.length})`),el('p','',delta.same.join(' · ')));compareSummary.append(sameRow);}
  }
  const limits=el('details','compare-limits');limits.append(el('summary','','Trade-offs & limits'),el('p','',ability.limit));
  const swordChange=shopSwapNotice(swordProfile(state.equipped),sword);if(swordChange)limits.append(el('p','',swordChange));
  compareSummary.append(limits);

  const kicker=el('small','ability-kicker','THE LOOK → THE ABILITY'),headline=el('h3','ability-headline',ability.headline);abilityGuide.append(kicker,headline);
  const guideRows=el('dl','ability-steps');for(const [label,text]of [['WHAT IT DOES',it.id==='notched'?power.detail:ability.effect],['HOW TO USE IT',ability.use],['WATCH FOR THIS',ability.limit]]){const row=el('div');row.append(el('dt','',label),el('dd','',text));guideRows.append(row);}abilityGuide.append(guideRows);
  if(trying&&!recipePreview){const current=ITEMS.find(i=>i.id===state.equipped[slot]);const compare=el('p','ability-swap');compare.append(el('span','','REPLACES'),el('strong','',current.name),el('span','','→'),el('strong','',it.name));abilityGuide.append(compare);}
  const copy=el('div','detail-copy');
  if(recipePreview){
   copy.append(el('small','',`${sword.tier.toUpperCase()} / ${sword.build?sword.family.toUpperCase()+' SWORD':'VISUAL FUSION'} / TRY-ON`),el('h3','',recipePreview.title),el('p','power-quick',sword.build?playerText(sword.strength):'PART POWERS ONLY / STANDARD BLADE'));
   const missing=Object.values(recipePreview.parts).filter(id=>!state.owned.includes(id));
   const apply=button(missing.length?`${missing.length} PARTS NEEDED`:'EQUIP BUILD',()=>{
    if(missing.length){const item=ITEMS.find(x=>x.id===missing[0]);recipePreview=null;slot=item.slot;selected=item.id;render();status('MISSING PART / Buy or unlock, then try the recipe again.');return;}
    state.equipped=normalizeEquipment({...state.equipped,...recipePreview.parts},state.owned);recipePreview=null;pendingBuild=null;selected=state.equipped[slot];save();snapTo();render();status(`BUILD EQUIPPED / ${swordProfile(state.equipped).name} active next run.`);
   },'equip-part');
   const back=button('BACK',()=>{recipePreview=null;selected=state.equipped[slot];render();},'power-info');const test=button('PRACTICE',()=>swordDesk.open(eq,state.equipped),'power-info');detail.append(copy,back,test,apply);
  }else{
   const title=el('h3','',it.name);title.prepend(shopItemIconNode(it.id));copy.append(el('small','',`${power.title} · ${power.trigger}`),title);
   const chips=el('p','power-quick');for(const text of power.chips)chips.append(el('b',text.includes('−')||text.includes('MAX HEALTH 1')?'power-cost':'',text));copy.append(chips,el('p','part-benefit',ability.effect),el('small','equip-timing','SAVED FOR YOUR NEXT RUN'));
   const owned=state.owned.includes(it.id);const equip=button(owned?'EQUIP':it.price===null?'CHALLENGE LOCKED':`BUY / ${it.price} CREDITS`,()=>{
    if(!state.owned.includes(selected)){
     // ── WHAT IT CHANGED, NOT JUST WHAT IT COST (defect S5) ───────────────
     //
     // The old receipt said "BOUGHT & EQUIPPED / −240 CREDITS" -- the two facts
     // the player already knew, and none of the one they were asking about. The
     // delta panel had just spent the whole preview arguing that this part is
     // worth 240 credits, and the moment it became true the argument vanished.
     //
     // So the readout is captured BEFORE the purchase and diffed against the
     // readout AFTER it: the receipt repeats the shop's own claim, verified.
     const beforeRead=powerReadout(it,previewBuild());
     const bought=buyEquipment(state,selected,wallet());if(!bought)return status('NOT ENOUGH CREDITS / Earn CREDITS from cuts, score and sectors every round.','error');
     if(!purchase(selected,it.price))return status('PURCHASE UNAVAILABLE / Reopen to refresh.','error');
     const paid=wallet();
     state=bought.state;state.equipped=normalizeEquipment({...state.equipped,[slot]:selected},state.owned);save();snapTo();
     const afterRead=powerReadout(it,previewBuild());
     const slip=purchaseReceipt({item:it,before:beforeRead,after:afterRead,cost:it.price,balance:paid});
     render();root.querySelector('.equip-part')?.focus({preventScroll:true});
     // The whole slip goes into the live region, so a screen reader hears the
     // same four facts a sighted player reads; the status line keeps the short
     // headline. `extra` is the body the footer renders under it.
     status(slip.lines.join(' / '),'success');
     return slip.lines;
    }
    const previous=ITEMS.find(x=>x.id===state.equipped[slot]),notice=shopSwapNotice(swordProfile(state.equipped),swordProfile(previewBuild()));state.equipped=normalizeEquipment({...state.equipped,[slot]:selected},state.owned);save();snapTo();render();root.querySelector('.equip-part')?.focus({preventScroll:true});status(`EQUIPPED / ${previous.name} → ${it.name} · ${notice||'Saved for next run.'}`,'success');
   },'equip-part');
   // The disabled state, the label and the earn action are all applied ONCE,
   // below, from `primaryAction`. This used to be three separate passes over the
   // same button, each disagreeing with the last (defect S2).
   const swapNotice=shopSwapNotice(swordProfile(state.equipped),sword);if(swapNotice){const warning=el('p','shop-swap-warning',swapNotice);warning.title=swapNotice;copy.append(warning);}
   // ── ONE DECISION, ONE BUTTON, ONE LABEL ────────────────────────────────
   //
   // This block used to write the primary button's label FOUR TIMES, each
   // overwriting the last: `action.label`, then `compact`, then the button's
   // own `textContent`, then `compact` again. Only the final write survived, so
   // the button a player actually pressed said `BUY 240` while `primaryAction`
   // had carefully computed `BUY 240 · EQUIP` — the half of the promise that
   // explains what the purchase DOES was computed and then thrown away.
   //
   // That is defect S2 in the chunk-10 audit, and its cause is the same as S1:
   // two buttons rendering two different decisions. There are not two
   // decisions. `primaryAction` is the decision. It is read once, rendered
   // once, and the preview panel is a MIRROR of it — it may show the same
   // action, never perform a second copy of it.
   const decision=shopDecision({item:it,owned,equipped:state.equipped[slot]===selected,coins:wallet()});
   const action=primaryAction({item:it,owned,equipped:state.equipped[slot]===selected,coins:wallet()});
   decisionStatus.textContent=decision.status;decisionName.textContent=it.name;decisionHint.textContent=action.hint;
   // S2: the label comes from the decision and is never overwritten.
   equip.textContent=action.label;
   equip.dataset.action=action.kind;
   equip.disabled=action.disabled;
   equip.setAttribute('aria-label',decision.aria);
   equip.title=action.hint;
   // The earn case is a real action even though the item is not affordable:
   // it starts the run that earns the credits, so it must never be a dead end.
   if(action.kind==='earn'){equip.disabled=false;equip.onclick=()=>{root.close();leave?.(action);};}
   // S1: the preview panel repeats the decision, it does not transact it.
   // Its button is a LABEL now -- a span, not a button -- so there is exactly
   // one control on the screen that spends credits.
   previewPurchase.disabled=decision.disabled;
   previewPurchase.replaceChildren(
     iconNode(owned?'body':it.price===null?'lock':'coin'),
     document.createTextNode(action.label),
   );
   previewPurchase.setAttribute('aria-label',`${action.label} (use the button above)`);
   previewPurchase.title='This panel mirrors the action above; it does not buy anything.';
   previewPurchase.onclick=null;
   prependIcon(equip,owned?'body':it.price===null?'lock':'coin');const info=button('',()=>showPower(it),'power-info');info.setAttribute('aria-label',`Full details for ${it.name}`);
   const portrait=el('canvas','shop-product');portrait.width=300;portrait.height=184;portrait.setAttribute('role','img');portrait.setAttribute('aria-label',`${it.name}, isolated item preview`);drawLabCard(playerCanvas(portrait.getContext('2d')),300,184,eq,slot,24,true,false);
   const watch=button('SEE IT IN ACTION',()=>{clearDrag();scene.reset();hovered=null;root.dataset.tools='on';previewToggle.textContent='HIDE PRACTICE CONTROLS';previewToggle.setAttribute('aria-expanded','true');demoMode.value='story';demoKey='';root.dataset.pane='preview';root.querySelector('.custom-lab').scrollTop=0;canvas.focus({preventScroll:true});},'watch-part');
   watch.setAttribute('aria-label','Try this part against the practice dummy');watch.replaceChildren(iconNode('play'),el('span','','Try'));
   const actions=el('div','product-actions');actions.append(watch,info,equip);detail.append(portrait,copy,actions);
  }
  root.querySelector('.return-to-build')?.remove();
  if(root.dataset.section==='parts'&&pendingBuild){const back=button(`BACK TO ${pendingBuild.title.toUpperCase()}`,()=>{recipePreview=pendingBuild;root.dataset.section='parts';root.dataset.pane='shop';render();},'return-to-build');root.querySelector('.custom-detail').append(back);}
  root.querySelector('.inspection-tag').textContent='PART';inspect();grid.scrollTop=savedScroll;lastPaint=-Infinity;
 }
 let codexFilter='all';
 const filters=el('nav','build-filters');filters.setAttribute('aria-label','Discovery filters');for(const [id,label]of [['all','ALL'],['owned','DISCOVERED']]){const b=button(label,()=>{codexFilter=id;openCodex();});b.dataset.filter=id;filters.append(b);}codex.querySelector('header').after(filters);
 function openCodex(){clearDrag();for(const b of filters.children)b.setAttribute('aria-pressed',String(b.dataset.filter===codexFilter));codexCards=[];const grid=codex.querySelector('.codex-grid');grid.replaceChildren();const eq=previewBuild();for(const h of mutationMatches(eq).sort((a,b)=>a.id.localeCompare(b.id))){
  // A discovery describes its own signature, not a more-specific recipe that
  // happens to be completed by unrelated parts in the current preview.
  const build=SWORD_BUILDS.find(b=>b.id===h.id),style=build?swordProfile(build.parts):null,owned=Object.values(h.parts).every(id=>state.owned.includes(id));
  const known=state.discovered.includes(h.id)||mutationMatches(state.equipped).some(x=>x.id===h.id&&x.complete);
  if(codexFilter==='owned'&&!known||codexFilter==='apex'&&build?.tier!=='apex'||codexFilter==='zenith'&&build?.tier!=='zenith'||codexFilter==='sparks'&&build)continue;
  const article=el('article',`codex-card ${known?'discovered':'unknown'}`);article.dataset.mutation=h.id;
  const canvas=el('canvas');canvas.width=320;canvas.height=190;const label=el('small','',known?(build?build.tier.toUpperCase():'SPARK'):'UNDISCOVERED'),title=el('h3','',known?h.title:'UNKNOWN MUTATION'),hint=el('p','',known?'Found by mixing your parts.':'Try different combinations.');
  const ingredients=el('div','codex-ingredients');if(known)for(const [s,id] of Object.entries(h.parts))ingredients.append(el('span',eq[s]===id?'matched':'',ITEMS.find(x=>x.id===id).name));

  const behavior=el('p','build-behavior',style?playerText(style.strength):'Two-part visual fusion. No signature sword.');const tradeoff=el('p','build-tradeoff',style?playerText(style.cost):'Individual part powers still apply.');const ownership=el('span','build-ownership',owned?'ALL PARTS OWNED':`${Object.values(h.parts).filter(id=>!state.owned.includes(id)).length} PARTS MISSING`);article.append(canvas,label,title,hint);if(known)article.append(behavior,tradeoff,ingredients); grid.append(article);codexCards.push({canvas,eq:normalizeEquipment(known?h.parts:{}),known});
 }if(!grid.children.length)grid.append(el('p','discovery-empty','No discoveries yet. Mix and equip parts, then test your creature. Any mutation you find will appear here.'));codex.showModal();}
 root.querySelector('.custom-recipes').textContent='YOUR DISCOVERIES';root.querySelector('.custom-recipes').onclick=openCodex;root.querySelector('.custom-hybrid').onclick=()=>swordDesk.open(previewBuild(),state.equipped);
 const gridViewport=root.querySelector('.custom-grid');
 /* ── S9: NINE ITEMS, FOUR VISIBLE ────────────────────────────────────────
   This used to assume the grid was ALWAYS two columns and therefore always
   two rows tall: `(h-18)/2`. In the shipped build the grid is two columns and
   holds nine items, so the cards were sized to a two-row window and five rows
   of content scrolled behind it -- 1219px of cards in a 511px viewport, four
   of nine visible, and no affordance saying so.
   The column count now comes from the computed style (the CSS is the only
   source of truth about columns), and the card height is derived from the
   number of rows actually needed for the items on screen. Nine items over two
   columns is five rows, so the cards shrink until all five fit -- a shelf you
   can see is worth more than a card you can see. */
 function gridColumns(){const cs=getComputedStyle(gridViewport);const raw=cs.gridTemplateColumns;const n=raw?raw.split(' ').filter(Boolean).length:2;return Math.max(1,n||2);}
 function sizeCards(){
  const h=gridViewport.clientHeight;if(h<=0)return;
  const cols=gridColumns();
  const rows=Math.max(1,Math.ceil((gridViewport.children.length||1)/cols));
  const gap=parseFloat(getComputedStyle(gridViewport).rowGap)||10;
  const avail=h-8-gap*(rows-1);
  const fit=Math.floor(avail/rows);
  /* The floor is the smallest card that can still show a canvas AND a name.
     Measured: at 76px the caption overlapped the art and clipped the item name
     to its last two letters -- a squashed shelf is worse than a scrolled one.
     112px is that floor. On a short window the shelf scrolls, which is honest
     as long as the scroll is VISIBLE (see the scroll-shadow below) and the
     count is stated (see the shelf badge). */
  gridViewport.style.setProperty('--card-height',`${Math.min(230,Math.max(112,fit))}px`);
 }
 const sizeObserver=new ResizeObserver(sizeCards);sizeObserver.observe(gridViewport);
 const canvas=root.querySelector('.custom-lab canvas');
 function point(e){return labPoint(canvas.getBoundingClientRect(),e.clientX,e.clientY);}
 function clearDrag(){const id=activePointer;activePointer=null;press=null;scene.cancel();if(id!==null&&canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);}
 function adoptAutoPose(){if(!scene.state.manual)scene.adoptPose(choreography(motion()?(performance.now()-openedAt)/16.667:18,action));}
 canvas.onpointerdown=e=>{if(((root.dataset.film==='true'||['assembly','mechanism','compare'].includes(demoMode.value)||(demoMode.value==='story'&&(['hologram','iron','prism'].includes(hovered||selected)||['head','core','body','tail','eyes','pointer','radar','trajectory','dash'].includes(slot))))&&root.dataset.tools!=='on')||activePointer!==null||e.button!==0)return;const p=point(e);if(!p.inside)return;e.preventDefault();canvas.focus({preventScroll:true});activePointer=e.pointerId;press={x:e.clientX,y:e.clientY,toX:e.clientX,toY:e.clientY,type:e.pointerType,dragged:false};canvas.setPointerCapture(e.pointerId);adoptAutoPose();scene.aim(p.x,p.y);};
 canvas.onpointermove=e=>{const p=point(e);cursor.x=(p.x-320)/250;cursor.y=(p.y-200)/190;if(e.pointerId===activePointer){press.toX=e.clientX;press.toY=e.clientY;const g=readGesture(press);press.dragged=g.dragged;const bounds=canvas.getBoundingClientRect(),scale=1/Math.min(bounds.width/640,bounds.height/400);const target=aimMode()==='direct'||g.kind==='tap'?p:labPullTarget(scene.state,g,scale);scene.aim(target.x,target.y);}};
 canvas.onpointerleave=()=>{cursor.x=cursor.y=0;};
 canvas.onpointerup=e=>{if(e.pointerId!==activePointer)return;const p=point(e);press.toX=e.clientX;press.toY=e.clientY;const g=readGesture(press),bounds=canvas.getBoundingClientRect(),scale=1/Math.min(bounds.width/640,bounds.height/400);const target=aimMode()==='direct'||g.kind==='tap'?p:labPullTarget(scene.state,g,scale);const fired=g.kind!=='cancel'&&scene.fire(target.x,target.y);clearDrag();if(fired)status('REAL GEAR PRACTICE / Drag again to redirect. No rewards are saved.');};
 canvas.onpointercancel=e=>{if(e.pointerId===activePointer)clearDrag();};
 canvas.onlostpointercapture=e=>{if(e.pointerId===activePointer)clearDrag();};
 canvas.onkeydown=e=>{if((root.dataset.film==='true'||['assembly','mechanism','compare'].includes(demoMode.value)||(demoMode.value==='story'&&(['hologram','iron','prism'].includes(hovered||selected)||['head','core','body','tail','eyes','pointer','radar','trajectory','dash'].includes(slot))))&&root.dataset.tools!=='on'){if(e.code==='Space')e.preventDefault();return;}if(e.code==='Space'){e.preventDefault();if(e.repeat)return;clearDrag();adoptAutoPose();scene.fire(scene.state.dummy.x,scene.state.dummy.y);}};
 function frame(now){
  raf=0;if(disposed||(!root.open&&!codex.open&&!swordDesk.isOpen)){lastTime=0;return;}
  raf=requestAnimationFrame(frame);if(document.hidden){lastTime=0;return;}
  if(now-lastPaint<1000/30)return;lastPaint=now;
  const dt=Math.min(100,now-(lastTime||now));lastTime=now;frameNo++;
  if(root.open&&!codex.open&&!swordDesk.isOpen){if(root.dataset.tools==='on'||scene.state.manual||scene.state.drag){accumulator+=dt;while(accumulator>=16.667){scene.tick();accumulator-=16.667;}}gaze.x+=(cursor.x-gaze.x)*.1;gaze.y+=(cursor.y-gaze.y)*.1;
   canvas.dataset.hits=String(scene.state.hits);canvas.dataset.testMode=scene.state.drag?'aiming':scene.state.manual?'manual':action;canvas.dataset.playerX=String(scene.state.x);canvas.dataset.playerY=String(scene.state.y);root.dataset.motion=String(motion());
   const compareActive=demoMode.value==='compare'&&root.dataset.tools!=='on',assemblyActive=demoMode.value==='assembly'&&root.dataset.tools!=='on',mechanismActive=demoMode.value==='mechanism'&&root.dataset.tools!=='on',reactiveActive=demoMode.value==='story'&&root.dataset.tools!=='on'&&(['hologram','iron','prism'].includes(hovered||selected)||['head','core','body','tail','eyes','pointer','radar','trajectory','dash'].includes(slot))&&!scene.state.manual&&!scene.state.drag;
   if(!assemblyActive)root.querySelector('.custom-lab-label b').textContent=root.dataset.preview==='true'?'FREE PREVIEW':'YOUR EQUIPPED BUILD';
   demoPlay.setAttribute('aria-pressed',String(demoPlaying));stageIcon(demoPlay,demoPlaying?'pause':'play');stageIcon(previewToggle,'practice');stageIcon(assemblyInspect,'body');
   const filmActive=root.dataset.tools!=='on'&&!['assembly','mechanism','compare'].includes(demoMode.value);root.dataset.film=String(filmActive);root.dataset.storeStage=String(filmActive);filmRail.hidden=!filmActive&&!(compareActive&&compareView==='power');root.dataset.compareView=compareView;
   root.dataset.compare=String(compareActive);stageIcon(compareButton,compareActive?'play':'mix');compareButton.setAttribute('aria-label',compareActive?'Return to the selected part ability':'Compare selected part with your equipped part');compareButton.setAttribute('aria-pressed',String(compareActive));
   root.dataset.assembly=String(assemblyActive);root.dataset.mechanism=String(mechanismActive);root.dataset.reactive=String(reactiveActive);assemblyGallery.hidden=assemblyCaption.hidden=!assemblyActive;assemblyInspect.setAttribute('aria-pressed',String(assemblyActive));
   canvas.setAttribute('role',filmActive||compareActive||assemblyActive||mechanismActive||reactiveActive?'img':'application');canvas.setAttribute('aria-label',filmActive?`${ITEMS.find(it=>it.id===selected).name}. ${shopAbility(selected).effect} ${shopAbility(selected).limit} Illustrated example; no purchase or equip.`:compareActive?'Wearing versus Trying. Look compares fitted parts. Power shows synchronized illustrated examples, not live combat. Browsing does not buy or equip.':reactiveActive?(['head','core'].includes(slot)?'Illustrated item ability. This is not live combat. Show practice controls to test it.':slot==='eyes'?'Eye appearance preview. Eyes are visual only. Show practice controls for aim practice.':slot==='tail'?'Illustrated tail toolkit ability. This is not live combat. Show practice controls for manual testing.':slot==='dash'?'Dash appearance preview. Dash effects are visual only. Show practice controls for aim practice.':['pointer','radar','trajectory'].includes(slot)?'Illustrated aiming tool. Current rules in a slowed example, not a guaranteed future hit. Show practice controls for manual testing.':'Illustrated reactive shell ability. This is not live combat. Show practice controls for manual testing.'):mechanismActive?'Core mechanism inspection. Same fitted cartridge as in play, enlarged. Preview has no live charge. Choose Part in action for powers.':assemblyActive?'Assembled character inspection. Use the example controls to browse, or show practice controls to test.':'Real selected-gear combat sandbox. Aim at a target and release; in slingshot mode, pull back. Space fires toward the target. Practice earns no rewards.');
   const storyIdle=root.dataset.tools!=='on'&&!scene.state.manual&&!scene.state.drag;const t=motion()?(now-openedAt)/16.667:0;if(!storyIdle)drawGarageCombat(playerCanvas(canvas.getContext('2d')),{run:scene.run,practice:scene.state,equipment:renderedEquipment,age:scene.age,motion:motion()});
   if(storyIdle){
    const id=selected,key=slot+':'+id;if(key!==demoKey){demoKey=key;demoStarted=now;demoHeld=0;}
    const it=ITEMS.find(it=>it.id===id&&it.slot===slot);demoName.textContent=it?.name||'YOUR BUILD';demoPlay.disabled=!motion()||demoMode.value==='arrow';demoState.textContent=demoMode.value==='compare'?'READ-ONLY COMPARISON':demoMode.value==='arrow'?'STATIC PREVIEW':!motion()?'STILL / REDUCED':demoPlaying?'LOOPING DEMO':'PAUSED';
    for(const child of compareViews.children)child.setAttribute('aria-pressed',String(child.dataset.view===compareView));
    const frame=shopDemoFrame(demoPlaying?now-demoStarted:demoHeld,motion());
    const film=visualStoryFrame(demoPlaying?now-demoStarted:demoHeld,motion(),storyStep);root.dataset.storyBeat=String(film.beat);for(const b of filmRail.querySelectorAll('.visual-story-step'))b.setAttribute('aria-current',String(Number(b.dataset.step)===film.beat));
    const storyEquipment=normalizeEquipment({...renderedEquipment,[slot]:id});root.dataset.previewElement=dashElement(storyEquipment,swordProfile(storyEquipment));
    if(demoMode.value==='compare'){
      const current=ITEMS.find(x=>x.id===state.equipped[slot]),next=ITEMS.find(x=>x.id===selected);demoName.textContent='EQUIPPED / SELECTED';demoState.textContent='READ-ONLY COMPARISON';
      const after=previewBuild();drawPartComparison(visualOnlyContext(canvas.getContext('2d')),640,400,{before:state.equipped,after,slot,mode:compareView,frame:film,surface:storySurface,beforeSword:swordProfile(state.equipped),afterSword:swordProfile(after),beforeStudy:shopStudy(current,visualStudyTime(slot,current.id,film),motion(),state.equipped),afterStudy:shopStudy(next,visualStudyTime(slot,next.id,film),motion(),after)});
    }
    else if(demoMode.value==='mechanism'){
      const construction=resolveCoreMechanism(storyEquipment.core);demoName.textContent=construction.title;
      demoState.textContent='INSPECTION / NO LIVE CHARGE';canvas.dataset.mechanismCore=storyEquipment.core;
      drawCoreMechanismStudy(playerCanvas(canvas.getContext('2d')),640,400,{equipment:storyEquipment,time:(demoPlaying?now-demoStarted:demoHeld)/16.667,motion:motion()});
    }
    else if(demoMode.value==='assembly'){
      const reference=assemblyIndex>0,sample=reference?HYBRIDS[assemblyIndex-1]:null,eq=sample?normalizeEquipment(sample.parts):storyEquipment,construction=resolveAssemblyConstruction(eq);
      root.querySelector('.custom-lab-label b').textContent=reference?'FREE BUILD EXAMPLE':root.dataset.preview==='true'?'FREE PREVIEW':'YOUR EQUIPPED BUILD';
      demoName.textContent=reference?'EXAMPLE / NOT EQUIPPED':it?.name||'YOUR BUILD';assemblyCurrent.textContent=reference?`EXAMPLE ${assemblyIndex} / ${HYBRIDS.length} · MY PREVIEW ↩`:'YOUR PREVIEW · 17 BUILD EXAMPLES →';
      const caption=reference?`${sample.title} / Free reference only. Shop selection, ownership and discoveries are unchanged.`:`${construction.material.name} · ${construction.material.mount}. Same construction in play; use Part in action for powers.`;
      if(assemblyCaption.textContent!==caption)assemblyCaption.textContent=caption;
      canvas.dataset.assemblyFamily=construction.family||'standard';canvas.dataset.assemblyBody=construction.body;
      drawAssemblyStudy(playerCanvas(canvas.getContext('2d')),640,400,{equipment:eq,sword:swordProfile(eq),time:(demoPlaying?now-demoStarted:demoHeld)/16.667,motion:motion(),reference});
    }
    else if(filmActive){
      drawStoreItem(canvas.getContext('2d'),640,400,{equipment:storyEquipment,slot,time:film.beat*100+Math.min(.999,film.progress)*100,motion:film.motion,step:storyStep,zoom:canvas.clientWidth<500?1.4:1.15});
      canvas.dataset.performance=id;canvas.dataset.performanceBeat=String(film.beat);
      for(const b of filmRail.querySelectorAll('.visual-story-step')){const label=STORE_PERFORMANCES[id].beats[Number(b.dataset.step)];b.title=label;b.setAttribute('aria-label',label);}
    }
    else if(demoMode.value==='story')drawShopItemStudy(playerCanvas(canvas.getContext('2d')),640,400,{study:shopStudy(it,demoPlaying?now-demoStarted:demoHeld,motion(),storyEquipment),equipment:storyEquipment,sword:swordProfile(storyEquipment)});
    else drawShopDemo(playerCanvas(canvas.getContext('2d')),640,400,{id,slot,equipment:storyEquipment,sword:swordProfile(storyEquipment),time:frame.time,motion:motion(),veil:frame.veil,demoMode:demoMode.value});
   }
   // Every visible shelf item performs, not just the selected/hovered pair.
   // Cull before painting; the shelf contains at most ten items. All share
   // the pause/reduced-motion clock, with a stable per-item phase offset.
   if(motion())for(const entry of cards){
    const bounds=entry.canvas.getBoundingClientRect(),viewport=gridViewport.getBoundingClientRect();
    if(bounds.bottom<=viewport.top||bounds.top>=viewport.bottom||bounds.right<=viewport.left||bounds.left>=viewport.right)continue;
    const elapsed=demoPlaying?Math.max(0,now-demoStarted):demoHeld;
    drawLabCard(playerCanvas(entry.canvas.getContext('2d')),300,184,entry.eq,entry.slot,elapsed/16.667+STORE_PERFORMANCES[entry.id].index*7,true,true);
   }
  }
  if(codex.open&&frameNo%2===0)for(const entry of codexCards){const bounds=entry.canvas.getBoundingClientRect(),viewport=codex.getBoundingClientRect();if(bounds.bottom<viewport.top||bounds.top>viewport.bottom)continue;const c=playerCanvas(entry.canvas.getContext('2d'));drawShopCardArt(c,320,190,{equipment:entry.eq,slot:'body',time:motion()?now/16.667:0,selected:entry.known,motion:motion(),locked:!entry.known,sword:swordProfile(entry.eq)});}
 }
 raf=requestAnimationFrame(frame);
 return {dispose(){disposed=true;feedback.dispose();cancelAnimationFrame(raf);sizeObserver.disconnect();thumbBake.clear();clearAssemblyCache();scene.dispose();swordDesk.dispose?.();for(const dialog of [root,codex,powerSheet]){if(dialog.open)dialog.close();dialog.remove();}},unlock(id){if(!['oni','glass'].includes(id)||state.owned.includes(id))return false;state.owned.push(id);save();return true;},open(itemId=null,{assembly=false,mechanism=false}={}){const requested=itemId===null?null:ITEMS.find(it=>it.id===itemId);if(itemId!==null&&!requested)return false;if(requested){slot=requested.slot;itemFilter='all';filter.value='all';itemQuery='';search.value='';}recipePreview=null;pendingBuild=null;root.dataset.section='parts';root.dataset.pane='shop';root.dataset.tools='on';previewToggle.textContent='HIDE PRACTICE CONTROLS';previewToggle.setAttribute('aria-expanded','true');lastDiscovery='';sync();selected=requested?.id||state.equipped[slot];demoMode.value=mechanism?'mechanism':assembly?'assembly':'story';storyStep=null;openedAt=performance.now();demoStarted=openedAt;demoKey='';demoPlaying=true;demoPlay.textContent='PAUSE';demoPlay.setAttribute('aria-pressed','true');scene.reset();render();resetInput();root.showModal();if(requested||assembly||mechanism)root.dataset.pane='preview';if(!assembly&&!mechanism)root.querySelector(`[data-item="${selected}"]`)?.scrollIntoView({block:'nearest'});status(requested?`FREE PREVIEW / ${requested.name}. No purchase or equip has been made.`:'TRY-ON IS FREE / Select a part. Buying equips it for the next run.');if(!raf)raf=requestAnimationFrame(frame);},snapshot(){sync();return normalizeEquipment(state.equipped,state.owned);},get isOpen(){return root.open||codex.open||swordDesk.isOpen;}};
}
