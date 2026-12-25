"use strict";
Object.assign(paths,{
 min:"M5 15H19",max:"M6 4H18Q20 4 20 6V18Q20 20 18 20H6Q4 20 4 18V6Q4 4 6 4Z",
 restore:"M8 7V5Q8 3 10 3H19Q21 3 21 5V14Q21 16 19 16H17 M5 8H14Q16 8 16 10V19Q16 21 14 21H5Q3 21 3 19V10Q3 8 5 8Z",
 back:"M15 5 8 12 15 19",forward:"M9 5 16 12 9 19",
 refresh:"M19.8 9A8 8 0 1 0 20 15M20 3.8V9H14.6",
 sidebar:"M6 3.5H18Q21 3.5 21 6.5V17.5Q21 20.5 18 20.5H6Q3 20.5 3 17.5V6.5Q3 3.5 6 3.5ZM10 4V20M6.5 8V12",
 star:"M12 17.4 7 20.3Q5.5 21.1 5.9 19L7 13.9 3 10.1Q1.8 8.8 3.7 8.6L9 8 11.1 3.1Q12 1.5 12.9 3.1L15 8 20.3 8.6Q22.2 8.8 21 10.1L17 13.9 18.1 19Q18.5 21.1 17 20.3Z",
 menu:"M5 4H9Q10 4 10 5V9Q10 10 9 10H5Q4 10 4 9V5Q4 4 5 4ZM15 4H19Q20 4 20 5V9Q20 10 19 10H15Q14 10 14 9V5Q14 4 15 4ZM5 14H9Q10 14 10 15V19Q10 20 9 20H5Q4 20 4 19V15Q4 14 5 14ZM17 14V20M14 17H20",
 folder:"M3 9V6Q3 4 5 4H10L13 7H19Q21 7 21 9V18Q21 20 19 20H5Q3 20 3 18ZM3 10H21",
 file:"M14 2H6Q4 2 4 4V20Q4 22 6 22H18Q20 22 20 20V8ZM14 2V8H20M8 13H16M8 17H13",
 pause:"M8 5V19M16 5V19",play:"M7 4 20 12 7 20Z",
 clock:"M21 12A9 9 0 1 1 3 12 9 9 0 1 1 21 12M12 7V12L16 14",
 arrow:"M6 18 18 6M6 6H18V18",
 import:"M12 3V15M8 11 12 15 16 11M4 17V19Q4 21 6 21H18Q20 21 20 19V17"
});
$$("[data-icon]").forEach(b=>b.innerHTML=icon(b.dataset.icon));
function windowState(max){
 const b=$('[data-go=max]');
 b.innerHTML=icon(max?"restore":"max");
 b.title=max?"Восстановить":"Развернуть";
}
const animateUI=()=>p.motion&&!p.eco&&!matchMedia("(prefers-reduced-motion: reduce)").matches;
let closing,openingSlide;
function movePanel(name){
 const drawer=$("#panel");
 const opening=drawer.hidden||!!closing;
 const start=drawer.hidden?"translateX(100%)":getComputedStyle(drawer).transform;
 closing?.cancel();closing=null;openingSlide?.cancel();openingSlide=null;
 if(name){
  drawer.dataset.page=name;drawer.hidden=false;
  if(animateUI()){
   const el=opening?drawer:content;
   const effect=el.animate([{opacity:opening?1:.25,transform:opening?start:"translateX(13px)"},{opacity:1,transform:"none"}],{duration:opening?235:155,easing:"cubic-bezier(.32,0,.18,1)"});
   if(opening){openingSlide=effect;effect.onfinish=()=>{openingSlide=null;layout()}}
   if(opening)slideLayout();
  }
 }else if(!opening&&animateUI()){
  closing=drawer.animate([{transform:start},{transform:"translateX(100%)"}],{duration:195,easing:"cubic-bezier(.45,0,.75,.6)"});
  slideLayout();
  closing.onfinish=()=>{if(!panel){drawer.hidden=true;layout()}closing=null};
 }else drawer.hidden=true;
}
let clockJob,clockSignature="";
const two=n=>String(n).padStart(2,"0");
const monthFmt=new Intl.DateTimeFormat("ru",{day:"numeric",month:"long"});
const dayFmt=new Intl.DateTimeFormat("ru",{weekday:"long"});
const clockNames={glass:"Стекло",flip:"Табло",dial:"Орбита",line:"Контур",sun:"Горизонт",world:"Мир",ring:"Кольцо",stack:"Каскад",matrix:"Матрица",minimal:"Чистый"};
function clockMarkup(type,d,preview=false,cfg=null){
 const hr=d.getHours(),min=d.getMinutes(),sec=d.getSeconds();
 const h=two(p.hour12?(hr%12||12):hr),m=two(min),s=two(sec);
 const period=p.hour12?'<sup>'+(hr<12?"AM":"PM")+'</sup>':"";
 const extra=p.seconds&&!preview?'<em>:'+s+'</em>':"";
 const date=monthFmt.format(d),day=dayFmt.format(d);
 const stamp=p.clockDate&&!preview?'<span class="stamp"><strong>'+day+'</strong><small>'+date+'</small></span>':"";
 const zoneKey=(cfg&&cfg.zone)||p.zone||"Europe/Moscow";
 let face='<time>'+h+':'+m+extra+period+'</time>';
 if(type==="flip")face='<time><b>'+h+'</b><i>:</i><b>'+m+'</b>'+extra+period+'</time>';
 if(type==="dial")face='<i class="analog" style="--short:'+((hr%12)*30+min/2)+'deg;--long:'+min*6+'deg"></i>'+face;
 if(type==="line")face='<time>'+h+'<i>:</i>'+m+extra+period+'</time><i class="timeline" style="--minute:'+min/60*100+'%"></i>';
 if(type==="sun"){
  const angle=(hr*60+min)/1440*Math.PI;
  face='<svg class="dayArc" viewBox="0 0 64 36"><path d="M3 32a29 29 0 0 1 58 0" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2 3"/><circle cx="'+(32-29*Math.cos(angle))+'" cy="'+(32-29*Math.sin(angle))+'" r="4" fill="currentColor"/><path d="M1 34H63" stroke="currentColor"/></svg>'+face;
 }
 if(type==="world"){
  const other=new Intl.DateTimeFormat("ru",{timeZone:zoneKey,hour:"2-digit",minute:"2-digit"}).format(d);
  face+='<div class="away"><small>'+esc(zones[zoneKey]||zoneKey)+'</small><b>'+other+'</b></div>';
 }
 if(type==="ring"){
  const pct=p.seconds&&!preview?(sec/60*100):(min/60*100);
  face='<i class="ringGauge" style="--ring-pct:'+pct.toFixed(1)+'%"><span>'+h+'<br><b>'+m+'</b></span></i>'+
   (preview?'<time>'+h+':'+m+'</time>':'<div class="ringMeta"><time>'+h+':'+m+extra+period+'</time>'+stamp+'</div>');
  return '<div class="watch ring">'+face+'</div>';
 }
 if(type==="stack"){
  face='<time class="stackTime"><span>'+h+'</span><b>'+m+'</b>'+period+'</time>';
  return '<div class="watch stack">'+face+(p.clockDate&&!preview?'<span class="stamp"><strong>'+day+'</strong><small>'+date+'</small><em>:'+s+'</em></span>':'')+'</div>';
 }
 if(type==="matrix"){
  face='<span class="matrixDot"></span><time>'+h+':'+m+'<em>:'+s+'</em>'+period+'</time>';
  return '<div class="watch matrix">'+face+(preview?'':stamp)+'</div>';
 }
 if(type==="minimal"){
  return '<div class="watch minimal"><time>'+h+':'+m+extra+period+'</time>'+stamp+'</div>';
 }
 return '<div class="watch '+type+'">'+face+stamp+'</div>';
}
let transfers=[],listFilter="all",visibleRows=40;
const statusText={active:"Загрузка",paused:"На паузе",done:"Готово",stopped:"Прервано",canceled:"Отменено"};
const ongoing=d=>["active","paused"].includes(d.status);
function receiveDownloads(list){
 const progressOnly=list.length===transfers.length&&list.every((d,i)=>d.id===transfers[i].id&&d.status===transfers[i].status&&d.name===transfers[i].name);
 transfers=list;
 const count=list.filter(ongoing).length;
 const button=$('#rail [data-go=downloads]');
 button.classList.toggle("running",count>0);
 button.title=count?"Загрузки · "+count+" в работе":"Загрузки · Ctrl+J";
 if(panel!=="downloads")return;
 if(!progressOnly){entries();return}
 for(const d of list){
  if(!ongoing(d))continue;
  const row=document.getElementById("file-"+d.id);
  if(!row)continue;
  const {pct,meta}=downloadProgress(d);
  row.querySelector(".amount").textContent=meta;
  if(d.total>0)row.querySelector("progress").value=pct;
 }
}
function renderMenu(){
 const jump=(id,glyph,label)=>'<button data-go="'+id+'">'+icon(glyph)+'<span>'+label+'</span></button>';
 const themeName=p.customColors?"Свои цвета":themes[p.theme][0];
 content.innerHTML='<button data-go="theme" class="themeHero" style="--thumb:url('+themeArt(themes[p.theme][1])+'-sm.jpg)"><span><small>Оформление</small><strong>'+themeName+'</strong></span>'+icon("palette")+'</button>'+
 '<div class="jumps">'+jump("bookmarks","bookmark","Закладки")+jump("history","history","История")+jump("downloads","download","Загрузки")+'</div>'+
 '<div class="group">'+menu("new","plus","Новая вкладка","Ctrl+T")+(document.body.classList.contains("private")?"":'<button class="row menuitem" data-go="account">'+(accountProfile?.signedIn?(accountProfile.avatarImage?'<img class="menuAvatar" src="'+esc(accountProfile.avatarImage)+'" alt="">':'<span class="menuAvatarEmoji">'+esc(accountProfile.avatar||'❄')+'</span>')+'<span>'+esc(accountProfile.name||'Luma ID')+' · Отправить страницу</span>':icon("bookmark")+'<span>Luma ID · Войти / Отправить страницу</span>')+'</button>')+menu("incognito","plus","Новое окно инкогнито","Ctrl+Shift+N")+(state.reopen?menu("restore","history","Вернуть вкладку","Ctrl+Shift+T"):"")+
 menu("groups","folderPlus","Папки вкладок","Ctrl+Shift+F")+
 menu("toggleVerticalTabs","vtabsToggle",p.verticalTabs!==false?"Горизонтальные вкладки":"Вертикальные вкладки","Ctrl+Shift+B")+
 (tab.url?'<div class="row menuitem">'+icon("search")+'Масштаб<div class="space"></div><button data-zoom="-1">−</button><button data-zoom="0" title="Сбросить">'+Math.round(state.zoom*100)+'%</button><button data-zoom="1">+</button></div>':"")+
 menu("full","full","На весь экран","F11")+'</div><div class="group">'+
 menu("extensions","puzzle","Расширения","Ctrl+Shift+E")+
 menu("translate","translate","Переводчик страниц","Ctrl+Shift+L")+
 menu("shield","guard","AdBlock Pro")+
 menu("cookies","cookie","Cookie сайта")+
 menu("game","game","Режим Game",p.game?"Включён":"Выключен")+
 menu("clockStyle","clock","Виджеты")+
 menu("passwords","key","Пароли и аккаунты","Ctrl+Shift+P")+
 menu("import","import","Импорт (Chrome / Яндекс)")+
 menu("settings","settings","Настройки","Ctrl+,")+
 '<button class="row menuitem warn" data-go="wipeDb">'+icon("trash")+'Удалить базу данных</button></div>';
}
function renderLibrary(){
 visibleRows=40;listFilter="all";
 const files=panel==="downloads";
 const placeholder=files?"Поиск по файлам":"Поиск по названию или адресу";
 content.innerHTML='<label class="find">'+icon("search")+'<input id="filter" type="search" placeholder="'+placeholder+'"></label>'+
 (files?'<div class="fileTabs">'+pick("filter","all","Все",true)+pick("filter","active","Активные",false)+pick("filter","done","Готовые",false)+'</div>':"")+
 '<div id="entries"></div><div class="listFoot">'+(files?'<button data-go="archive">Архив WebView2</button><button data-clean="files">Очистить список</button>':
 panel==="history"?'<button data-go="import">Импорт (Chrome / Яндекс)</button><button data-go="clearHistory" class="warn">Очистить историю Luma</button>':
 panel==="bookmarks"?'<button data-go="import">Импорт (Chrome / Яндекс)</button>':"")+'</div>';
 $("#filter").oninput=()=>{visibleRows=40;entries()};entries();
}
let chromeProfilesCache=null,chromeImporting=false,chromeImportSummary=null;
let vaultItems=[],revealedPasswords=new Map(),editingVaultOpen=false,csvSummary=null,vaultQuery="";
function vaultClick(d){
 const act=d.vaultAct,id=d.id||"";
 if(act==="open"&&d.url){send("newUrl",d.url);show("");return}
 if(act==="fill"){send("vaultFill",id);return}
 if(act==="copyUser"){send("vaultCopy",{id,kind:"username"});return}
 if(act==="copyPass"){send("vaultCopy",{id,kind:"password"});return}
 if(act==="reveal"){
  if(revealedPasswords.has(id)){revealedPasswords.delete(id);renderPasswords()}
  else send("vaultReveal",id);
  return;
 }
 if(act==="delete"){send("vaultDelete",id);return}
}
function renderPasswords(){
 const curHost=host(tab.url).replace(/^www\./,"").toLowerCase();
 const q=(vaultQuery||"").trim().toLowerCase();
 const filtered=vaultItems.filter(v=>!q||((v.name+" "+v.url+" "+v.username+" "+(v.note||"")).toLowerCase().includes(q)));
 const sorted=[...filtered].sort((a,b)=>{
  const ah=curHost&&host(a.url).replace(/^www\./,"").toLowerCase()===curHost?0:1;
  const bh=curHost&&host(b.url).replace(/^www\./,"").toLowerCase()===curHost?0:1;
  return ah-bh;
 });
 const csvBanner=csvSummary?(csvSummary.ok
  ?'<div class="group"><div class="muted">Импорт CSV завершён: <b>+'+csvSummary.added+'</b> новых, обновлено: <b>'+csvSummary.updated+'</b> (всего: '+csvSummary.total+').</div></div>'
  :'<p class="warn">'+esc(csvSummary.error||"Ошибка импорта CSV")+'</p>'):"";
 const addForm=editingVaultOpen?'<div class="group"><h3>Новый аккаунт</h3>'+
  '<label>Сайт (URL)<input id="vUrl" class="field" placeholder="https://example.com" value="'+esc(tab.url||"")+'"></label>'+
  '<label>Название<input id="vName" class="field" placeholder="Example" value="'+esc(host(tab.url)||"")+'"></label>'+
  '<label>Логин / Email<input id="vUser" class="field" placeholder="name@example.com"></label>'+
  '<label>Пароль<input id="vPass" type="password" class="field" placeholder="Пароль"></label>'+
  '<label>Заметка<input id="vNote" class="field" placeholder="Необязательно"></label>'+
  '<button class="primary" data-go="vaultSaveNew">Сохранить в хранилище</button></div>':"";
 const rows=sorted.map(v=>{
  const vh=host(v.url).replace(/^www\./,"").toLowerCase();
  const isHere=!!(curHost&&vh===curHost);
  const shown=revealedPasswords.has(v.id)?revealedPasswords.get(v.id):null;
  return '<div class="record vaultRow">'+
   '<div class="vaultTop"><i>'+esc((v.name||vh||"?")[0].toUpperCase())+'</i><div class="trim"><b>'+esc(v.name||vh)+
   (isHere?'<span class="vaultBadge">Текущий сайт</span>':"")+'</b><small>'+esc(v.username||"Без логина")+(v.source?' · '+esc(v.source):"")+'</small></div></div>'+
   (shown!==null?'<div class="vaultSecret">'+esc(shown||"(пароль не сохранён)")+'</div>':"")+
   (!v.hasPassword?'<small class="muted">Без пароля — нажмите «Импорт CSV» или добавьте вручную</small>':"")+
   '<div class="vaultTools">'+
   (v.url?'<button data-vault-act="open" data-url="'+esc(v.url)+'" title="Открыть сайт">'+icon("arrow")+'Открыть</button>':"")+
   (v.hasPassword||v.username?'<button data-vault-act="fill" data-id="'+esc(v.id)+'" title="Подставить на текущей вкладке">'+icon("check")+'Заполнить</button>':"")+
   (v.username?'<button data-vault-act="copyUser" data-id="'+esc(v.id)+'" title="Копировать логин">'+icon("copy")+'Логин</button>':"")+
   (v.hasPassword?'<button data-vault-act="copyPass" data-id="'+esc(v.id)+'" title="Копировать пароль">'+icon("key")+'Пароль</button><button data-vault-act="reveal" data-id="'+esc(v.id)+'" title="Показать/скрыть">'+icon("eye")+'</button>':"")+
   '<button class="warn" data-vault-act="delete" data-id="'+esc(v.id)+'" title="Удалить">'+icon("x")+'</button>'+
   '</div></div>';
 }).join("");
 content.innerHTML='<p class="muted">Локальное хранилище зашифровано средствами Windows DPAPI (только для вашего профиля Windows).</p>'+
  '<label class="find">'+icon("search")+'<input id="vaultFilter" type="search" placeholder="Поиск сайта или логина" value="'+esc(vaultQuery)+'"></label>'+
  '<div class="vaultActions">'+
  '<button class="secondary" data-go="vaultNew">'+icon("plus")+'Добавить</button>'+
  '<button class="secondary" data-go="vaultImportCsv">'+icon("import")+'Импорт CSV</button>'+
  '<button class="secondary" data-go="vaultExportCsv">'+icon("upload")+'Экспорт</button>'+
  '</div>'+csvBanner+addForm+
  (rows||'<div class="empty">'+icon("key")+'<strong>'+(q?"Ничего не найдено":"Хранилище пусто")+'</strong><p>Импортируйте пароли из Chrome или Яндекс Браузера через CSV либо добавьте аккаунт вручную.</p></div>')+
  '<div class="group"><div class="muted"><b>Как перенести пароли:</b><br>• Chrome: <b>chrome://password-manager/settings</b> → Экспорт паролей<br>• Яндекс: <b>browser://passwords</b> → Экспорт в CSV</div><button class="secondary" data-go="import">Перейти к импорту вкладок и данных</button></div>';
 const filterEl=$("#vaultFilter");
 if(filterEl)filterEl.oninput=()=>{vaultQuery=filterEl.value;renderPasswords()};
}
function renderChromeImport(){
 const csvCard='<div class="group"><h3>Пароли из Chrome / Яндекс (CSV)</h3>'+
  '<p class="muted">Значения паролей в Chrome и Яндекс защищены системным шифрованием этих браузеров. Экспортируйте их в CSV в настройках браузера и импортируйте в зашифрованное хранилище Luma (DPAPI):</p>'+
  '<p class="muted">• Chrome: <b>chrome://password-manager/settings</b> → Экспорт паролей<br>• Яндекс: <b>browser://passwords</b> → Экспорт в CSV</p>'+
  (csvSummary?(csvSummary.ok?'<p class="muted">Добавлено паролей: <b>+'+csvSummary.added+'</b>, обновлено: <b>'+csvSummary.updated+'</b></p>':'<p class="warn">'+esc(csvSummary.error||"")+'</p>'):"")+
  '<button class="secondary" data-go="vaultImportCsv">Импортировать пароли (.csv)</button>'+
  '<button class="secondary" data-go="passwords">Открыть хранилище паролей ('+vaultItems.length+')</button></div>';
 if(chromeImportSummary){
  const r=chromeImportSummary;
  if(!r.ok){
   content.innerHTML='<p class="warn">'+esc(r.error||"Не удалось выполнить импорт")+'</p><button class="secondary" data-go="refreshChromeProfiles">Повторить поиск профилей</button>'+csvCard;
   return;
  }
  content.innerHTML='<div class="group"><h3>Импорт завершён</h3><p class="muted">Профиль: '+esc(r.profileName||"Браузер")+'</p>'+
   '<div class="importStats">'+
   '<div><strong>+'+(r.tabsOpened||0)+'</strong>вкладок</div>'+
   '<div><strong>+'+(r.bookmarksAdded||0)+'</strong>закладок</div>'+
   '<div><strong>+'+(r.historyAdded||0)+'</strong>истории</div>'+
   '<div><strong>+'+(r.accountsAdded||0)+'</strong>аккаунтов</div>'+
   '<div><strong>+'+(r.autofillAdded||0)+'</strong>автозап.</div>'+
   '<div><strong>+'+(r.tilesAdded||0)+'</strong>плиток</div>'+
   '</div>'+
   (r.detectedEngine?'<p class="muted">Поисковик по умолчанию: '+esc(r.detectedEngine)+'</p>':"")+
   '</div><button class="primary" data-go="bookmarks">Открыть закладки</button><button class="secondary" data-go="refreshChromeProfiles">Импортировать ещё</button>'+csvCard;
  return;
 }
 if(chromeImporting){
  content.innerHTML='<div class="empty">'+icon("import")+'<strong>Импортируем данные…</strong><p>Переносим вкладки, закладки, историю, автозаполнение и сайты аккаунтов.</p></div>';
  return;
 }
 if(chromeProfilesCache===null){
  content.innerHTML='<div class="empty">'+icon("import")+'<strong>Поиск профилей Chrome и Яндекс…</strong><p>Проверяем установленные профили на этом ПК.</p></div>';
  send("chromeProfiles");
  return;
 }
 if(!chromeProfilesCache.length){
  content.innerHTML='<div class="empty">'+icon("globe")+'<strong>Профили не найдены</strong><p>Убедитесь, что Google Chrome или Яндекс Браузер установлен на этом ПК.</p></div>'+
   '<button class="secondary" data-go="refreshChromeProfiles">Обновить список</button>'+csvCard;
  return;
 }
 const opts=chromeProfilesCache.map((pr,i)=>{
  const tags=[pr.hasSessions?"вкладки":"",pr.hasBookmarks?"закладки":"",pr.hasHistory?"история":"",pr.hasAutofill?"автозаполнение":"",pr.hasLogins?"аккаунты":""].filter(Boolean).join(", ");
  const mail=pr.accountEmail?" · "+pr.accountEmail:"";
  return '<option value="'+esc(pr.path)+'"'+(i===0?" selected":"")+'>'+esc(pr.browserName+" · "+pr.name+mail+(tags?" ("+tags+")":""))+'</option>';
 }).join("");
 content.innerHTML='<p class="muted">Поддерживаются Google Chrome, Яндекс Браузер, Chrome Beta и Chromium. Импорт работает даже при открытом браузере.</p>'+
  '<label class="row">Профиль</label><select id="chromeProfile" class="field">'+opts+'</select>'+
  '<div class="group">'+
  '<label class="row">Открытые / последние вкладки<input type="checkbox" id="impTabs" checked></label>'+
  '<label class="row">Закладки<input type="checkbox" id="impBookmarks" checked></label>'+
  '<label class="row">История посещений (до 400)<input type="checkbox" id="impHistory" checked></label>'+
  '<label class="row">Быстрые ссылки (Top Sites)<input type="checkbox" id="impTiles" checked></label>'+
  '<label class="row">Автозаполнение форм<input type="checkbox" id="impAutofill" checked></label>'+
  '<label class="row">Сайты и логины аккаунтов<input type="checkbox" id="impAccounts" checked></label>'+
  '<label class="row">Панель закладок → боковая панель<input type="checkbox" id="impPinBar"></label>'+
  '<label class="row">Поисковая система<input type="checkbox" id="impEngine" checked></label>'+
  '</div>'+
  '<button class="primary" data-go="runChromeImport">Импортировать данные</button>'+
  '<button class="secondary" data-go="refreshChromeProfiles">Обновить список профилей</button>'+csvCard;
}
function applyChromeImportResult(r){
 chromeImporting=false;
 chromeImportSummary=r;
 if(r.ok){
  if(Array.isArray(r.importedBookmarks)&&r.importedBookmarks.length){
   const seen=new Set(p.bookmarks.map(b=>b.url));
   let added=0;
   for(const b of r.importedBookmarks){
    if(b.url&&!seen.has(b.url)){seen.add(b.url);p.bookmarks.push({url:b.url,title:b.title||host(b.url)});added++}
   }
   chromeImportSummary={...chromeImportSummary,bookmarksAdded:added};
  }
  if(Array.isArray(r.importedTiles)&&r.importedTiles.length){
   const seenHosts=new Set(p.tiles.map(t=>host(t.url).replace(/^www\./,"")));
   let added=0;
   for(const t of r.importedTiles){
    if(p.tiles.length>=11)break;
    const h=host(t.url).replace(/^www\./,"");
    if(h&&!seenHosts.has(h)){seenHosts.add(h);p.tiles.push({title:(t.title||h).slice(0,32),url:t.url});added++}
   }
   chromeImportSummary={...chromeImportSummary,tilesAdded:added};
  }
  if(Array.isArray(r.importedPins)&&r.importedPins.length){
   const seenPins=new Set(p.pins.map(x=>x.url));
   let added=0;
   for(const pin of r.importedPins){
    if(p.pins.length>=40)break;
    if(pin.url&&!seenPins.has(pin.url)){seenPins.add(pin.url);p.pins.push({title:(pin.title||host(pin.url)).slice(0,60),url:pin.url});added++}
   }
   if(added>0)p.sidebar=true;
   chromeImportSummary={...chromeImportSummary,pinsAdded:added};
  }
  if(r.detectedEngine&&engines[r.detectedEngine]){p.engine=r.detectedEngine}
  save();tiles();pins();appearance();activeButtons();
  toast("Импорт завершён: +"+(r.tabsOpened||0)+" вкладок");
 }else{
  toast(r.error||"Ошибка импорта");
 }
 if(panel==="import")renderChromeImport();
}
const fileSize=n=>n<1024?n+" Б":n<1048576?(n/1024).toFixed(1)+" КБ":n<1073741824?(n/1048576).toFixed(1)+" МБ":(n/1073741824).toFixed(2)+" ГБ";
const timeFmt=new Intl.DateTimeFormat("ru",{hour:"2-digit",minute:"2-digit"});
const dateFmt=new Intl.DateTimeFormat("ru",{day:"numeric",month:"long",year:"numeric"});
function downloadProgress(d){
 const pct=d.total>0?Math.min(100,Math.round(100*d.bytes/d.total)):0;
 const meta=statusText[d.status]+" · "+fileSize(d.bytes)+(ongoing(d)&&d.total>0?" / "+fileSize(d.total)+" · "+pct+"%":"");
 return {pct,meta};
}
function fileRow(d){
 const action=(a,g,label)=>'<button data-file="'+a+'" data-id="'+esc(d.id)+'" title="'+label+'">'+icon(g)+'</button>';
 const {pct,meta}=downloadProgress(d);
 return '<div class="record transfer" id="file-'+esc(d.id)+'"><i>'+icon(d.status==="done"?"check":"file")+'</i><div class="trim"><b title="'+esc(d.name)+'">'+esc(d.name)+'</b><small>'+esc(d.site||"Локальный файл")+' · '+timeFmt.format(new Date(d.date))+'</small><small class="amount">'+meta+'</small>'+
 (ongoing(d)?'<progress max="100" '+(d.total>0?'value="'+pct+'"':"")+'></progress>':"")+'</div>'+
 (ongoing(d)?(d.status==="paused"?action("resume","play","Продолжить"):action("pause","pause","Приостановить"))+action("cancel","x","Отменить"):
 (d.status==="done"?action("folder","folder","Показать в папке"):"")+action("remove","x","Убрать из списка"))+'</div>';
}
function entries(){
 const needle=$("#filter").value.trim().toLowerCase();
 const hist=panel==="history",files=panel==="downloads";
 const list=hist?visits:files?transfers:p.bookmarks;
 if(!hist&&!files){bookmarkGrid(needle);return}
 const now=new Date(),yesterday=new Date();yesterday.setDate(now.getDate()-1);
 let html="",last="",count=0;
 for(const [i,t] of list.entries()){
  if(files&&listFilter!=="all"&&!(listFilter==="active"?ongoing(t):t.status==="done"))continue;
  if(!(files?t.name+" "+t.site:t.title+" "+t.url).toLowerCase().includes(needle))continue;
  if(++count>visibleRows){html+='<button class="secondary" data-more="1">Показать ещё</button>';break}
  const when=t.date&&new Date(t.date);
  if(when){
   const key=when.toDateString();
   if(last!==key)html+='<h3>'+(key===now.toDateString()?"Сегодня":key===yesterday.toDateString()?"Вчера":dateFmt.format(when))+'</h3>';
   last=key;
  }
  if(files){html+=fileRow(t);continue}
  const domain=host(t.url);
  html+='<div class="record"><button data-entry="'+i+'" title="'+esc(t.url)+'"><i>'+esc(domain.replace(/^www\./,"").slice(0,1).toUpperCase())+'</i><span class="trim"><b>'+esc(t.title||domain)+'</b><small>'+esc(domain)+'</small></span>'+(hist?'<small>'+timeFmt.format(when)+'</small>':"")+
  '</button><button title="Открыть в новой вкладке" data-open="'+i+'">'+icon("arrow")+'</button><button title="Убрать из списка" data-'+(hist?"forget":"remove")+'="'+i+'">'+icon("x")+'</button></div>';
 }
 const empty=needle?"Ничего не найдено":hist?"Пока нет посещений":files?(listFilter==="all"?"Пока нет загрузок":"Список пуст"):"Пока нет закладок";
 const note=needle?"Попробуйте другой запрос":hist?"Здесь будут сайты, которые вы посетите.":files?"Новые загрузки появятся здесь.":"Добавьте сайт звёздочкой в адресной строке.";
 $("#entries").innerHTML=html||'<div class="empty">'+icon(hist?"history":files?"download":"bookmark")+'<strong>'+empty+'</strong><p>'+note+'</p></div>';
 const clear=$(".listFoot .warn");
 if(clear)clear.hidden=!visits.length;
 if(files)$("[data-clean]").hidden=!transfers.some(t=>!ongoing(t));
}
function libraryClick(b){
 const d=b.dataset;
 if(d.open!=null){send("newUrl",(panel==="history"?visits:p.bookmarks)[d.open].url);return true}
 if(d.forget!=null){send("forget",visits[d.forget].url);return true}
 if(d.more){visibleRows+=40;entries();return true}
 if(d.file){send("transfer",{action:d.file,id:d.id});return true}
 if(d.clean){
  if(!d.confirm){d.confirm="1";b.textContent="Очистить без удаления файлов?";return true}
  send("transfer",{action:"clear"});b.textContent="Очистить список";delete d.confirm;return true;
 }
 if(d.filter){
  listFilter=d.filter;visibleRows=40;
  $$("[data-filter]").forEach(el=>el.setAttribute("aria-pressed",el===b));entries();return true;
 }
 return false;
}

