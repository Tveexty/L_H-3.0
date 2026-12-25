"use strict";
Object.assign(paths,{
 puzzle:"M10 4A2 2 0 1 1 14 4H18V8A2 2 0 1 0 18 12V18H14A2 2 0 1 1 10 18H6V12A2 2 0 1 0 6 8V4Z",
 translate:"M3 5H13M8 3V5M5 5Q7 12 12 15M10 5Q8 10 4 14M13 19L17 9L21 19M14.5 16H19.5",
 cookie:"M12 3A9 9 0 1 0 21 12A3.5 3.5 0 0 1 16 7A3 3 0 0 1 12 3ZM9 10H9.1M14 14H14.1M9 15H9.1M11 11H11.1",
 collapseLeft:"M4 4H20V20H4ZM9 4V20M16 9L13 12L16 15",
 collapseRight:"M4 4H20V20H4ZM9 4V20M13 9L16 12L13 15",
 folderPlus:"M3 9V6Q3 4 5 4H10L13 7H19Q21 7 21 9V18Q21 20 19 20H5Q3 20 3 18ZM12 11V17M9 14H15",
 gridTray:"M4 4H10V10H4ZM14 4H20V10H14ZM4 14H10V20H4ZM14 14H20V20H14Z",
 vtabsToggle:"M3 5Q3 4 4 4H20Q21 4 21 5V19Q21 20 20 20H4Q3 20 3 19ZM9 4V20M5.5 8H7M5.5 11.5H7M5.5 15H7",
 trash:"M4 7H20M9 7V4H15V7M6 7L7 20H17L18 7M10 11V17M14 11V17",
 chevronDown:"M6 9L12 15L18 9",
 chevronRight:"M9 6L15 12L9 18",
 duplicate:"M8 8H20V20H8ZM4 16V4H16",
 target:"M12 3V7M12 17V21M3 12H7M17 12H21M12 7A5 5 0 1 1 7 12A5 5 0 0 1 12 7",
 sparkle:"M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5Z"
});
$$("[data-icon]").forEach(el=>{if(paths[el.dataset.icon])el.innerHTML=icon(el.dataset.icon)});

Object.assign(titles,{
 tray:"Трей Luma",
 groups:"Папки вкладок",
 tabMenu:"Действия с вкладкой",
 extensions:"Расширения",
 cookies:"Cookie сайта",
 translate:"Переводчик страниц",
 wipeDb:"Удалить базу данных?"
});

const groupPalette=["#5ea8ff","#a78bfa","#3ef5a8","#ff6b9d","#ffb84d","#ff5d6c","#38d9e8","#9aa8bd"];
const translateLangs={
 ru:"Русский",en:"English",uk:"Українська",de:"Deutsch",fr:"Français",es:"Español",
 it:"Italiano",pl:"Polski",tr:"Türkçe","zh-CN":"中文 (简体)",ja:"日本語",ko:"한국어",ro:"Română",pt:"Português"
};

let tabGroups=[],extensionsList=[],extensionsErr="",cookiesState=null,showAllDomains=false;
let translateState={enabled:true,auto:false,target:"ru",source:"auto",mode:"replace",neverLanguages:["ru"],alwaysSites:[],neverSites:[]};
let translatedSel=null,contextTabId=null,vtabsSearchOpen=false,vtabsQuery="",newGroupColor=groupPalette[0];
let wipeStep=0,cookieAllConfirm=false;

function applyLayoutPrefs(){
 const body=document.body,style=document.documentElement.style;
 const vt=p.verticalTabs!==false;
 const col=!!p.vtabsCollapsed;
 const w=Math.max(190,Math.min(320,Number(p.vtabsWidth)||252));
 style.setProperty("--vtabs-w",w+"px");
 style.setProperty("--custom-bg",p.customBg||"#0b1422");
 style.setProperty("--addr-r",(Number(p.addrRadius)||12)+"px");
 style.setProperty("--rail-alpha",Math.max(0.6,Math.min(1,(Number(p.sidebarOpacity)||94)/100)));
 style.setProperty("--ui-scale",(Math.max(90,Math.min(115,Number(p.uiScale)||100))/100).toFixed(2));
 const uiFonts={manrope:'Manrope,"Segoe UI Variable","Segoe UI",sans-serif',system:'"Segoe UI Variable","Segoe UI",sans-serif',tech:'Bahnschrift,"Segoe UI",sans-serif',classic:'Georgia,serif'};
 style.setProperty("--ui-font",uiFonts[p.uiFont]||uiFonts.system);
 body.classList.toggle("vtabs",vt);
 body.classList.toggle("vtabsCollapsed",vt&&col);
 const cb=$("#vtabsCollapse");
 if(cb){
  cb.innerHTML=icon(col?"collapseRight":"collapseLeft");
  cb.title=col?"Развернуть боковую панель вкладок":"Свернуть панель вкладок";
 }
 const extBtn=$("#extBtn");if(extBtn)extBtn.hidden=p.showExtBtn===false;
 const trBtn=$("#translateBtn");if(trBtn)trBtn.hidden=p.showTranslateBtn===false;
 const lBtn=$("#tabLayoutBtn");
 if(lBtn)lBtn.title=(vt?"Вернуть горизонтальные вкладки":"Переключить на вертикальные вкладки")+" · Ctrl+Shift+B";
 const ltBtn=$("#layoutToggleTools");
 if(ltBtn)ltBtn.title=(vt?"Горизонтальные вкладки":"Вертикальные вкладки")+" · Ctrl+Shift+B";
 layout();
}

