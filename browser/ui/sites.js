"use strict";
Object.assign(paths,{
 guard:"M12 2 21 5V11C21 17 16 21 12 22 8 21 3 17 3 11V5ZM8 12 11 15 16 9",
 unguard:"M12 2 21 5V11C21 17 16 21 12 22 8 21 3 17 3 11V5ZM8 12H16",
 pin:"M8 3H16L15 9 19 13V15H5V13L9 9ZM12 15V22"
});
Object.assign(titles,{pin:"Сайт на панели",shield:"Блокировка рекламы"});
let editingPin=-1,shieldState=null;
const imageCache=new Map();
try{
 for(const [key,data] of JSON.parse(localStorage.getItem("favicons")||"[]"))
  if(typeof data==="string"&&/^[a-zA-Z0-9+/]+=*$/.test(data))imageCache.set(key,data);
}catch{}
function rememberIcon(url,data){
 const key=host(url);
 if(!key||data.length>24576||imageCache.get(key)===data)return;
 const pinned=p.pins.some(t=>host(t.url)===key);
 const tile=p.tiles.some(t=>host(t.url)===key);
 if(!pinned&&!tile&&!p.bookmarks.some(t=>host(t.url)===key))return;
 imageCache.delete(key);imageCache.set(key,data);
 while(imageCache.size>100)imageCache.delete(imageCache.keys().next().value);
 try{localStorage.setItem("favicons",JSON.stringify([...imageCache]))}catch{}
 if(pinned)pins();
 if(tile)tiles();
 if(panel==="bookmarks")entries();
}
function rememberCurrent(){
 const src=icons.get(tab.id)?.match(/base64,([A-Za-z0-9+/=]+)"/);
 if(src)rememberIcon(tab.url,src[1]);
}
function siteGlyph(item){
 const name=host(item.url),png=imageCache.get(name);
 if(png)return '<img alt="" src="data:image/png;base64,'+png+'">';
 const preset=defaults.tiles.find(t=>host(t.url).replace(/^www\./,"")===name.replace(/^www\./,""));
 if(preset)return brand(preset.title);
 const color=[...name].reduce((a,c)=>(a*31+c.charCodeAt(0))%360,186);
 return '<b class="mono" style="--h:'+color+'">'+esc((name.replace(/^www\./,"")[0]||"?").toUpperCase())+'</b>';
}
function goPinned(item){
 const same=state.tabs.find(t=>t.url===item.url);
 show("");
 if(same)send("select",same.id);
 else send("newUrl",item.url);
}
function markPins(){
 for(const b of $$("#pins button"))b.classList.toggle("here",p.pins[b.dataset.index]?.url===tab.url);
}
function pins(){
 const slot=$("#pins");slot.replaceChildren();
 p.pins.forEach((item,i)=>{
  const button=document.createElement("button");
  button.dataset.index=i;button.draggable=true;
  button.innerHTML=siteGlyph(item);
  button.title=item.title+"\n"+item.url+"\nПКМ — изменить · Перетащите для сортировки";
  button.setAttribute("aria-label",item.title);
  button.onclick=()=>goPinned(item);
  button.onauxclick=e=>{if(e.button===1)send("newUrl",item.url)};
  button.oncontextmenu=e=>{e.preventDefault();editPin(i)};
  button.ondragstart=e=>{e.dataTransfer.setData("application/x-luma-site",String(i));e.dataTransfer.effectAllowed="move"};
  button.ondragover=e=>{if(e.dataTransfer.types.includes("application/x-luma-site")){e.preventDefault();button.classList.add("drop")}};
  button.ondragleave=()=>button.classList.remove("drop");
  button.ondragend=()=>$$(".drop").forEach(n=>n.classList.remove("drop"));
  button.ondrop=e=>{
   e.preventDefault();button.classList.remove("drop");
   const from=e.dataTransfer.getData("application/x-luma-site");
   if(!/^\d+$/.test(from)||!p.pins[+from]||+from===i)return;
   p.pins.splice(i,0,p.pins.splice(+from,1)[0]);pins();save();
  };
  slot.append(button);
 });
 markPins();
 refreshEdges();
}
function editPin(i){
 editingPin=i;
 if(panel==="pin")renderPin();else show("pin");
 const field=$("#pinUrl");
 field.focus();field.select();
}
function renderPin(){
 const item=p.pins[editingPin]||tab;
 $("h2").textContent=editingPin<0?"Добавить сайт":"Изменить сайт";
 content.innerHTML='<div class="pinPreview"></div><label>Адрес<input id="pinUrl" class="field" placeholder="example.com" maxlength="4096" value="'+esc(item.url||"")+'"></label><label>Название<input id="pinTitle" class="field" placeholder="Название сайта" maxlength="60" value="'+esc((item.title||"").slice(0,60))+'"></label>'+
 '<button data-go="savePin" class="primary">'+(editingPin<0?"Закрепить на панели":"Сохранить")+'</button>'+
 (editingPin<0?'<p class="muted">Перетаскивайте значки для сортировки. Правый клик открывает настройки сайта.</p>':'<button data-go="deletePin" class="secondary warn">Убрать с панели</button>')+
 (p.bookmarks.length&&editingPin<0?'<h3>Из закладок</h3><div class="markGrid">'+p.bookmarks.map((m,i)=>'<button data-pinpick="'+i+'" title="'+esc(m.title)+'">'+siteGlyph(m)+'</button>').join("")+'</div>':"");
 const preview=()=>{
  const url=urlOf($("#pinUrl").value,true);
  $(".pinPreview").innerHTML=(url?siteGlyph({url}):icon("pin"))+'<span class="trim">'+esc(host(url)||"Новый сайт")+'</span>';
 };
 let autoTitle=editingPin<0;
 $("#pinTitle").oninput=()=>autoTitle=false;
 $("#pinUrl").oninput=()=>{if(autoTitle)$("#pinTitle").value="";preview()};
 $("#pinUrl").preview=preview;preview();
}
function appendPin(item,index=-1){
 if(p.pins.some((t,i)=>i!==index&&t.url===item.url)){toast("Сайт уже на панели");return}
 if(index<0&&p.pins.length>=40){toast("На панели уже 40 сайтов");return}
 if(index<0)p.pins.push({...item});else p.pins[index]={...item};
 p.sidebar=true;appearance();rememberCurrent();pins();save();show("");
 $("#pins").children[index<0?p.pins.length-1:index]?.scrollIntoView({block:"nearest"});
}
function savePin(){
 const raw=$("#pinUrl").value.trim();
 const url=urlOf(raw,true);
 if(!url||!host(url)||(/^[a-z][\w+.-]*:\/\//i.test(raw)&&!/^https?:\/\//i.test(raw))){toast("Проверьте адрес сайта");return}
 appendPin({url,title:$("#pinTitle").value.trim().slice(0,60)||host(url)},editingPin);
}
function bookmarkGrid(needle){
 const list=p.bookmarks.map((m,i)=>({m,i})).filter(({m})=>(m.title+" "+m.url).toLowerCase().includes(needle));
 const root=$("#entries");
 root.innerHTML=list.length?'<div class="markGrid">'+list.slice(0,visibleRows).map(({m,i})=>'<button data-entry="'+i+'" title="'+esc(m.title+"\n"+m.url+"\nПКМ — действия")+'" aria-label="'+esc(m.title)+'">'+siteGlyph(m)+'</button>').join("")+'</div>'+
 (list.length>visibleRows?'<button data-more="1" class="secondary">Показать ещё</button>':'')+'<div id="markTools"></div>':
 '<div class="empty">'+icon("star")+'<strong>'+(needle?"Ничего не найдено":"Пока нет закладок")+'</strong><p>'+(needle?"Попробуйте другой запрос":"Добавьте страницу в закладки через Ctrl+D")+'</p></div>';
 for(const b of root.querySelectorAll("button[data-entry]")){
  const i=+b.dataset.entry;
  b.onauxclick=e=>{if(e.button===1)send("newUrl",p.bookmarks[i].url)};
  b.oncontextmenu=e=>{
   e.preventDefault();
   const item=p.bookmarks[i];
   $$(".markGrid button").forEach(x=>x.classList.toggle("active",x===b));
   $("#markTools").innerHTML='<div class="group"><div class="trim">'+esc(item.title)+'</div><button data-open="'+i+'" class="row">'+icon("arrow")+'Открыть в новой вкладке</button><button data-pinmark="'+i+'" class="row">'+icon("pin")+'На боковую панель</button><button data-remove="'+i+'" class="row warn">'+icon("x")+'Убрать из закладок</button></div>';
   $("#markTools").scrollIntoView({block:"nearest"});
  };
 }
}
function allowedHere(){
 const h=host(tab.url);
 return shieldState?.exceptions.find(s=>s===h||h.endsWith("."+s));
}
function updateShield(){
 if(!shieldState)return;
 const b=$("#shield"),on=shieldState.enabled&&!shieldState.error&&!allowedHere();
 const count=Number(tab.blocked||shieldState.siteBlocked||0);
 const label=shieldState.error?"AdBlock Pro недоступен":on?("AdBlock Pro включён"+(count?" · заблокировано "+count:"")):"AdBlock Pro выключен";
 const badge=(on&&count>0)?'<span class="shieldBadge">'+(count>99?"99+":count)+'</span>':"";
 const key=label+"|"+count+"|"+on;
 if(b.key!==key){
  b.key=key;
  b.title=label;b.innerHTML=icon(on?"guard":"unguard")+badge;
  b.classList.toggle("on",on);
 }
}
function renderShield(){
 const s=shieldState;if(!s)return;
 const domain=host(tab.url),exception=allowedHere(),on=s.enabled&&!exception&&!s.error;
 const sw=(action,label,checked,disabled=false)=>'<button class="row shieldToggle" data-shield="'+action+'" '+(s.installing||disabled?"disabled":"")+' role="switch" aria-checked="'+checked+'">'+label+'<i></i></button>';
 const excChips=(s.exceptions||[]).map(d=>'<span class="domainChip">'+esc(d)+'<button type="button" data-shield-rmsite="'+esc(d)+'" title="Убрать из исключений">×</button></span>').join("");
 const customChips=(s.customDomains||[]).map(d=>'<span class="domainChip">'+esc(d)+'<button type="button" data-shield-rmdom="'+esc(d)+'" title="Удалить домен">×</button></span>').join("");
 const selCount=(s.customSelectors||[]).length;
 content.innerHTML='<div class="shieldHero">'+icon(on?"guard":"unguard")+'<strong>'+(s.installing?"Применяем правила…":s.error?"Ошибка фильтра":on?"AdBlock Pro активен":exception&&s.enabled?"Сайт в исключениях":"Защита выключена")+'</strong><small>Сетевые правила, трекеры, cookie-баннеры и выбор элементов</small></div>'+
 '<div class="numbers"><div><strong>'+Number(tab.blocked||s.siteBlocked||0).toLocaleString("ru")+'</strong>на этом сайте</div><div><strong>'+Number(s.totalBlocked||0).toLocaleString("ru")+'</strong>всего</div></div>'+
 '<div class="group">'+
  sw("global","Блокировать рекламу",s.enabled)+
  sw("trackers","Блокировать трекеры",s.trackers!==false,!s.enabled)+
  sw("annoyances","Скрывать cookie-баннеры",s.annoyances!==false,!s.enabled)+
  sw("popups","Блокировать всплывающие окна",s.popups!==false)+
  (domain&&s.enabled&&!domain.includes(":")&&!/^[\d.]+$/.test(domain)?sw("site",'<span class="trim">Защита на '+esc(exception||domain)+'</span>',!exception):"")+
 '</div>'+
 (domain?'<button class="secondary shieldZapper'+(s.zapper?" active":"")+'" data-shield="startZapper">'+icon("target")+(s.zapper?"Отменить выбор элемента":"Скрыть элемент на странице (Zapper)")+'</button>':"")+
 (selCount>0?'<div class="group"><div class="row"><span class="trim">Скрыто элементов на сайте: <b>'+selCount+'</b></span><button class="small warn" data-shield="clearCustomSelectors" title="Очистить скрытия">'+icon("trash")+'</button></div></div>':"")+
 (s.error?'<p class="warn">'+esc(s.error)+'</p><button class="secondary" data-shield="retry">Повторить</button>':"")+
 (domain?'<button class="secondary" data-go="reload">Обновить страницу</button>':"")+
 '<h3>Свои заблокированные домены</h3>'+
 '<div class="inlineAdd"><input id="shieldDomInput" class="field" placeholder="ads.example.com"><button class="secondary" data-shield-add="1">+</button></div>'+
 '<div class="chipGrid">'+(customChips||'<span class="muted">Пользовательские домены не добавлены</span>')+'</div>'+
 '<h3>Исключения (белый список)</h3>'+
 '<div class="chipGrid">'+(excChips||'<span class="muted">Нет исключений</span>')+'</div>'+
 (s.exceptions?.length?'<button data-shield="reset" class="secondary">Очистить все исключения</button>':"")+
 '<h3>Базы фильтров</h3><div class="numbers"><div><strong>'+s.listInfo.domains.toLocaleString("ru")+'</strong>доменов</div><div><strong>'+s.listInfo.rules.toLocaleString("ru")+'</strong>правил</div></div>'+
 '<p class="muted">EasyList, RU AdList и встроенный список трекеров · локальная фильтрация без отправки истории.</p>'+
 '<button class="secondary" data-shield="resetStats">Сбросить статистику блокировок</button>';
}
function refreshMemoryControls(){
 const box=$("#memoryControls");if(!box)return;
 const markup=select("limit","В памяти",{0:"Без выгрузки",2:"2 страницы",4:"4 страницы",8:"8 страниц",12:"12 страниц"})+
 '<p class="muted">'+(!p.sleep?"Сон и выгрузка отключены.":p.limit?"После минуты в фоне старые вкладки сверх лимита могут выгружаться. Через 15 минут выгружаются и остальные неактивные страницы. При возврате сайт загрузится заново.":"Сон сохраняет страницу в памяти.")+'</p>'+
 (tab.url?'<button class="secondary" data-go="keep">'+(tab.keep?"Разрешить сон этой вкладки":"Оставить эту вкладку в памяти")+'</button>':"");
 if(box.markup!==markup){box.innerHTML=markup;box.markup=markup}
}

