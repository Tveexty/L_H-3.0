"use strict";
const zones={"Europe/Moscow":"Москва","Asia/Tokyo":"Токио","America/New_York":"Нью-Йорк","Europe/London":"Лондон","Asia/Dubai":"Дубай","Asia/Almaty":"Алматы","Asia/Yekaterinburg":"Екатеринбург","Asia/Shanghai":"Шанхай","America/Los_Angeles":"Лос-Анджелес","Europe/Chisinau":"Кишинёв"};
const widgetTypes={
 time:"Часы",
 focus:"Фокус",
 stopwatch:"Секундомер",
 week:"Неделя",
 dayprogress:"Прогресс дня",
 checklist:"Задачи",
 memo:"Заметка",
 countdown:"Отсчёт",
 stats:"Сводка Luma"
};
const widgets=widgetTypes;
const widgetSurfaces={glass:"Стекло",neon:"Неон",pill:"Капсула",minimal:"Минимал",solid:"Монолит"};
const skins={theme:"Тема",ice:"Лёд",amber:"Янтарь",mint:"Мята",lilac:"Сирень",crimson:"Рубин",gold:"Золото",mono:"Моно"};
const MAX_WIDGETS=6;
const focusState=new Map();
const swState=new Map();
let selectedWidgetId="";