function openTabMenu(id){
 contextTabId=id;
 if(panel==="tabMenu")renderTabMenu();
 else show("tabMenu");
}

function groupById(id){return (tabGroups||[]).find(g=>g.id===id)}

function renderHorizontalGroups(){
 const box=$("#hGroups");if(!box)return;
 if(!tabGroups||!tabGroups.length){box.replaceChildren();return}
 const counts=new Map();
 for(const t of (state.tabs||[]))if(t.groupId)counts.set(t.groupId,(counts.get(t.groupId)||0)+1);
 box.innerHTML=tabGroups.map(g=>{
  const c=counts.get(g.id)||0;
  return '<button class="hGroupPill'+(g.collapsed?" collapsed":"")+'" data-gtoggle="'+esc(g.id)+'" style="--gc:'+esc(g.color)+'" title="'+esc(g.name)+' · '+c+' вкл. (нажмите, чтобы свернуть/развернуть)"><i></i><span>'+esc(g.name)+'</span><b>'+c+'</b></button>';
 }).join("");
}

let suppressNextTabClick=false,tabDragState=null;
function clearTabDragHighlights(){
 $$(".tabDragging,.dropTop,.dropBottom,.dropLeft,.dropRight,.dropInto").forEach(el=>
  el.classList.remove("tabDragging","dropTop","dropBottom","dropLeft","dropRight","dropInto"));
}
function startTabPointerDrag(e,tabId,mode){
 if(e.button!==0||e.target.closest("button"))return;
 const srcEl=e.currentTarget;
 const startX=e.clientX,startY=e.clientY;
 const srcTab=(state.tabs||[]).find(x=>x.id===tabId);
 if(!srcTab)return;
 let active=false,ghost=null,dropTarget=null;
 const ghostText=srcTab.title||host(srcTab.url)||"Новая вкладка";

 function setGhost(x,y,hint){
  if(!ghost)return;
  ghost.style.transform="translate3d("+Math.round(x+12)+"px,"+Math.round(y+12)+"px,0)";
  const sm=ghost.querySelector("small");
  if(hint){
   if(sm)sm.textContent=hint;
   else{const s=document.createElement("small");s.textContent=hint;ghost.append(s)}
  }else if(sm)sm.remove();
 }

 function autoScroll(x,y){
  if(mode==="vertical"){
   const list=$("#vtabsList");if(!list)return;
   const r=list.getBoundingClientRect();
   if(y<r.top+34)list.scrollTop-=10;
   else if(y>r.bottom-34)list.scrollTop+=10;
  }else{
   const list=$("#tabs");if(!list)return;
   const r=list.getBoundingClientRect();
   if(x<r.left+40)list.scrollLeft-=14;
   else if(x>r.right-40)list.scrollLeft+=14;
  }
 }

 function updateTarget(x,y){
  clearTabDragHighlights();
  srcEl.classList.add("tabDragging");
  dropTarget=null;
  let hint="";
  const stack=document.elementsFromPoint(x,y).filter(el=>!ghost?.contains(el));
  if(mode==="vertical"){
   const vtab=stack.find(el=>el.classList?.contains("vtab"));
   if(vtab&&+vtab.dataset.id!==tabId){
    const r=vtab.getBoundingClientRect();
    const after=y>r.top+r.height/2;
    vtab.classList.add(after?"dropBottom":"dropTop");
    const targetTab=(state.tabs||[]).find(t=>t.id===+vtab.dataset.id);
    const gid=targetTab?.groupId||"";
    dropTarget={tabId,targetId:+vtab.dataset.id,position:after?"after":"before",groupId:gid};
    if(gid&&gid!==(srcTab.groupId||"")){
     const g=groupById(gid);
     if(g)hint="→ "+g.name;
    }
    return hint;
   }
   const gHead=stack.find(el=>el.classList?.contains("vgroupHead"));
   const gWrap=stack.find(el=>el.classList?.contains("vgroup"));
   const grpEl=gHead||gWrap;
   if(grpEl){
    const focusKey=grpEl.dataset?.focusKey||grpEl.querySelector?.(".vgroupHead")?.dataset?.focusKey||"";
    const gid=focusKey.startsWith("group-")?focusKey.slice(6):"";
    if(gid){
     (gHead||gWrap).classList.add("dropInto");
     dropTarget={tabId,targetId:null,position:"after",groupId:gid};
     const g=groupById(gid);
     if(g)hint="→ Папка «"+g.name+"»";
     return hint;
    }
   }
   const sep=stack.find(el=>el.classList?.contains("vgroupSep"));
   const list=stack.find(el=>el.id==="vtabsList");
   if(sep||list){
    if(sep)sep.classList.add("dropInto");
    dropTarget={tabId,targetId:null,position:"after",groupId:""};
    if(srcTab.groupId)hint="Убрать из папки";
   }
  }else{
   const hPill=stack.find(el=>el.classList?.contains("hGroupPill"));
   if(hPill){
    const gid=hPill.dataset.gtoggle||"";
    hPill.classList.add("dropInto");
    dropTarget={tabId,targetId:null,position:"after",groupId:gid};
    const g=groupById(gid);
    if(g)hint="→ Папка «"+g.name+"»";
    return hint;
   }
   const htab=stack.find(el=>el.classList?.contains("tab"));
   if(htab&&+htab.dataset.id!==tabId){
    const r=htab.getBoundingClientRect();
    const after=x>r.left+r.width/2;
    htab.classList.add(after?"dropRight":"dropLeft");
    const targetTab=(state.tabs||[]).find(t=>t.id===+htab.dataset.id);
    const gid=targetTab?.groupId||"";
    dropTarget={tabId,targetId:+htab.dataset.id,position:after?"after":"before",groupId:gid};
    if(gid&&gid!==(srcTab.groupId||"")){
     const g=groupById(gid);
     if(g)hint="→ "+g.name;
    }
    return hint;
   }
   if(stack.find(el=>el.id==="tabs")){
    dropTarget={tabId,targetId:null,position:"after",groupId:""};
    if(srcTab.groupId)hint="Убрать из папки";
   }
  }
  return hint;
 }

 function onMove(ev){
  if(!active){
   if(Math.hypot(ev.clientX-startX,ev.clientY-startY)<5)return;
   active=true;suppressNextTabClick=true;tabDragState={tabId,mode};
   ghost=document.createElement("div");
   ghost.className="tabDragGhost";
   ghost.textContent=ghostText;
   ghost.style.left="0";ghost.style.top="0";
   document.body.append(ghost);
   srcEl.classList.add("tabDragging");
   try{srcEl.setPointerCapture(ev.pointerId)}catch{}
  }
  ev.preventDefault();
  autoScroll(ev.clientX,ev.clientY);
  const hint=updateTarget(ev.clientX,ev.clientY);
  setGhost(ev.clientX,ev.clientY,hint);
 }

 function finish(ev,commit){
  window.removeEventListener("pointermove",onMove,true);
  window.removeEventListener("pointerup",onUp,true);
  window.removeEventListener("pointercancel",onCancel,true);
  if(ghost){ghost.remove();ghost=null}
  clearTabDragHighlights();
  tabDragState=null;
  if(active){
   try{srcEl.releasePointerCapture(ev.pointerId)}catch{}
   if(commit&&dropTarget)send("moveTab",dropTarget);
   setTimeout(()=>{suppressNextTabClick=false},80);
  }
 }
 function onUp(ev){finish(ev,true)}
 function onCancel(ev){finish(ev,false)}

 window.addEventListener("pointermove",onMove,true);
 window.addEventListener("pointerup",onUp,true);
 window.addEventListener("pointercancel",onCancel,true);
}

