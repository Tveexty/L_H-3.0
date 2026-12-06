import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Eye,
  Play,
  Plus,
  Rocket,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

export interface CustomSystemAppSpec {
  id: string;
  name: string;
  version: string;
  category: string;
  description: string;
  author: string;
  icon: string;
  color: string;
  width: number;
  height: number;
  pin_desktop: boolean;
  pin_taskbar: boolean;
  html: string;
  css: string;
  js: string;
  created_at?: string;
  updated_at?: string;
}

const APP_TEMPLATES: {
  id: string;
  label: string;
  desc: string;
  icon: string;
  color: string;
  html: string;
  css: string;
  js: string;
}[] = [
  {
    id: 'sys_monitor',
    label: 'Монитор ПК (LumaAppAPI)',
    desc: 'Живой CPU / RAM / GPU виджет через API ядра LumaCore 3.0',
    icon: 'Activity',
    color: 'from-sky-500 to-cyan-600',
    html: `<div class="wrap">
  <div class="hdr">
    <h1>⚡ Мой Монитор Luma OS</h1>
    <button id="btnToast">Тест уведомления</button>
  </div>
  <div class="grid">
    <div class="card"><div class="lbl">Процессор (CPU)</div><div class="val" id="cpu">—%</div></div>
    <div class="card"><div class="lbl">Память (RAM)</div><div class="val" id="ram">— ГБ</div></div>
    <div class="card"><div class="lbl">Видеокарта</div><div class="val sm" id="gpu">—</div></div>
    <div class="card"><div class="lbl">Версия Luma OS</div><div class="val sm" id="ver">—</div></div>
  </div>
</div>`,
    css: `.wrap { padding: 22px; max-width: 780px; margin: 0 auto; }
.hdr { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
h1 { margin: 0; font-size: 20px; }
button { background: #0ea5e9; color: #fff; border: 0; border-radius: 12px; padding: 8px 14px; font-weight: 700; cursor: pointer; }
.grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; }
.card { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); border-radius: 18px; padding: 16px; }
.lbl { font-size: 12px; opacity: 0.65; }
.val { font-size: 32px; font-weight: 900; margin-top: 6px; color: #38bdf8; }
.val.sm { font-size: 15px; color: #e2e8f0; }`,
    js: `async function refresh() {
  const s = await window.LumaAppAPI.getSystemStatus();
  if (!s) return;
  document.getElementById('cpu').textContent = (s.cpu_percent ?? 0).toFixed(1) + '%';
  document.getElementById('ram').textContent = (s.ram_used_gb ?? 0).toFixed(1) + ' / ' + (s.ram_total_gb ?? 0).toFixed(0) + ' ГБ';
  document.getElementById('gpu').textContent = s.gpu_name || 'GPU';
  document.getElementById('ver').textContent = 'Luma OS ' + (s.version || '2.0.4');
}
document.getElementById('btnToast').onclick = () => {
  window.LumaAppAPI.notify('Мой Монитор', 'Приложение работает нативно внутри Luma OS!', 'success');
};
refresh();
setInterval(refresh, 1500);`,
  },
  {
    id: 'kanban_tasks',
    label: 'Задачи и заметки (LocalStorage)',
    desc: 'Список задач с сохранением между запусками системы',
    icon: 'CheckSquare',
    color: 'from-emerald-500 to-teal-600',
    html: `<div class="app">
  <h2>✅ Мои задачи в Luma OS</h2>
  <div class="row">
    <input id="inp" placeholder="Новая задача..." />
    <button id="add">Добавить</button>
  </div>
  <ul id="list"></ul>
</div>`,
    css: `.app { padding: 20px; max-width: 560px; margin: 0 auto; }
.row { display: flex; gap: 8px; margin-bottom: 14px; }
input { flex: 1; padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.16); background: rgba(255,255,255,0.06); color: #fff; outline: none; }
button { padding: 10px 16px; border-radius: 12px; border: 0; background: #10b981; color: #fff; font-weight: 700; cursor: pointer; }
ul { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; }
li { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; border-radius: 12px; background: rgba(255,255,255,0.06); }
li.done span { text-decoration: line-through; opacity: 0.5; }`,
    js: `let items = window.LumaAppAPI.storage.get('tasks', [{ text: 'Создать своё приложение в Luma Code Studio', done: true }]);
const list = document.getElementById('list');
const inp = document.getElementById('inp');
function render() {
  window.LumaAppAPI.storage.set('tasks', items);
  list.innerHTML = items.map((t, i) => '<li class="' + (t.done ? 'done' : '') + '"><span onclick="toggle(' + i + ')" style="cursor:pointer">' + t.text + '</span><button onclick="del(' + i + ')" style="background:#f43f5e;padding:4px 9px">×</button></li>').join('');
}
window.toggle = (i) => { items[i].done = !items[i].done; render(); };
window.del = (i) => { items.splice(i, 1); render(); };
document.getElementById('add').onclick = () => {
  if (!inp.value.trim()) return;
  items.unshift({ text: inp.value.trim(), done: false });
  inp.value = '';
  render();
};
render();`,
  },
  {
    id: 'neon_game',
    label: 'Неоновый Кликер / Аркада (60 FPS)',
    desc: 'Интерактивная мини-игра на Canvas с рекордом',
    icon: 'Gamepad2',
    color: 'from-fuchsia-600 to-violet-600',
    html: `<div class="gwrap">
  <div class="bar"><span>🎮 Неоновая Арена</span><span id="score">Счёт: 0 · Рекорд: 0</span></div>
  <canvas id="c" width="640" height="380"></canvas>
</div>`,
    css: `.gwrap { padding: 16px; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.bar { width: 640px; max-width: 100%; display: flex; justify-content: space-between; font-weight: 800; }
canvas { background: radial-gradient(circle at top, #17153b, #070914); border-radius: 18px; border: 1px solid rgba(168,85,247,0.4); cursor: crosshair; max-width: 100%; }`,
    js: `const c = document.getElementById('c'), ctx = c.getContext('2d');
let score = 0, best = window.LumaAppAPI.storage.get('best', 0);
let tx = 320, ty = 190, r = 24;
function moveTarget() { tx = 40 + Math.random() * (c.width - 80); ty = 40 + Math.random() * (c.height - 80); }
c.onclick = (e) => {
  const rect = c.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (c.width / rect.width);
  const y = (e.clientY - rect.top) * (c.height / rect.height);
  if (Math.hypot(x - tx, y - ty) <= r + 10) {
    score++;
    if (score > best) { best = score; window.LumaAppAPI.storage.set('best', best); }
    document.getElementById('score').textContent = 'Счёт: ' + score + ' · Рекорд: ' + best;
    moveTarget();
  }
};
document.getElementById('score').textContent = 'Счёт: 0 · Рекорд: ' + best;
(function loop(){
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.beginPath(); ctx.arc(tx, ty, r, 0, Math.PI * 2);
  ctx.fillStyle = '#a855f7'; ctx.fill();
  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3; ctx.stroke();
  requestAnimationFrame(loop);
})();`,
  },
  {
    id: 'blank_glass',
    label: 'Пустое Luma Glass приложение',
    desc: 'Чистый шаблон HTML + CSS + JS с подключённым LumaAppAPI',
    icon: 'Sparkles',
    color: 'from-blue-600 to-indigo-700',
    html: `<div class="box">
  <h1>✨ Новое приложение Luma OS</h1>
  <p>Отредактируйте HTML, CSS и JavaScript в Luma Code Studio и нажмите «Установить в систему».</p>
</div>`,
    css: `.box { padding: 28px; margin: 24px; border-radius: 20px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); }
h1 { margin-top: 0; color: #38bdf8; }`,
    js: `console.log('Luma Custom App запущено!', window.LumaAppAPI);`,
  },
];