function ensureWidgets(){
 if(!Array.isArray(p.widgets)||!p.widgets.length){
  p.widgets=[{
   id:"w1",
   type:p.widget||"time",
   style:p.clockType||"glass",
   skin:p.clockSkin||"theme",
   surface:p.widgetSurface||"glass",
   zone:p.zone||"Europe/Moscow",
   focusMinutes:p.focusMinutes||25,
   note:p.note||"",
   title:"Новый год 2027",
   targetDate:"2027-01-01",
   items:[{text:"Проверить почту",done:false}]
  }];
 }
 if(!selectedWidgetId||!p.widgets.some(w=>w.id===selectedWidgetId))selectedWidgetId=p.widgets[0].id;
 return p.widgets;
}
function activeWidget(){
 const list=ensureWidgets();
 return list.find(w=>w.id===selectedWidgetId)||list[0];
}
function newWidgetConfig(type){
 return {
  id:"w"+Date.now().toString(36)+Math.random().toString(36).slice(2,5),
  type,
  style:type==="time"?"ring":"glass",
  skin:"theme",
  surface:p.widgetSurface||"glass",
  zone:"Europe/Moscow",
  focusMinutes:25,
  note:"",
  title:"Новый год 2027",
  targetDate:"2027-01-01",
  items:[{text:"Добавить задачу",done:false}]
 };
}
function focusInfo(w){
 if(!focusState.has(w.id))focusState.set(w.id,{end:0,remaining:null});
 return focusState.get(w.id);
}
function focusSeconds(w){
 const st=focusInfo(w),mins=Math.max(1,Number(w.focusMinutes)||25);
 return st.end?Math.max(0,Math.ceil((st.end-Date.now())/1000)):st.remaining??mins*60;
}
function focusText(w){
 const s=focusSeconds(w);
 return two(Math.floor(s/60))+":"+two(s%60);
}
function focusAction(w,cmd){
 const st=focusInfo(w),left=focusSeconds(w),mins=Math.max(1,Number(w.focusMinutes)||25);
 if(cmd==="reset"){st.end=0;st.remaining=null}
 else if(st.end){st.remaining=left;st.end=0}
 else{st.end=Date.now()+(left||mins*60)*1000;st.remaining=null}
 clock(true);
 if(panel==="theme"&&section==="clock")renderStyle();
}
function swInfo(w){
 if(!swState.has(w.id))swState.set(w.id,{start:0,elapsed:0});
 return swState.get(w.id);
}
function swMs(w){
 const st=swInfo(w);
 return st.elapsed+(st.start?Date.now()-st.start:0);
}
function swText(w,tenths=true){
 const ms=swMs(w),tot=Math.floor(ms/1000),d=Math.floor((ms%1000)/100);
 const h=Math.floor(tot/3600),m=Math.floor((tot%3600)/60),s=tot%60;
 return (h?two(h)+":":"")+two(m)+":"+two(s)+(tenths?"."+d:"");
}
function swAction(w,cmd){
 const st=swInfo(w);
 if(cmd==="reset"){st.start=0;st.elapsed=0}
 else if(st.start){st.elapsed+=Date.now()-st.start;st.start=0}
 else st.start=Date.now();
 clock(true);
 if(panel==="theme"&&section==="clock")renderStyle();
}
function weekCard(d){
 const monday=new Date(d);monday.setDate(d.getDate()-(d.getDay()+6)%7);
 const days=["Пн","Вт","Ср","Чт","Пт","Сб","Вс"].map((n,i)=>{
  const day=new Date(monday);day.setDate(monday.getDate()+i);
  return '<div class="'+(day.toDateString()===d.toDateString()?"today":"")+'"><small>'+n+'</small><b>'+day.getDate()+'</b></div>';
 }).join("");
 return '<div class="watch week">'+days+'</div>';
}
function dayProgressCard(d){
 const secNow=d.getHours()*3600+d.getMinutes()*60+d.getSeconds();
 const dayPct=Math.min(100,Math.max(0,secNow/86400*100));
 const start=new Date(d.getFullYear(),0,1);
 const end=new Date(d.getFullYear()+1,0,1);
 const yearPct=Math.min(100,Math.max(0,(d-start)/(end-start)*100));
 const leftH=Math.floor((86400-secNow)/3600),leftM=Math.floor(((86400-secNow)%3600)/60);
 return '<div class="watch dayProg">'+
  '<div class="dpRow"><small>День</small><b>'+Math.round(dayPct)+'%</b></div>'+
  '<div class="dpBar"><i style="width:'+dayPct.toFixed(1)+'%"></i></div>'+
  '<div class="dpRow"><small>Год '+d.getFullYear()+'</small><b>'+Math.round(yearPct)+'%</b></div>'+
  '<div class="dpBar"><i style="width:'+yearPct.toFixed(1)+'%"></i></div>'+
  '<span class="dpSub">Осталось сегодня: '+leftH+' ч '+two(leftM)+' м</span>'+
 '</div>';
}
function countdownCard(w,d){
 const label=(w.title||"Событие").slice(0,28);
 const raw=/^\d{4}-\d{2}-\d{2}$/.test(w.targetDate||"")?w.targetDate:"2027-01-01";
 const target=new Date(raw+"T00:00:00");
 const diff=target-d;
 if(diff<=0){
  return '<div class="watch countdown"><span class="cdTag">'+esc(label)+'</span><strong>Наступило!</strong><small>'+raw+'</small></div>';
 }
 const days=Math.floor(diff/86400000);
 const hours=Math.floor((diff%86400000)/3600000);
 const mins=Math.floor((diff%3600000)/60000);
 return '<div class="watch countdown"><span class="cdTag">'+esc(label)+'</span>'+
  '<div class="cdVals"><b>'+days+'<small>д</small></b><b>'+two(hours)+'<small>ч</small></b><b>'+two(mins)+'<small>м</small></b></div></div>';
}
function checklistCard(w){
 const items=Array.isArray(w.items)?w.items.slice(0,5):[];
 const doneCount=items.filter(x=>x.done).length;
 if(!items.length)return '<div class="watch checklist"><span class="clHead">Задачи</span><small class="muted">Добавьте пункты в панели</small></div>';
 return '<div class="watch checklist"><div class="clHead"><span>Задачи</span><b>'+doneCount+'/'+items.length+'</b></div>'+
  items.map((it,idx)=>
   '<button type="button" class="clRow'+(it.done?" done":"")+'" data-wact="check" data-wid="'+esc(w.id)+'" data-idx="'+idx+'">'+
   '<i>'+(it.done?icon("check"):"")+'</i><span class="trim">'+esc(it.text||"Задача")+'</span></button>'
  ).join("")+'</div>';
}
function statsCard(){
 const tabsCount=(state.tabs||[]).length;
 const grpCount=(typeof tabGroups!=="undefined"&&Array.isArray(tabGroups)?tabGroups.length:0);
 const blocked=(shieldState&&typeof shieldState.totalBlocked==="number")?shieldState.totalBlocked:(state.totalBlocked||0);
 return '<div class="watch statsCard">'+
  '<div><b>'+tabsCount+'</b><small>Вкладок</small></div>'+
  '<div><b>'+grpCount+'</b><small>Папок</small></div>'+
  '<div><b>'+blocked+'</b><small>Блок.</small></div>'+
 '</div>';
}
function singleWidgetMarkup(w,d,preview=false){
 switch(w.type){
  case "week":return weekCard(d);
  case "dayprogress":return dayProgressCard(d);
  case "countdown":return countdownCard(w,d);
  case "checklist":return checklistCard(w);
  case "stats":return statsCard();
  case "memo":return '<div class="watch memo">'+icon("edit")+'<div>'+esc(w.note||"Записать мысль…")+'</div></div>';
  case "focus":{
   const st=focusInfo(w),mins=Math.max(1,Number(w.focusMinutes)||25),left=focusSeconds(w);
   const pct=Math.min(100,Math.max(0,100*left/(mins*60)));
   const lbl=st.end?"Фокус":st.remaining===0?"Перерыв":st.remaining!=null?"Пауза":"Таймер";
   return '<div class="watch focusCard">'+
    '<button type="button" class="wRingBtn" data-wact="focusToggle" data-wid="'+esc(w.id)+'" style="--pct:'+pct.toFixed(1)+'%" title="'+(st.end?"Пауза":"Старт")+'">'+icon(st.end?"pause":"play")+'</button>'+
    '<div><small>'+lbl+'</small><time>'+focusText(w)+'</time></div>'+
    (preview?"":'<button type="button" class="wMiniBtn" data-wact="focusReset" data-wid="'+esc(w.id)+'" title="Сбросить">'+icon("refresh")+'</button>')+
   '</div>';
  }
  case "stopwatch":{
   const st=swInfo(w);
   return '<div class="watch swCard">'+
    '<button type="button" class="wCircleBtn" data-wact="swToggle" data-wid="'+esc(w.id)+'" title="'+(st.start?"Пауза":"Старт")+'">'+icon(st.start?"pause":"play")+'</button>'+
    '<div><small>'+(st.start?"Идёт":"Секундомер")+'</small><time>'+swText(w,!preview)+'</time></div>'+
    (preview?"":'<button type="button" class="wMiniBtn" data-wact="swReset" data-wid="'+esc(w.id)+'" title="Сбросить">'+icon("refresh")+'</button>')+
   '</div>';
  }
  default:return clockMarkup(w.style||"glass",d,preview,w);
 }
}
function animateDigits(node){
 if(!node||!animateUI()||p.clockAnim==="off")return;
 const first=p.clockAnim==="roll"?{transform:"perspective(100px) rotateX(-75deg)",opacity:.4}:
  p.clockAnim==="pulse"?{transform:"scale(.86)",opacity:.64}:{transform:"translateY(5px)",opacity:.2};
 node.animate([first,{transform:"none",opacity:1}],{duration:220,easing:"ease-out"});
}
function renderWidgetDock(force=false){
 const dock=$("#widgetDock");if(!dock)return;
 const list=ensureWidgets();
 dock.hidden=!p.clock;
 dock.style.setProperty("--alpha",(p.clockAlpha??52)/100);
 dock.style.setProperty("--scale",(p.clockSize??100)/100);
 if(!p.clock||tab.url)return;
 const d=new Date();
 const blocked=(shieldState&&typeof shieldState.totalBlocked==="number")?shieldState.totalBlocked:(state.totalBlocked||0);
 const sig=JSON.stringify([
  list.map(w=>[w.id,w.type,w.style,w.skin,w.surface,w.zone,w.focusMinutes,w.note,w.title,w.targetDate,w.items,!!focusInfo(w).end,!!swInfo(w).start]),
  p.clockDate,p.seconds,p.hour12,p.clockSkin,p.widgetSurface,p.clockAnim,
  d.toDateString(),d.getHours(),d.getMinutes(),
  (state.tabs||[]).length,Array.isArray(tabGroups)?tabGroups.length:0,blocked
 ]);
 if(!force&&dock.dataset.sig===sig&&dock.childElementCount===list.length){
  list.forEach(w=>{
   const card=dock.querySelector('.wCard[data-wid="'+w.id+'"]');
   if(!card)return;
   if(w.type==="time"&&p.seconds){
    const sec=card.querySelector("time em");
    if(sec)sec.textContent=":"+two(d.getSeconds());
    const ring=card.querySelector(".ringGauge");
    if(ring)ring.style.setProperty("--ring-pct",(d.getSeconds()/60*100).toFixed(1)+"%");
   }
   if(w.type==="time"&&(w.style==="matrix"||w.style==="stack")){
    const sec=card.querySelector("em");
    if(sec)sec.textContent=":"+two(d.getSeconds());
   }
   if(w.type==="focus"){
    const tm=card.querySelector("time"),rb=card.querySelector(".wRingBtn");
    const left=focusSeconds(w),mins=Math.max(1,Number(w.focusMinutes)||25);
    if(tm)tm.textContent=focusText(w);
    if(rb)rb.style.setProperty("--pct",Math.min(100,100*left/(mins*60)).toFixed(1)+"%");
   }
   if(w.type==="stopwatch"){
    const tm=card.querySelector("time");
    if(tm)tm.textContent=swText(w,true);
   }
  });
  return;
 }
 dock.dataset.sig=sig;
 dock.innerHTML=list.map(w=>
  '<div class="wCard" role="button" tabindex="0" data-wid="'+esc(w.id)+'" data-wskin="'+esc(w.skin||"theme")+'" data-wsurface="'+esc(w.surface||"glass")+'" title="'+esc(widgetTypes[w.type]||"Виджет")+' · Нажмите для настройки">'+
   singleWidgetMarkup(w,d,false)+
  '</div>'
 ).join("");
 if(force)animateDigits(dock.querySelector(".wCard .watch"));
}
function tickFocusTimers(){
 let changed=false;
 for(const w of ensureWidgets()){
  if(w.type!=="focus")continue;
  const st=focusInfo(w);
  if(st.end&&Date.now()>=st.end){
   st.end=0;st.remaining=0;changed=true;
   toast("Время для перерыва");
  }
 }
 return changed;
}
function clock(force=false){
 clearTimeout(clockJob);
 if(document.hidden)return;
 const finished=tickFocusTimers();
 const list=ensureWidgets();
 const w=activeWidget();
 if(panel==="theme"&&section==="clock"){
  const fv=$("#focusValue");if(fv&&w.type==="focus")fv.textContent=focusText(w);
  const sv=$("#swValue");if(sv&&w.type==="stopwatch")sv.textContent=swText(w,true);
 }
 renderWidgetDock(force===true||finished);
 const anySw=list.some(x=>x.type==="stopwatch"&&swInfo(x).start);
 const anyFocus=list.some(x=>x.type==="focus"&&focusInfo(x).end);
 const anySec=list.some(x=>x.type==="time"&&(p.seconds||x.style==="matrix"||x.style==="stack"));
 const anyCd=list.some(x=>x.type==="countdown");
 if(panel==="theme"&&section==="clock"&&((w.type==="stopwatch"&&swInfo(w).start)||(w.type==="focus"&&focusInfo(w).end))){
  const step=w.type==="stopwatch"?100:1000;
  clockJob=setTimeout(clock,step);
  return;
 }
 if(!p.clock||tab.url)return;
 if(anySw)clockJob=setTimeout(clock,100);
 else if(anyFocus||anySec||anyCd)clockJob=setTimeout(clock,1000-Date.now()%1000+12);
 else clockJob=setTimeout(clock,60000-Date.now()%60000+12);
}
document.addEventListener("visibilitychange",()=>clock(true));
function updateClockStyle(){
 const list=ensureWidgets(),w=activeWidget();
 document.body.dataset.skin=w?.skin||p.clockSkin||"theme";
 const sig=JSON.stringify([list,p.clock,p.clockDate,p.seconds,p.hour12,p.clockAnim,p.clockAlpha,p.clockSize]);
 if(sig!==clockSignature){
  clockSignature=sig;
  clock(true);
 }
}
const widgetDockEl=$("#widgetDock");
if(widgetDockEl){
 widgetDockEl.addEventListener("click",e=>{
  const actBtn=e.target.closest("[data-wact]");
  if(actBtn){
   e.stopPropagation();
   const w=ensureWidgets().find(x=>x.id===actBtn.dataset.wid);
   if(!w)return;
   const a=actBtn.dataset.wact;
   if(a==="focusToggle")focusAction(w,"toggle");
   else if(a==="focusReset")focusAction(w,"reset");
   else if(a==="swToggle")swAction(w,"toggle");
   else if(a==="swReset")swAction(w,"reset");
   else if(a==="check"){
    const idx=+actBtn.dataset.idx;
    if(Array.isArray(w.items)&&w.items[idx]){
     w.items[idx].done=!w.items[idx].done;
     save();renderWidgetDock(true);
     if(panel==="theme"&&section==="clock")renderStyle();
    }
   }
   return;
  }
  const card=e.target.closest(".wCard");
  if(card){
   selectedWidgetId=card.dataset.wid;
   section="clock";
   if(panel==="theme")renderStyle();
   else show("theme");
  }
 });
 widgetDockEl.addEventListener("keydown",e=>{
  if(!["Enter"," "].includes(e.key))return;
  const card=e.target.closest(".wCard");
  if(card&&e.target===card){e.preventDefault();card.click()}
 });
}
function clockPanel(){
 const list=ensureWidgets(),w=activeWidget();
 const idx=list.indexOf(w);
 let html='<h3>Активные виджеты ('+list.length+' / '+MAX_WIDGETS+')</h3>'+
  '<div class="activeWidgets">'+
  list.map((item,i)=>
   '<div class="wChip'+(item.id===w.id?" active":"")+'">'+
    '<button type="button" class="wChipSel" data-wsel="'+esc(item.id)+'">'+esc(widgetTypes[item.type]||item.type)+'</button>'+
    (i>0?'<button type="button" class="wChipAct" data-wmove="-1" data-wid="'+esc(item.id)+'" title="Левее">←</button>':"")+
    (i<list.length-1?'<button type="button" class="wChipAct" data-wmove="1" data-wid="'+esc(item.id)+'" title="Правее">→</button>':"")+
    (list.length>1?'<button type="button" class="wChipAct warn" data-wdel="'+esc(item.id)+'" title="Убрать">×</button>':"")+
   '</div>'
  ).join("")+
  '</div>';

 html+='<h3>Добавить виджет</h3><div class="addWidgetGrid">'+
  Object.entries(widgetTypes).map(([type,name])=>
   '<button type="button" data-wadd="'+type+'" '+(list.length>=MAX_WIDGETS?"disabled":"")+'>'+icon("plus")+'<span>'+name+'</span></button>'
  ).join("")+'</div>';

 html+='<h3>Настройка: '+esc(widgetTypes[w.type]||"Виджет")+'</h3>';
 if(w.type==="time"){
  html+='<div class="clocks">'+Object.entries(clockNames).map(([k,name])=>
   '<button type="button" data-wstyle="'+k+'" aria-pressed="'+((w.style||"glass")===k)+'">'+clockMarkup(k,new Date(),true,w)+'<label>'+name+'</label></button>'
  ).join("")+'</div>';
  if((w.style||"glass")==="world"){
   html+='<label class="row">Часовой пояс<select data-wkey="zone">'+Object.entries(zones).map(([v,n])=>'<option value="'+v+'" '+(v===(w.zone||"Europe/Moscow")?"selected":"")+'>'+n+'</option>').join("")+'</select></label>';
  }
 }else if(w.type==="focus"){
  const st=focusInfo(w);
  html+='<div class="focusDemo"><strong id="focusValue">'+focusText(w)+'</strong><div><button type="button" data-wfocus="toggle">'+(st.end?"Пауза":"Старт")+'</button><button type="button" data-wfocus="reset">Сброс</button></div></div>'+
   '<label class="row range">Минуты<input type="range" min="1" max="60" data-wkey="focusMinutes" value="'+(w.focusMinutes||25)+'"><output>'+(w.focusMinutes||25)+'</output></label>';
 }else if(w.type==="stopwatch"){
  const st=swInfo(w);
  html+='<div class="focusDemo"><strong id="swValue">'+swText(w,true)+'</strong><div><button type="button" data-wsw="toggle">'+(st.start?"Пауза":"Старт")+'</button><button type="button" data-wsw="reset">Сброс</button></div></div>';
 }else if(w.type==="week"){
  html+='<div class="weekDemo">'+weekCard(new Date())+'</div>';
 }else if(w.type==="dayprogress"){
  html+='<div class="weekDemo">'+dayProgressCard(new Date())+'</div>';
 }else if(w.type==="stats"){
  html+='<div class="weekDemo">'+statsCard()+'</div><p class="muted">Показывает живое число открытых вкладок, папок и блокировок AdBlock Pro.</p>';
 }else if(w.type==="countdown"){
  html+='<label>Название события<input class="field" maxlength="28" data-wkey="title" value="'+esc(w.title||"Новый год 2027")+'" placeholder="Отпуск, релиз, Новый год…"></label>'+
   '<label>Дата<input class="field" type="date" data-wkey="targetDate" value="'+esc(w.targetDate||"2027-01-01")+'"></label>';
 }else if(w.type==="checklist"){
  const items=Array.isArray(w.items)?w.items:[];
  html+='<div class="clEditor">'+items.map((it,i)=>
   '<div class="clEditRow"><button type="button" data-wchk="'+i+'" aria-pressed="'+!!it.done+'">'+icon(it.done?"check":"plus")+'</button><span class="trim'+(it.done?" done":"")+'">'+esc(it.text)+'</span><button type="button" class="warn" data-wchkdel="'+i+'">×</button></div>'
  ).join("")+'</div>'+
  '<div class="inlineAdd"><input id="wNewTask" class="field" maxlength="48" placeholder="Новая задача…"><button type="button" class="secondary" data-wchkadd="1">+</button></div>';
 }else if(w.type==="memo"){
  html+='<label>Текст заметки<textarea class="field" rows="3" maxlength="160" data-wkey="note" placeholder="До 160 символов">'+esc(w.note||"")+'</textarea></label>';
 }

 html+='<h3>Стиль карточки</h3><div class="surfacePicker">'+
  Object.entries(widgetSurfaces).map(([k,n])=>'<button type="button" data-wsurface="'+k+'" aria-pressed="'+((w.surface||"glass")===k)+'">'+n+'</button>').join("")+
 '</div>';
 html+='<h3>Палитра виджета</h3><div class="skins">'+
  Object.entries(skins).map(([k,n])=>'<button type="button" data-wskin="'+k+'" aria-pressed="'+((w.skin||"theme")===k)+'"><i></i>'+n+'</button>').join("")+
 '</div>';
 html+='<h3>Общие параметры</h3>'+
  select("clockAnim","Анимация",{off:"Без анимации",rise:"Подъём",roll:"Перелистнуть",pulse:"Пульс"})+
  slider("clockSize","Масштаб, %",75,130)+slider("clockAlpha","Фон, %",0,95)+
  toggle("clock","Показывать виджеты");
 if(list.some(x=>x.type==="time"))html+=toggle("clockDate","День недели и дата")+toggle("seconds","Секунды")+toggle("hour12","12-часовой формат");
 return html;
}
function widgetInput(el){
 const k=el.dataset.wkey;if(!k)return false;
 const w=activeWidget();if(!w)return true;
 w[k]=el.type==="range"?Number(el.value):el.value;
 if(el.type==="range")el.nextElementSibling.textContent=el.value;
 p.clock=true;updateClockStyle();renderWidgetDock(true);
 if(el.type!=="range")save();
 return true;
}
function widgetClick(d){
 const list=ensureWidgets(),w=activeWidget();
 if(d.wadd){
  if(list.length>=MAX_WIDGETS){toast("Максимум "+MAX_WIDGETS+" виджетов");return true}
  const nw=newWidgetConfig(d.wadd);
  list.push(nw);selectedWidgetId=nw.id;p.clock=true;
  updateClockStyle();renderWidgetDock(true);save();renderStyle();return true;
 }
 if(d.wsel){selectedWidgetId=d.wsel;renderStyle();return true}
 if(d.wdel){
  if(list.length<=1)return true;
  const i=list.findIndex(x=>x.id===d.wdel);
  if(i>=0){list.splice(i,1);selectedWidgetId=list[Math.max(0,i-1)].id}
  updateClockStyle();renderWidgetDock(true);save();renderStyle();return true;
 }
 if(d.wmove){
  const i=list.findIndex(x=>x.id===d.wid),j=i+Number(d.wmove);
  if(i>=0&&j>=0&&j<list.length){const [item]=list.splice(i,1);list.splice(j,0,item)}
  renderWidgetDock(true);save();renderStyle();return true;
 }
 if(d.wstyle){w.style=d.wstyle;p.clockType=d.wstyle;updateClockStyle();renderWidgetDock(true);save();renderStyle();return true}
 if(d.wsurface){w.surface=d.wsurface;p.widgetSurface=d.wsurface;renderWidgetDock(true);save();renderStyle();return true}
 if(d.wskin){w.skin=d.wskin;p.clockSkin=d.wskin;renderWidgetDock(true);save();renderStyle();return true}
 if(d.wfocus){focusAction(w,d.wfocus);return true}
 if(d.wsw){swAction(w,d.wsw);return true}
 if(d.wchkadd){
  const val=($("#wNewTask")?.value||"").trim();
  if(!val)return true;
  if(!Array.isArray(w.items))w.items=[];
  if(w.items.length>=5){toast("До 5 задач в виджете");return true}
  w.items.push({text:val.slice(0,48),done:false});
  renderWidgetDock(true);save();renderStyle();return true;
 }
 if(d.wchk!=null){
  const i=Number(d.wchk);
  if(Array.isArray(w.items)&&w.items[i])w.items[i].done=!w.items[i].done;
  renderWidgetDock(true);save();renderStyle();return true;
 }
 if(d.wchkdel!=null){
  const i=Number(d.wchkdel);
  if(Array.isArray(w.items))w.items.splice(i,1);
  renderWidgetDock(true);save();renderStyle();return true;
 }
 if(d.focus){focusAction(w,d.focus);return true}
 if(d.widget){w.type=d.widget;p.widget=d.widget}
 else if(d.clocktype){w.type="time";w.style=d.clocktype;p.widget="time";p.clockType=d.clocktype}
 else if(d.skin){w.skin=d.skin;p.clockSkin=d.skin}
 else return false;
 p.clock=true;updateClockStyle();renderWidgetDock(true);save();renderStyle();return true;
}