function buildVtabRow(t,insideGroup){
 const row=document.createElement("div");
 row.className="vtab"+(t.id===state.id?" selected":"")+(t.parked||t.asleep?" dormant":"")+(insideGroup?" inGroup":"");
 row.dataset.id=t.id;
 row.tabIndex=0;row.dataset.focusKey="tab-"+t.id;
 row.setAttribute("aria-current",String(t.id===state.id));
 row.onkeydown=e=>{
  if(e.target!==row||!["Enter"," "].includes(e.key))return;
  e.preventDefault();row.click();
 };
 const title=t.title||host(t.url)||"Новая вкладка";
 row.title=title+(t.url?"\n"+t.url:"")+"\nПеретащите вверх/вниз или в папку · ПКМ — действия";
 const glyph=t.busy?'<i class="spin">'+icon("refresh")+'</i>':t.url?(icons.get(t.id)||siteGlyph(t)):logo;
 const audio=t.audio||t.muted?'<button class="vtabAct" data-vact="mute" data-id="'+t.id+'" title="Звук вкладки">'+icon(t.muted?"mute":"audio")+'</button>':"";
 const trBadge=t.translated?'<span class="vtabBadge" title="Переведено ('+esc(t.translatedTo||"")+')">'+(t.translatedTo||"tr").toUpperCase()+'</span>':"";
 const closeBtn='<button class="vtabClose" data-vact="close" data-id="'+t.id+'" title="Закрыть · Ctrl+W">'+icon("x")+'</button>';
 row.innerHTML='<span class="vtabGlyph">'+glyph+'</span><span class="vtabTitle vtabsOnlyFull">'+esc(title)+'</span>'+trBadge+audio+closeBtn;
 row.onpointerdown=e=>startTabPointerDrag(e,t.id,"vertical");
 row.onclick=e=>{
  if(suppressNextTabClick){e.preventDefault();return}
  const btn=e.target.closest("button");
  if(btn){
   e.stopPropagation();
   send(btn.dataset.vact,+btn.dataset.id);
   return;
  }
  if(e.detail<2){show("");if(t.id!==state.id)send("select",t.id)}
 };
 row.onauxclick=e=>{if(e.button===1)send("close",t.id)};
 row.ondblclick=e=>{if(!suppressNextTabClick&&e.button===0&&!e.target.closest("button")){e.preventDefault();send("close",t.id)}};
 row.oncontextmenu=e=>{e.preventDefault();openTabMenu(t.id)};
 return row;
}