const GRADIENT_CHOICES = [
  { label: 'Sky Blue', val: 'from-sky-500 to-indigo-600' },
  { label: 'Emerald', val: 'from-emerald-500 to-teal-600' },
  { label: 'Violet', val: 'from-violet-600 to-fuchsia-600' },
  { label: 'Rose', val: 'from-rose-500 to-orange-600' },
  { label: 'Amber', val: 'from-amber-500 to-orange-600' },
  { label: 'Slate', val: 'from-slate-600 to-zinc-800' },
];

const ICON_CHOICES = ['Sparkles', 'Activity', 'Terminal', 'Gamepad2', 'Globe', 'Cpu', 'FileCode2', 'CheckSquare', 'Music', 'Shield', 'Rocket', 'Layers'];

export const LumaAppBuilderModal: React.FC<{
  open: boolean;
  onClose: () => void;
  isDark: boolean;
  initialFromTabs?: { name?: string; html?: string; css?: string; js?: string };
  onNotify?: (title: string, msg: string, kind?: 'info' | 'success' | 'warn') => void;
}> = ({ open, onClose, isDark, initialFromTabs, onNotify }) => {
  const [installedApps, setInstalledApps] = useState<CustomSystemAppSpec[]>([]);
  const [codeTab, setCodeTab] = useState<'html' | 'css' | 'js' | 'preview'>('html');
  const [saving, setSaving] = useState(false);

  const [spec, setSpec] = useState<CustomSystemAppSpec>({
    id: 'my_luma_app',
    name: 'Моё приложение',
    version: '1.0.0',
    category: 'Мои приложения',
    description: 'Собственное приложение, созданное в Luma Code Studio 2.0.4',
    author: 'Пользователь Luma OS',
    icon: 'Sparkles',
    color: 'from-sky-500 to-indigo-600',
    width: 880,
    height: 580,
    pin_desktop: true,
    pin_taskbar: false,
    html: APP_TEMPLATES[0].html,
    css: APP_TEMPLATES[0].css,
    js: APP_TEMPLATES[0].js,
  });

  const loadInstalled = async () => {
    try {
      const r = await fetch('/api/kernel/custom-apps', { cache: 'no-store' });
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d?.apps)) setInstalledApps(d.apps);
      }
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadInstalled();
  }, [open]);

  if (!open) return null;

  const applyTemplate = (tpl: (typeof APP_TEMPLATES)[number]) => {
    const slug = `${tpl.id}_${Date.now().toString().slice(-3)}`;
    setSpec((prev) => ({
      ...prev,
      id: slug,
      name: tpl.label.split(' (')[0],
      description: tpl.desc,
      icon: tpl.icon,
      color: tpl.color,
      html: tpl.html,
      css: tpl.css,
      js: tpl.js,
    }));
  };

  const importFromEditorTabs = () => {
    if (!initialFromTabs) return;
    setSpec((prev) => ({
      ...prev,
      name: initialFromTabs.name || prev.name,
      html: initialFromTabs.html ?? prev.html,
      css: initialFromTabs.css ?? prev.css,
      js: initialFromTabs.js ?? prev.js,
    }));
    onNotify?.('Luma App Builder', 'Код из открытых вкладок редактора подставлен в сборщик', 'info');
  };

  const handleSaveAndInstall = async (launchNow = false) => {
    if (!spec.name.trim()) {
      onNotify?.('Сборка приложения', 'Укажите название приложения', 'warn');
      return;
    }
    setSaving(true);
    try {
      const r = await fetch('/api/kernel/custom-apps/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(spec),
      });
      const d = await r.json();
      if (r.ok && d?.ok) {
        if (Array.isArray(d.apps)) setInstalledApps(d.apps);
        if (d.app) setSpec(d.app);
        window.dispatchEvent(new CustomEvent('luma-custom-apps-changed', { detail: { apps: d.apps, installed: d.app } }));
        onNotify?.('Приложение добавлено в систему!', `«${d.app?.name || spec.name}» доступно в меню Приложения, Пуске, Магазине и на рабочем столе`, 'success');
        if (launchNow && d.app?.id) {
          window.dispatchEvent(new CustomEvent('luma-open-custom-app', { detail: { id: d.app.id } }));
          onClose();
        }
      } else {
        onNotify?.('Ошибка сборки', d?.error || 'Не удалось сохранить приложение', 'warn');
      }
    } catch {
      onNotify?.('Ошибка сборки', 'Нет связи с ядром Luma OS', 'warn');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteApp = async (id: string) => {
    const r = await fetch('/api/kernel/custom-apps/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    }).catch(() => null);
    if (r?.ok) {
      const d = await r.json();
      if (Array.isArray(d?.apps)) setInstalledApps(d.apps);
      window.dispatchEvent(new CustomEvent('luma-custom-apps-changed', { detail: { apps: d?.apps || [] } }));
      onNotify?.('Приложение удалено', `ID: ${id}`, 'info');
    }
  };

  const previewDoc = `<!doctype html><html><head><meta charset="utf-8"/><style>*{box-sizing:border-box}body{margin:0;font-family:Inter,system-ui,sans-serif;background:#0b0f1a;color:#f1f5f9}${spec.css}</style><script>window.LumaAppAPI={appId:${JSON.stringify(spec.id)},notify:(t,m)=>console.log('[Toast]',t,m),getSystemStatus:()=>fetch('/api/kernel/status').then(r=>r.json()).catch(()=>null),storage:{get:(k,f)=>{try{const v=localStorage.getItem('prev_'+k);return v!==null?JSON.parse(v):f}catch{return f}},set:(k,v)=>{try{localStorage.setItem('prev_'+k,JSON.stringify(v))}catch{}}}};</script></head><body>${spec.html}<script>try{${spec.js}}catch(e){document.body.insertAdjacentHTML('beforeend','<pre style="color:#fda4af;padding:12px">'+e+'</pre>')}</script></body></html>`;

  const inputCls = isDark
    ? 'w-full px-2.5 py-1.5 rounded-xl bg-black/35 border border-white/15 text-xs text-white outline-none focus:border-sky-500'
    : 'w-full px-2.5 py-1.5 rounded-xl bg-zinc-100 border border-zinc-300 text-xs text-zinc-900 outline-none focus:border-sky-500';

  return (
    <div className="fixed inset-0 z-[960] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3">
      <div
        className={`w-full max-w-6xl h-[88vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden text-xs ${
          isDark ? 'bg-[#101420] border-white/15 text-zinc-100' : 'bg-white border-zinc-300 text-zinc-900'
        }`}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500 to-fuchsia-600 text-white flex items-center justify-center shadow">
              <Rocket className="w-4 h-4" />
            </span>
            <div>
              <div className="font-black text-sm">Конструктор приложений Luma OS (Code Studio 2.0.4)</div>
              <div className="text-[11px] opacity-65">
                Создавайте собственные приложения на HTML / CSS / JS + <code className="font-mono">window.LumaAppAPI</code> и устанавливайте их прямо в систему
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {initialFromTabs && (
              <button
                type="button"
                onClick={importFromEditorTabs}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5 text-sky-400" /> Взять код из вкладок редактора
              </button>
            )}
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left: Templates + Installed Custom Apps */}
          <div className="lg:col-span-3 border-r border-white/10 p-3 overflow-y-auto space-y-4">
            <div className="space-y-1.5">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider opacity-60">Готовые шаблоны</div>
              {APP_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="w-full text-left p-2.5 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-sky-500/15 hover:border-sky-500/40 transition cursor-pointer"
                >
                  <div className="font-bold flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span className="truncate">{tpl.label}</span>
                  </div>
                  <div className="text-[10.5px] opacity-65 mt-0.5 leading-snug">{tpl.desc}</div>
                </button>
              ))}
            </div>

            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider opacity-60 flex items-center justify-between">
                <span>Установленные ({installedApps.length})</span>
                <button
                  type="button"
                  onClick={() => applyTemplate(APP_TEMPLATES[3])}
                  className="text-sky-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Новое
                </button>
              </div>
              {installedApps.length === 0 ? (
                <div className="p-3 rounded-xl bg-black/20 text-[11px] opacity-60 text-center">
                  Вы ещё не установили ни одного своего приложения
                </div>
              ) : (
                installedApps.map((app) => (
                  <div key={app.id} className="p-2 rounded-xl border border-white/10 bg-white/[0.03] flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSpec(app)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="font-bold truncate">{app.name}</div>
                      <div className="text-[10px] font-mono opacity-60">v{app.version} · {app.id}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        window.dispatchEvent(new CustomEvent('luma-open-custom-app', { detail: { id: app.id } }));
                        onClose();
                      }}
                      title="Запустить окно приложения"
                      className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/35 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteApp(app.id)}
                      title="Удалить из системы"
                      className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right: App Manifest Form + Code / Live Preview */}
          <div className="lg:col-span-9 flex flex-col min-h-0 overflow-hidden">
            {/* Metadata row */}
            <div className="p-3 border-b border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0 bg-white/[0.02]">
              <label className="space-y-0.5">
                <span className="text-[10px] opacity-65 font-bold">Название приложения</span>
                <input value={spec.name} onChange={(e) => setSpec((p) => ({ ...p, name: e.target.value }))} className={inputCls} />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] opacity-65 font-bold">Системный ID</span>
                <input value={spec.id} onChange={(e) => setSpec((p) => ({ ...p, id: e.target.value }))} className={`${inputCls} font-mono`} />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] opacity-65 font-bold">Версия / Иконка</span>
                <div className="flex gap-1">
                  <input value={spec.version} onChange={(e) => setSpec((p) => ({ ...p, version: e.target.value }))} className={`${inputCls} w-20 font-mono`} />
                  <select value={spec.icon} onChange={(e) => setSpec((p) => ({ ...p, icon: e.target.value }))} className={inputCls}>
                    {ICON_CHOICES.map((ic) => <option key={ic} value={ic}>{ic}</option>)}
                  </select>
                </div>
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] opacity-65 font-bold">Цвет плитки</span>
                <select value={spec.color} onChange={(e) => setSpec((p) => ({ ...p, color: e.target.value }))} className={inputCls}>
                  {GRADIENT_CHOICES.map((g) => <option key={g.val} value={g.val}>{g.label}</option>)}
                </select>
              </label>

              <div className="col-span-2 sm:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold">
                    <input type="checkbox" checked={spec.pin_desktop} onChange={(e) => setSpec((p) => ({ ...p, pin_desktop: e.target.checked }))} className="accent-sky-500" />
                    Ярлык на рабочем столе
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] opacity-80">
                    Окно:
                    <input type="number" min={400} max={1600} value={spec.width} onChange={(e) => setSpec((p) => ({ ...p, width: Number(e.target.value) }))} className="w-16 px-1.5 py-0.5 rounded bg-black/30 border border-white/15 font-mono" />
                    ×
                    <input type="number" min={300} max={1000} value={spec.height} onChange={(e) => setSpec((p) => ({ ...p, height: Number(e.target.value) }))} className="w-16 px-1.5 py-0.5 rounded bg-black/30 border border-white/15 font-mono" />
                  </label>
                </div>
                <div className="flex gap-1">
                  {(
                    [
                      ['html', 'index.html'],
                      ['css', 'style.css'],
                      ['js', 'app.js'],
                      ['preview', 'Живой предпросмотр'],
                    ] as const
                  ).map(([tid, tlbl]) => (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => setCodeTab(tid)}
                      className={`px-3 py-1 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer ${
                        codeTab === tid ? 'bg-sky-500 text-white' : 'bg-white/[0.07] hover:bg-white/15'
                      }`}
                    >
                      {tid === 'preview' && <Eye className="w-3 h-3" />}
                      {tlbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Code Editor or Live Sandbox Preview */}
            <div className="flex-1 min-h-0 p-3 flex flex-col">
              {codeTab === 'preview' ? (
                <iframe
                  title="Luma App Live Preview"
                  srcDoc={previewDoc}
                  sandbox="allow-scripts allow-same-origin"
                  className="w-full flex-1 rounded-xl border border-white/15 bg-[#0b0f1a]"
                />
              ) : (
                <textarea
                  value={codeTab === 'html' ? spec.html : codeTab === 'css' ? spec.css : spec.js}
                  onChange={(e) => setSpec((p) => ({ ...p, [codeTab]: e.target.value }))}
                  spellCheck={false}
                  className="w-full flex-1 p-3 rounded-xl bg-[#080b14] border border-white/15 text-sky-100 font-mono text-xs leading-relaxed outline-none resize-none"
                />
              )}
            </div>

            {/* Bottom Install Bar */}
            <div className="px-4 py-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="text-[11px] opacity-65 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                Сохраняется в <code className="font-mono">%AppData%\LumaOS\custom_apps\{spec.id}</code> и сразу доступно в системе
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveAndInstall(false)}
                  className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 font-bold cursor-pointer"
                >
                  Сохранить в систему
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveAndInstall(true)}
                  className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:brightness-110 text-white font-extrabold inline-flex items-center gap-1.5 shadow cursor-pointer"
                >
                  <Rocket className="w-3.5 h-3.5" /> Установить и запустить в Luma OS
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