function renderVerticalTabs(){
 const list=$("#vtabsList");if(!list||!state.tabs)return;
 const q=(vtabsQuery||"").trim().toLowerCase();
 const match=t=>!q||((t.title||"")+" "+(t.url||"")).toLowerCase().includes(q);
 const focused=list.contains(document.activeElement)?document.activeElement:null;
 const focusKey=focused?.dataset.focusKey;
 const frag=document.createDocumentFragment();
 const validGroups=new Set((tabGroups||[]).map(g=>g.id));

 // Render grouped tabs by folder
 for(const g of (tabGroups||[])){
  const members=state.tabs.filter(t=>t.groupId===g.id);
  const shown=q&&g.name.toLowerCase().includes(q)?members:members.filter(match);
  if(q&&!shown.length&&!g.name.toLowerCase().includes(q))continue;
  const wrap=document.createElement("div");
  wrap.className="vgroup"+(g.collapsed?" collapsed":"");
  wrap.style.setProperty("--gc",g.color);

  const head=document.createElement("div");
  head.className="vgroupHead";
  head.tabIndex=0;head.dataset.focusKey="group-"+g.id;
  head.setAttribute("role","button");head.setAttribute("aria-expanded",String(!g.collapsed||!!q));
  head.onkeydown=e=>{
   if(e.target!==head||!["Enter"," "].includes(e.key))return;
   e.preventDefault();head.click();
  };
  head.title=g.name+" · "+members.length+" вкл. (перетащите вкладку сюда)";
  head.innerHTML='<span class="vgroupDot"></span><span class="vgroupChev vtabsOnlyFull">'+icon(g.collapsed?"chevronRight":"chevronDown")+'</span>'+
   '<span class="vgroupName vtabsOnlyFull trim">'+esc(g.name)+'</span><span class="vgroupCount vtabsOnlyFull">'+members.length+'</span>'+
   '<button class="vgroupBtn vtabsOnlyFull" data-gnew="'+esc(g.id)+'" title="Новая вкладка в папке">'+icon("plus")+'</button>'+
   '<button class="vgroupBtn vtabsOnlyFull" data-go="groups" title="Управление папками">'+icon("tune")+'</button>';
  head.onclick=e=>{
   if(e.target.closest("button"))return;
   send("groupToggle",g.id);
  };
  wrap.append(head);

  const visible=g.collapsed&&!q?shown.filter(t=>t.id===state.id):shown;
  if(visible.length){
   const body=document.createElement("div");
   body.className="vgroupBody";
   for(const t of visible)body.append(buildVtabRow(t,true));
   wrap.append(body);
  }
  frag.append(wrap);
 }

 // Render ungrouped tabs
 const ungrouped=state.tabs.filter(t=>(!t.groupId||!validGroups.has(t.groupId))&&match(t));
 if(tabGroups.length&&ungrouped.length&&!q){
  const sep=document.createElement("div");
  sep.className="vgroupSep vtabsOnlyFull";
  sep.textContent="Открытые вкладки";
  frag.append(sep);
 }
 for(const t of ungrouped)frag.append(buildVtabRow(t,false));

 if(!frag.childElementCount&&q){
  const empty=document.createElement("div");
  empty.className="vtabsEmpty vtabsOnlyFull";
  empty.textContent="Ничего не найдено";
  frag.append(empty);
 }

 list.replaceChildren(frag);
 if(focusKey)Array.from(list.querySelectorAll("[data-focus-key]")).find(el=>el.dataset.focusKey===focusKey)?.focus({preventScroll:true});
}

function renderTray(){
 const ai=currentAi();
 const vt=p.verticalTabs!==false;
 const tile=(go,glyph,label)=>'<button class="trayTile" data-go="'+go+'">'+icon(glyph)+'<span>'+label+'</span></button>';
 const pinsHtml=(p.pins||[]).map((item,i)=>
  '<button class="trayPin" data-traypin="'+i+'" title="'+esc(item.url)+'">'+siteGlyph(item)+'<span class="trim">'+esc(item.title)+'</span></button>'
 ).join("");
 content.innerHTML=
  '<button class="trayAi" data-go="ai"><span class="trayAiIcon"><svg viewBox="0 0 100 100"><use href="#luma"/></svg></span><div class="trim"><strong>'+esc(ai.name)+'</strong><small>Открыть нейросеть</small></div>'+icon("arrow")+'</button>'+
  '<div class="trayGrid">'+
   tile("home","home","Домой")+
   tile("bookmarks","bookmark","Закладки")+
   tile("history","history","История")+
   tile("downloads","download","Загрузки")+
   tile("passwords","key","Пароли")+
   tile("extensions","puzzle","Расширения")+
   tile("groups","folderPlus","Папки")+
   tile("translate","translate","Перевод")+
   tile("cookies","cookie","Cookie")+
   tile("shield","guard","AdBlock Pro")+
   tile("theme","palette","Оформление")+
   tile("import","import","Импорт")+
   tile("game","game",p.game?"Game: вкл":"Game")+
   tile("settings","settings","Настройки")+
   tile("wipeDb","trash","База данных")+
  '</div>'+
  '<div class="group"><button class="row menuitem" data-go="toggleVerticalTabs">'+icon("vtabsToggle")+(vt?"Переключить на горизонтальные вкладки":"Включить вертикальные вкладки")+'<small>Ctrl+Shift+B</small></button></div>'+
  '<h3>Закреплённые сайты</h3>'+
  (pinsHtml?'<div class="trayPins">'+pinsHtml+'</div>':'<p class="muted">Добавьте любимые сайты для быстрого доступа в один клик.</p>')+
  '<button class="secondary" data-go="addPin">'+icon("plus")+'Добавить сайт в трей</button>';
}

function renderGroups(){
 const palette=groupPalette.map(c=>
  '<button type="button" class="colorDot'+(newGroupColor===c?" active":"")+'" data-gcolor="'+c+'" style="--dc:'+c+'" title="'+c+'"></button>'
 ).join("");
 const counts=new Map();
 for(const t of (state.tabs||[]))if(t.groupId)counts.set(t.groupId,(counts.get(t.groupId)||0)+1);
 const listHtml=(tabGroups||[]).map(g=>{
  const c=counts.get(g.id)||0;
  const dots=groupPalette.map(col=>
   '<button type="button" class="miniDot'+(g.color===col?" active":"")+'" data-grecolor="'+esc(g.id)+'" data-col="'+col+'" style="--dc:'+col+'"></button>'
  ).join("");
  return '<div class="groupCard" style="--gc:'+esc(g.color)+'">'+
   '<div class="groupCardTop"><span class="vgroupDot"></span><input class="groupNameInput" data-gname="'+esc(g.id)+'" value="'+esc(g.name)+'" maxlength="36" aria-label="Название папки"><span class="groupBadge">'+c+'</span></div>'+
   '<div class="groupDots">'+dots+'</div>'+
   '<div class="vaultTools">'+
    '<button data-gnew="'+esc(g.id)+'">'+icon("plus")+'Вкладка</button>'+
    '<button data-gtoggle="'+esc(g.id)+'">'+icon(g.collapsed?"chevronRight":"chevronDown")+(g.collapsed?"Развернуть":"Свернуть")+'</button>'+
    (tab.id?'<button data-gaddcur="'+esc(g.id)+'">'+icon("check")+'Текущую сюда</button>':"")+
    '<button data-gungroup="'+esc(g.id)+'">Разгруппировать</button>'+
    '<button class="warn" data-gclose="'+esc(g.id)+'">'+icon("trash")+'Закрыть все</button>'+
   '</div></div>';
 }).join("");
 content.innerHTML=
  '<div class="group"><h3>Новая папка</h3>'+
  '<label>Название<input id="newGroupName" class="field" placeholder="Работа, Учёба, Музыка…" maxlength="36"></label>'+
  '<div class="groupDots">'+palette+'</div>'+
  (tab.id?'<label class="row">Поместить текущую вкладку<input id="newGroupCur" type="checkbox" checked></label>':"")+
  '<button class="primary" data-feat="createGroup">'+icon("folderPlus")+'Создать папку</button></div>'+
  '<h3>Мои папки ('+(tabGroups.length)+')</h3>'+
  (listHtml||'<div class="empty">'+icon("folder")+'<strong>Папок пока нет</strong><p>Создайте папку и перетаскивайте в неё вкладки на боковой панели.</p></div>');
 content.querySelectorAll(".groupNameInput").forEach(inp=>{
  inp.onchange=()=>{
   const name=inp.value.trim();
   if(name)send("groupUpdate",{id:inp.dataset.gname,name});
  };
 });
}

function renderTabMenu(){
 const t=(state.tabs||[]).find(x=>x.id===contextTabId)||tab;
 if(!t||!t.id){show("");return}
 const curGroup=groupById(t.groupId);
 const groupBtns=(tabGroups||[]).map(g=>
  '<button class="row'+(t.groupId===g.id?" active":"")+'" data-tgroup="'+esc(g.id)+'" data-tid="'+t.id+'"><span class="vgroupDot" style="background:'+esc(g.color)+'"></span><span class="trim">'+esc(g.name)+'</span>'+(t.groupId===g.id?icon("check"):"")+'</button>'
 ).join("");
 content.innerHTML=
  '<div class="group"><div class="trim"><strong>'+esc(t.title||host(t.url)||"Новая вкладка")+'</strong><small class="muted" style="display:block">'+esc(t.url||"Стартовая страница")+'</small></div></div>'+
  '<div class="group">'+
   '<button class="row menuitem" data-tact="select" data-tid="'+t.id+'">'+icon("arrow")+'Перейти к вкладке</button>'+
   '<button class="row menuitem" data-tact="duplicate" data-tid="'+t.id+'">'+icon("duplicate")+'Дублировать вкладку</button>'+
   '<button class="row menuitem" data-tact="movePrev" data-tid="'+t.id+'">'+icon(p.verticalTabs!==false?"chevronRight":"back")+(p.verticalTabs!==false?"Переместить вверх":"Переместить влево")+'</button>'+
   '<button class="row menuitem" data-tact="moveNext" data-tid="'+t.id+'">'+icon(p.verticalTabs!==false?"chevronDown":"forward")+(p.verticalTabs!==false?"Переместить вниз":"Переместить вправо")+'</button>'+
   (t.url?'<button class="row menuitem" data-tact="translate" data-tid="'+t.id+'">'+icon("translate")+'Перевести страницу</button>':"")+
   (t.audio||t.muted?'<button class="row menuitem" data-tact="mute" data-tid="'+t.id+'">'+icon(t.muted?"audio":"mute")+(t.muted?"Включить звук":"Отключить звук")+'</button>':"")+
   '<button class="row menuitem warn" data-tact="close" data-tid="'+t.id+'">'+icon("x")+'Закрыть вкладку</button>'+
  '</div>'+
  '<h3>Папка вкладок</h3><div class="group">'+
   (curGroup?'<button class="row menuitem" data-tgroup="" data-tid="'+t.id+'">'+icon("x")+'Убрать из папки «'+esc(curGroup.name)+'»</button>':"")+
   groupBtns+
   '<button class="row menuitem" data-tnewgroup="'+t.id+'">'+icon("folderPlus")+'Создать новую папку для вкладки</button>'+
  '</div>';
}

function renderExtensions(){
 const rows=(extensionsList||[]).map(ext=>
  '<div class="record extRow"><i>'+icon("puzzle")+'</i><div class="trim"><b>'+esc(ext.name)+'</b><small>'+(ext.enabled?"Включено":"Отключено")+' · '+esc((ext.id||"").slice(0,12))+'</small></div>'+
   '<button class="extToggle" data-exttoggle="'+esc(ext.id)+'" role="switch" aria-checked="'+ext.enabled+'" title="Включить/выключить"><i></i></button>'+
   '<button class="warn" data-extdel="'+esc(ext.id)+'" title="Удалить расширение">'+icon("trash")+'</button>'+
  '</div>'
 ).join("");
 content.innerHTML=
  '<p class="muted">Поддерживаются распакованные расширения (с <b>manifest.json</b>), а также пакеты <b>.zip</b> и <b>.crx</b> (CRX2 / CRX3).</p>'+
  '<div class="vaultActions">'+
   '<button class="primary" data-feat="extFolder">'+icon("folder")+'Папка</button>'+
   '<button class="secondary" data-feat="extArchive">'+icon("import")+'Архив .zip / .crx</button>'+
  '</div>'+
  (extensionsErr?'<p class="warn">'+esc(extensionsErr)+'</p>':"")+
  '<h3>Установленные ('+(extensionsList.length)+')</h3>'+
  (rows||'<div class="empty">'+icon("puzzle")+'<strong>Расширений пока нет</strong><p>Установите расширение из папки или архива .crx/.zip.</p></div>')+
  '<h3>Каталоги расширений</h3><div class="group">'+
   '<button class="row menuitem" data-extstore="https://chromewebstore.google.com/">'+icon("arrow")+'Chrome Web Store</button>'+
   '<button class="row menuitem" data-extstore="https://microsoftedge.microsoft.com/addons/">'+icon("arrow")+'Edge Add-ons</button>'+
  '</div>';
}

function renderCookies(){
 if(!cookiesState){
  content.innerHTML='<div class="empty">'+icon("cookie")+'<strong>Загружаем cookie…</strong><p>Считываем список файлов cookie профиля.</p></div>';
  send("cookiesList");
  return;
 }
 const c=cookiesState;
 const siteRows=(c.site||[]).map(item=>{
  const flags=[item.httpOnly?"HttpOnly":"",item.secure?"Secure":"",item.session?"Сессия":item.expires].filter(Boolean).join(" · ");
  return '<div class="record cookieRow"><div class="trim"><b>'+esc(item.name)+'</b><small>'+esc(item.domain)+esc(item.path)+(flags?" · "+esc(flags):"")+'</small></div>'+
   '<button class="warn" data-ckdel-name="'+esc(item.name)+'" data-ckdel-dom="'+esc(item.domain)+'" data-ckdel-path="'+esc(item.path)+'" title="Удалить cookie">'+icon("x")+'</button></div>';
 }).join("");
 const domRows=(c.domains||[]).map(d=>
  '<div class="record"><div class="trim"><b>'+esc(d.domain)+'</b><small>'+d.count+' шт.</small></div>'+
   '<button class="warn" data-ckdeldom="'+esc(d.domain)+'" title="Удалить все cookie домена">'+icon("trash")+'</button></div>'
 ).join("");
 content.innerHTML=
  '<div class="shieldHero">'+icon("cookie")+'<strong>'+(c.host?esc(c.host):"Все сайты")+'</strong><small>На сайте: '+(c.site?.length||0)+' · Всего в браузере: '+(c.total||0)+'</small></div>'+
  (c.host?'<button class="secondary warn" data-ckdeldom="'+esc(c.host)+'">'+icon("trash")+'Удалить все cookie и хранилище '+esc(c.host)+'</button>':"")+
  '<button class="secondary" data-feat="ckRefresh">'+icon("refresh")+'Обновить список</button>'+
  (c.host?'<h3>Cookie текущего сайта</h3>'+(siteRows||'<p class="muted">Для этого сайта cookie отсутствуют.</p>'):"")+
  '<div class="group"><button class="row menuitem" data-feat="ckToggleAll">'+icon(showAllDomains?"chevronDown":"chevronRight")+'Все домены ('+(c.domains?.length||0)+')</button>'+
   (showAllDomains?'<div class="ckDomains">'+domRows+'</div>':"")+'</div>'+
  '<button class="secondary warn" data-feat="ckDeleteAll">'+(cookieAllConfirm?"Подтвердить удаление ВСЕХ cookie":"Удалить все cookie браузера")+'</button>';
}

function renderTranslate(){
 const t=translateState;
 const langOpts=Object.entries(translateLangs).map(([k,n])=>'<option value="'+k+'" '+(t.target===k?"selected":"")+'>'+n+'</option>').join("");
 const srcOpts='<option value="auto" '+(t.source==="auto"?"selected":"")+'>Автоопределение</option>'+
  Object.entries(translateLangs).map(([k,n])=>'<option value="'+k+'" '+(t.source===k?"selected":"")+'>'+n+'</option>').join("");
 const neverChips=Object.entries(translateLangs).map(([k,n])=>{
  const on=(t.neverLanguages||[]).includes(k);
  return '<button type="button" class="langChip'+(on?" active":"")+'" data-trneverlang="'+k+'">'+esc(k.toUpperCase())+' · '+esc(n)+'</button>';
 }).join("");
 const curHost=host(tab.url);
 const siteChips=(arr,kind)=>(arr||[]).map(s=>
  '<span class="domainChip">'+esc(s)+'<button type="button" data-trdelsite="'+kind+'" data-site="'+esc(s)+'">×</button></span>'
 ).join("");
 const selBox=translatedSel?'<div class="group trResult"><small class="muted">Перевод выделенного ('+esc((translatedSel.target||"").toUpperCase())+')</small><p class="trOrig">'+esc(translatedSel.original)+'</p><p class="trDone">'+esc(translatedSel.translated)+'</p></div>':"";
 content.innerHTML=
  '<div class="vaultActions">'+
   '<button class="primary" data-feat="trPage">'+icon("translate")+'Перевести</button>'+
   '<button class="secondary" data-feat="trRestore">Оригинал</button>'+
  '</div>'+
  '<button class="secondary" data-feat="trSel">Перевести выделенный текст · Ctrl+Shift+L</button>'+
  selBox+
  '<div class="group"><h3>Настройки перевода</h3>'+
   '<label class="row">Включить переводчик<input type="checkbox" id="trEnabled" '+(t.enabled?"checked":"")+'></label>'+
   '<label class="row">Автоперевод страниц<input type="checkbox" id="trAuto" '+(t.auto?"checked":"")+'></label>'+
   '<label class="row">Переводить на<select id="trTarget">'+langOpts+'</select></label>'+
   '<label class="row">Язык страницы<select id="trSource">'+srcOpts+'</select></label>'+
   '<label class="row">Режим<select id="trMode"><option value="replace" '+(t.mode!=="bilingual"?"selected":"")+'>Замена текста</option><option value="bilingual" '+(t.mode==="bilingual"?"selected":"")+'>Двуязычный (рядом)</option></select></label>'+
  '</div>'+
  '<h3>Никогда не переводить языки</h3><div class="chipGrid">'+neverChips+'</div>'+
  '<h3>Всегда переводить сайты</h3>'+
  '<div class="inlineAdd"><input id="trAlwaysInput" class="field" placeholder="example.com" value="'+esc(curHost)+'"><button class="secondary" data-feat="trAddAlways">+</button></div>'+
  '<div class="chipGrid">'+(siteChips(t.alwaysSites,"always")||'<span class="muted">Список пуст</span>')+'</div>'+
  '<h3>Никогда не переводить сайты</h3>'+
  '<div class="inlineAdd"><input id="trNeverInput" class="field" placeholder="example.com" value="'+esc(curHost)+'"><button class="secondary" data-feat="trAddNever">+</button></div>'+
  '<div class="chipGrid">'+(siteChips(t.neverSites,"never")||'<span class="muted">Список пуст</span>')+'</div>';

 const pushCfg=()=>{
  translateState={
   ...translateState,
   enabled:!!$("#trEnabled")?.checked,
   auto:!!$("#trAuto")?.checked,
   target:$("#trTarget")?.value||"ru",
   source:$("#trSource")?.value||"auto",
   mode:$("#trMode")?.value||"replace"
  };
  send("translateConfig",translateState);
 };
 ["#trEnabled","#trAuto","#trTarget","#trSource","#trMode"].forEach(s=>{
  const el=$(s);if(el)el.onchange=pushCfg;
 });
}

function renderWipeDb(){
 const btnLabel=wipeStep===0?"Я понимаю, удалить навсегда":"Подтвердить полное удаление базы данных";
 content.innerHTML=
  '<div class="wipeHero">'+icon("trash")+'<strong>Полное удаление базы данных</strong><small>Сброс Luma Browser до заводского состояния</small></div>'+
  '<p>Будут безвозвратно удалены все данные браузера на этом компьютере:</p>'+
  '<ul class="wipeList">'+
   '<li>Все открытые вкладки, папки и закрытые вкладки</li>'+
   '<li>Сохранённые пароли и аккаунты (<b>vault.bin</b>)</li>'+
   '<li>Все cookie, кэш и данные сайтов WebView2</li>'+
   '<li>История посещений, закладки, автозаполнение и загрузки</li>'+
   '<li>Пользовательские фильтры AdBlock Pro и статистика</li>'+
   '<li>Установленные расширения и локальные обои</li>'+
   '<li>Настройки интерфейса (<b>browser.json</b> и <b>localStorage</b>)</li>'+
  '</ul>'+
  '<button class="dangerBtn" data-feat="wipeConfirm">'+btnLabel+'</button>'+
  '<button class="secondary" data-go="settings">Отмена</button>';
}

function featuresClick(d){
 if(d.go==="toggleVerticalTabs"){
  p.verticalTabs=!(p.verticalTabs!==false);
  applyLayoutPrefs();slideLayout();save();redraw();
  if(panel==="tray")renderTray();
  return true;
 }
 if(d.go==="toggleVtabsCollapse"){
  p.vtabsCollapsed=!p.vtabsCollapsed;
  applyLayoutPrefs();slideLayout();save();
  return true;
 }
 if(d.go==="vtabsSearch"){
  vtabsSearchOpen=!vtabsSearchOpen;
  const box=$("#vtabsSearchBox");
  if(box){
   box.hidden=!vtabsSearchOpen;
   if(vtabsSearchOpen)$("#vtabsFilter")?.focus();
   else{vtabsQuery="";const inp=$("#vtabsFilter");if(inp)inp.value="";renderVerticalTabs()}
  }
  return true;
 }
 if(d.go==="vtabsSearchClear"){
  vtabsQuery="";
  const inp=$("#vtabsFilter");if(inp){inp.value="";inp.focus()}
  renderVerticalTabs();
  return true;
 }
 if(d.traypin!=null){const item=p.pins[+d.traypin];if(item)goPinned(item);return true}
 if(d.gcolor){newGroupColor=d.gcolor;$$(".colorDot").forEach(el=>el.classList.toggle("active",el.dataset.gcolor===newGroupColor));return true}
 if(d.grecolor){send("groupUpdate",{id:d.grecolor,color:d.col});return true}
 if(d.gnew!=null){send("new",d.gnew);show("");return true}
 if(d.gtoggle!=null){send("groupToggle",d.gtoggle);return true}
 if(d.gaddcur!=null){if(tab.id)send("tabGroup",{tabId:tab.id,groupId:d.gaddcur});return true}
 if(d.gungroup!=null){send("groupDelete",{id:d.gungroup,closeTabs:false});return true}
 if(d.gclose!=null){send("groupDelete",{id:d.gclose,closeTabs:true});return true}
 if(d.tgroup!=null){send("tabGroup",{tabId:+d.tid,groupId:d.tgroup});show("");return true}
 if(d.tnewgroup!=null){send("groupCreate",{name:"Новая папка",color:groupPalette[(tabGroups.length)%groupPalette.length],tabId:+d.tnewgroup});show("groups");return true}
 if(d.tact){
  const tid=+d.tid;
  if(d.tact==="select")send("select",tid);
  else if(d.tact==="duplicate")send("duplicate",tid);
  else if(d.tact==="movePrev")send("moveStep",{tabId:tid,delta:-1,sameGroup:p.verticalTabs!==false});
  else if(d.tact==="moveNext")send("moveStep",{tabId:tid,delta:1,sameGroup:p.verticalTabs!==false});
  else if(d.tact==="mute")send("mute",tid);
  else if(d.tact==="close")send("close",tid);
  else if(d.tact==="translate"){if(tid!==state.id)send("select",tid);send("translatePage")}
  show("");return true;
 }
 if(d.exttoggle){send("extensionToggle",d.exttoggle);return true}
 if(d.extdel){send("extensionRemove",d.extdel);return true}
 if(d.extstore){send("newUrl",d.extstore);show("");return true}
 if(d.ckdelName!=null){send("cookieDelete",{name:d.ckdelName,domain:d.ckdelDom,path:d.ckdelPath});return true}
 if(d.ckdeldom!=null){send("cookieDeleteDomain",d.ckdeldom);return true}
 if(d.trneverlang){
  const code=d.trneverlang,list=[...(translateState.neverLanguages||[])];
  const i=list.indexOf(code);if(i>=0)list.splice(i,1);else list.push(code);
  translateState={...translateState,neverLanguages:list};
  send("translateConfig",translateState);renderTranslate();return true;
 }
 if(d.trdelsite){
  const key=d.trdelsite==="always"?"alwaysSites":"neverSites";
  translateState={...translateState,[key]:(translateState[key]||[]).filter(s=>s!==d.site)};
  send("translateConfig",translateState);renderTranslate();return true;
 }
 if(d.feat){
  switch(d.feat){
   case "createGroup":{
    const name=$("#newGroupName")?.value.trim()||"Папка";
    const addCur=$("#newGroupCur")?.checked;
    send("groupCreate",{name,color:newGroupColor,tabId:addCur&&tab.id?tab.id:null});
    if($("#newGroupName"))$("#newGroupName").value="";
    return true;
   }
   case "extFolder":send("extensionPickFolder");return true;
   case "extArchive":send("extensionPickArchive");return true;
   case "ckRefresh":send("cookiesList");return true;
   case "ckToggleAll":showAllDomains=!showAllDomains;renderCookies();return true;
   case "ckDeleteAll":
    if(!cookieAllConfirm){cookieAllConfirm=true;renderCookies();return true}
    cookieAllConfirm=false;send("cookieDeleteAll");return true;
   case "trPage":send("translatePage");return true;
   case "trRestore":send("translateRestore");return true;
   case "trSel":send("translateSelection");return true;
   case "trAddAlways":{
    const v=($("#trAlwaysInput")?.value||"").trim().toLowerCase().replace(/^https?:\/\//,"").split("/")[0].replace(/^www\./,"");
    if(!v)return true;
    const list=[...new Set([...(translateState.alwaysSites||[]),v])];
    translateState={...translateState,alwaysSites:list};
    send("translateConfig",translateState);renderTranslate();return true;
   }
   case "trAddNever":{
    const v=($("#trNeverInput")?.value||"").trim().toLowerCase().replace(/^https?:\/\//,"").split("/")[0].replace(/^www\./,"");
    if(!v)return true;
    const list=[...new Set([...(translateState.neverSites||[]),v])];
    translateState={...translateState,neverSites:list};
    send("translateConfig",translateState);renderTranslate();return true;
   }
   case "wipeConfirm":
    if(wipeStep===0){wipeStep=1;renderWipeDb();return true}
    wipeStep=0;show("");send("wipeDatabase");return true;
  }
 }
 return false;
}

const vtabsFilterEl=$("#vtabsFilter");
if(vtabsFilterEl)vtabsFilterEl.oninput=()=>{vtabsQuery=vtabsFilterEl.value;renderVerticalTabs()};
