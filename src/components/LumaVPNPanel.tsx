import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Globe,
  KeyRound,
  Link2,
  Lock,
  Network,
  Plus,
  Power,
  Radar,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Split,
  Trash2,
  Upload,
  Wifi,
  Zap,
} from 'lucide-react';

interface VPNProfile {
  id: string;
  name: string;
  protocol: 'wireguard' | 'amneziawg' | 'openvpn' | 'vless' | 'vmess' | 'trojan' | 'shadowsocks' | 'hysteria2';
  server: string;
  port: string;
  added_at: string;
  latency_ms: number;
  region?: string;
  sub_url?: string;
}

interface VPNState {
  connected: boolean;
  active_profile_id: string;
  multi_hop_enabled: boolean;
  entry_profile_id?: string;
  auto_connect: boolean;
  auto_protect_public_wifi: boolean;
  kill_switch: boolean;
  block_webrtc_leaks: boolean;
  block_ipv6_leaks: boolean;
  dpi_obfuscation: 'off' | 'fragment' | 'reality' | 'amnezia_junk';
  dns_mode: 'auto' | 'cloudflare_doh' | 'adguard_adblock' | 'quad9_security' | 'google' | 'custom';
  custom_dns?: string;
  split_tunnel_mode: 'all' | 'bypass_list' | 'only_list';
  split_apps: string[];
  split_domains: string[];
  subscription_urls: string[];
  connected_since?: string;
  virtual_ip?: string;
  profiles: VPNProfile[];
}

interface LeakTestResult {
  external_ip: string;
  country: string;
  city: string;
  isp: string;
  dns_mode: string;
  webrtc_shield: boolean;
  ipv6_shield: boolean;
  kill_switch: boolean;
  connected: boolean;
}

export interface LumaVPNPanelProps {
  isDark: boolean;
  onStatusChange?: (connected: boolean) => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

export const LumaVPNPanel: React.FC<LumaVPNPanelProps> = ({ isDark, onStatusChange, onPushToast }) => {
  const [vpn, setVpn] = useState<VPNState | null>(null);
  const [tab, setTab] = useState<'servers' | 'security' | 'split' | 'import'>('servers');
  const [newName, setNewName] = useState('');
  const [rawCfg, setRawCfg] = useState('');
  const [subUrlInput, setSubUrlInput] = useState('');
  const [newSplitApp, setNewSplitApp] = useState('');
  const [newSplitDomain, setNewSplitDomain] = useState('');
  const [importing, setImporting] = useState(false);
  const [pinging, setPinging] = useState(false);
  const [testingLeaks, setTestingLeaks] = useState(false);
  const [leakResult, setLeakResult] = useState<LeakTestResult | null>(null);
  const [netSpeed, setNetSpeed] = useState<{ down: number; up: number }>({ down: 0, up: 0 });
  const [customDnsDraft, setCustomDnsDraft] = useState('');

  const load = async () => {
    try {
      const r = await fetch('/api/kernel/vpn/status');
      if (r.ok) {
        const d = await r.json();
        if (d?.vpn) {
          setVpn(d.vpn);
          if (d.vpn.custom_dns) setCustomDnsDraft(d.vpn.custom_dns);
          onStatusChange?.(Boolean(d.vpn.connected));
        }
      }
    } catch {
      /* offline */
    }
  };

  useEffect(() => {
    void load();
    // Poll real host download/upload speeds from LumaCore telemetry
    const pollNet = async () => {
      try {
        const r = await fetch('/api/kernel/status', { cache: 'no-store' });
        if (r.ok) {
          const d = await r.json();
          setNetSpeed({
            down: Number(d?.net_down_mbps || 0),
            up: Number(d?.net_up_mbps || 0),
          });
        }
      } catch {
        /* ignore */
      }
    };
    void pollNet();
    const id = window.setInterval(() => void pollNet(), 2500);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleConnection = async (profileId?: string) => {
    const endpoint = vpn?.connected && !profileId ? '/api/kernel/vpn/disconnect' : '/api/kernel/vpn/connect';
    try {
      const r = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile_id: profileId || vpn?.active_profile_id || '' }),
      });
      const d = await r.json();
      if (d?.vpn) {
        setVpn(d.vpn);
        onStatusChange?.(Boolean(d.vpn.connected));
      }
      if (!r.ok || !d.ok || !d.vpn) {
        onPushToast('Luma VPN · Менеджер профилей', d.error || 'Состояние подключения не подтверждено', 'warning');
        return;
      }
      onPushToast('Luma VPN', d.vpn.connected ? 'VPN подключён' : 'VPN отключён', 'info');
    } catch {
      onPushToast('Luma VPN', 'Нет связи с ядром', 'warning');
    }
  };

  const handleImport = async () => {
    if (!rawCfg.trim()) {
      onPushToast('Импорт VPN', 'Вставьте ключ vless://, vmess://, trojan://, ss://, hy2:// или конфиг WireGuard/AmneziaWG/OpenVPN', 'warning');
      return;
    }
    setImporting(true);
    try {
      const r = await fetch('/api/kernel/vpn/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName.trim(), raw_config: rawCfg }),
      });
      if (r.ok) {
        const d = await r.json();
        if (d?.vpn) setVpn(d.vpn);
        setNewName('');
        setRawCfg('');
        onPushToast(
          'Профиль импортирован',
          d?.added > 1 ? `Добавлено серверов: ${d.added}` : `Протокол: ${(d?.profile?.protocol || 'VPN').toUpperCase()}`,
          'success'
        );
        setTab('servers');
      }
    } finally {
      setImporting(false);
    }
  };

  const handleImportSubscription = async () => {
    if (!subUrlInput.trim()) {
      onPushToast('Подписка VPN', 'Вставьте ссылку подписки https://...', 'warning');
      return;
    }
    setImporting(true);
    try {
      const r = await fetch('/api/kernel/vpn/import-sub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: subUrlInput.trim() }),
      });
      const d = await r.json();
      if (r.ok && d?.ok) {
        if (d.vpn) setVpn(d.vpn);
        setSubUrlInput('');
        onPushToast('Подписка синхронизирована', `Загружено серверов: ${d.added}`, 'success');
        setTab('servers');
      } else {
        onPushToast('Подписка VPN', d?.error || 'Не удалось загрузить подписку', 'warning');
      }
    } catch {
      onPushToast('Подписка VPN', 'Ошибка сети при загрузке подписки', 'warning');
    } finally {
      setImporting(false);
    }
  };

  const handlePingAll = async (autoSelectFastest = false) => {
    setPinging(true);
    try {
      const r = await fetch('/api/kernel/vpn/ping');
      if (r.ok) {
        const d = await r.json();
        if (d?.vpn) setVpn(d.vpn);
        if (autoSelectFastest && d?.fastest_id) {
          await toggleConnection(d.fastest_id);
          onPushToast('Быстрейший сервер', `Подключён узел с минимальной задержкой (${d.fastest_ms} мс)`, 'success');
        } else {
          onPushToast('Пинг завершён', d?.fastest_id ? `Лучший отклик: ${d.fastest_ms} мс` : 'Измерение задержки завершено', 'info');
        }
      }
    } finally {
      setPinging(false);
    }
  };

  const handleLeakTest = async () => {
    setTestingLeaks(true);
    try {
      const r = await fetch('/api/kernel/vpn/leak-test');
      if (r.ok) {
        const d = await r.json();
        setLeakResult(d as LeakTestResult);
        onPushToast('Проверка утечек', d.external_ip ? `Внешний IP: ${d.external_ip} (${d.country || '—'})` : 'Диагностика завершена', 'info');
      }
    } finally {
      setTestingLeaks(false);
    }
  };

  const updateConfig = async (patch: Record<string, unknown>) => {
    try {
      const r = await fetch('/api/kernel/vpn/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (r.ok) {
        const d = await r.json();
        if (d?.vpn) setVpn(d.vpn);
      }
    } catch {
      /* ignore */
    }
  };

  const deleteProfile = async (id: string) => {
    try {
      const r = await fetch('/api/kernel/vpn/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (r.ok) {
        const d = await r.json();
        if (d?.vpn) setVpn(d.vpn);
      }
    } catch {
      /* ignore */
    }
  };

  const cardCls = isDark
    ? 'bg-white/[0.05] border-white/[0.09] text-zinc-100'
    : 'bg-white border-zinc-200 text-zinc-900';

  const activeProf = vpn?.profiles?.find((p) => p.id === vpn.active_profile_id);
  const entryProf = vpn?.profiles?.find((p) => p.id === vpn.entry_profile_id);

  const latencyBadge = (ms: number) => {
    if (ms < 0) return <span className="text-rose-400">таймаут</span>;
    if (ms === 0) return <span className="opacity-55">не проверен</span>;
    if (ms < 70) return <span className="text-emerald-400 font-bold">{ms} мс</span>;
    if (ms < 160) return <span className="text-amber-400 font-bold">{ms} мс</span>;
    return <span className="text-rose-400 font-bold">{ms} мс</span>;
  };

  return (
    <div className="space-y-4 text-xs pb-6">
      {/* Main Connection Hero + Live Telemetry */}
      <div
        className={`rounded-[24px] border p-5 space-y-4 ${
          vpn?.connected ? 'bg-emerald-500/12 border-emerald-400/40' : cardCls
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 ${
                vpn?.connected
                  ? 'bg-emerald-500 text-white shadow-[0_0_28px_rgba(16,185,129,0.5)]'
                  : 'bg-white/10 text-zinc-400'
              }`}
            >
              <Shield className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <div className="text-base font-extrabold flex flex-wrap items-center gap-2">
                <span>Luma VPN 2.0.4 · {vpn?.connected ? 'Защищено' : 'Отключено'}</span>
                {vpn?.connected && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                {vpn?.multi_hop_enabled && (
                  <span className="px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-bold">
                    Double VPN
                  </span>
                )}
              </div>
              <div className="text-xs opacity-75 mt-0.5 truncate">
                {vpn?.connected
                  ? `Узел: ${vpn.multi_hop_enabled && entryProf ? `${entryProf.name} → ` : ''}${activeProf?.name || 'Luma Tunnel'} · IP: ${vpn.virtual_ip || '10.66.0.2'} · с ${vpn.connected_since || 'сейчас'}`
                  : 'WireGuard · AmneziaWG · VLESS Reality · VMess · Trojan · Shadowsocks · Hysteria2 · OpenVPN'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handlePingAll(true)}
              disabled={pinging || !vpn?.profiles?.length}
              className="px-3.5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              title="Автоматически выбрать сервер с минимальным пингом"
            >
              <Zap className="w-3.5 h-3.5 text-amber-400" /> Лучший узел
            </button>
            <button
              type="button"
              onClick={() => void toggleConnection()}
              className={`px-5 py-2.5 rounded-2xl font-bold inline-flex items-center gap-2 cursor-pointer transition ${
                vpn?.connected
                  ? 'bg-rose-500 hover:bg-rose-400 text-white'
                  : 'bg-blue-600 hover:bg-blue-500 text-white shadow-md'
              }`}
            >
              <Power className="w-4 h-4" />
              {vpn?.connected ? 'Отключить' : 'Подключить'}
            </button>
          </div>
        </div>

        {/* Live Telemetry Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-white/10 font-mono text-[11px]">
          <div className="p-2 rounded-xl bg-black/20">
            <div className="text-[10px] opacity-55">Скачивание</div>
            <div className="font-bold text-sky-400">{netSpeed.down.toFixed(2)} Мбит/с</div>
          </div>
          <div className="p-2 rounded-xl bg-black/20">
            <div className="text-[10px] opacity-55">Отдача</div>
            <div className="font-bold text-emerald-400">{netSpeed.up.toFixed(2)} Мбит/с</div>
          </div>
          <div className="p-2 rounded-xl bg-black/20">
            <div className="text-[10px] opacity-55">DNS-щит</div>
            <div className="font-bold truncate">{vpn?.dns_mode || 'cloudflare_doh'}</div>
          </div>
          <div className="p-2 rounded-xl bg-black/20">
            <div className="text-[10px] opacity-55">Обфускация DPI</div>
            <div className="font-bold uppercase">{vpn?.dpi_obfuscation || 'off'}</div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['servers', `Серверы (${vpn?.profiles?.length || 0})`, Globe],
            ['security', 'Защита, DNS и Double VPN', ShieldCheck],
            ['split', 'Split Tunneling (Приложения и Домены)', Split],
            ['import', 'Импорт ключей и Подписок', KeyRound],
          ] as const
        ).map(([tid, tlbl, Icon]) => (
          <button
            key={tid}
            type="button"
            onClick={() => setTab(tid)}
            className={`px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
              tab === tid ? 'bg-[var(--luma-accent)] text-white shadow' : `${cardCls} border hover:bg-white/10`
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {tlbl}
          </button>
        ))}
      </div>

      {/* TAB 1: SERVERS + REAL TCP PING + LEAK TEST */}
      {tab === 'servers' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-bold opacity-70">
              Сохранённые серверы ({vpn?.profiles?.length || 0})
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pinging || !vpn?.profiles?.length}
                onClick={() => void handlePingAll(false)}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${pinging ? 'animate-spin' : ''}`} /> Пинг всех
              </button>
              <button
                type="button"
                disabled={testingLeaks}
                onClick={() => void handleLeakTest()}
                className="px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Radar className={`w-3.5 h-3.5 ${testingLeaks ? 'animate-spin' : ''}`} /> Проверка утечек IP/DNS
              </button>
            </div>
          </div>

          {leakResult && (
            <div className="p-3.5 rounded-2xl border border-sky-500/40 bg-sky-500/10 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div>
                <div className="opacity-60">Внешний IP</div>
                <div className="font-mono font-bold">{leakResult.external_ip || 'Офлайн'}</div>
              </div>
              <div>
                <div className="opacity-60">Страна / Город</div>
                <div className="font-bold">{[leakResult.country, leakResult.city].filter(Boolean).join(', ') || '—'}</div>
              </div>
              <div>
                <div className="opacity-60">Провайдер</div>
                <div className="font-bold truncate">{leakResult.isp || '—'}</div>
              </div>
              <div>
                <div className="opacity-60">Щиты утечек</div>
                <div className="font-bold text-emerald-400">
                  {leakResult.webrtc_shield ? 'WebRTC ✓ ' : ''}
                  {leakResult.ipv6_shield ? 'IPv6 ✓ ' : ''}
                  {leakResult.kill_switch ? 'KS ✓' : ''}
                </div>
              </div>
            </div>
          )}

          {(vpn?.profiles || []).length === 0 ? (
            <div className={`p-6 rounded-2xl border text-center space-y-2 ${cardCls}`}>
              <div className="opacity-70">Нет сохранённых серверов</div>
              <button
                type="button"
                onClick={() => setTab('import')}
                className="px-4 py-1.5 rounded-xl bg-sky-500 text-white font-bold cursor-pointer"
              >
                Импортировать ключ или подписку
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {(vpn?.profiles || []).map((p) => {
                const isActive = vpn?.active_profile_id === p.id;
                const isEntry = vpn?.multi_hop_enabled && vpn?.entry_profile_id === p.id;
                return (
                  <div
                    key={p.id}
                    className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                      isActive ? 'border-emerald-400/50 bg-emerald-500/10' : cardCls
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold flex flex-wrap items-center gap-2">
                        <Globe className="w-4 h-4 text-sky-400 shrink-0" />
                        <span className="truncate">{p.name}</span>
                        <span className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[9.5px] uppercase">
                          {p.protocol}
                        </span>
                        {isEntry && (
                          <span className="px-1.5 py-0.5 rounded bg-violet-500/25 text-violet-300 text-[9.5px] font-bold">
                            Entry-узел
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] opacity-70 mt-0.5 font-mono flex items-center gap-2">
                        <span>{p.server}:{p.port}</span>
                        <span>·</span>
                        {latencyBadge(p.latency_ms)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void toggleConnection(p.id)}
                        className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                      >
                        {isActive && vpn?.connected ? 'Активен' : 'Подключить'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteProfile(p.id)}
                        className="p-1.5 rounded-xl hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                        title="Удалить профиль"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SECURITY, DNS, MULTI-HOP DOUBLE VPN & DPI OBFUSCATION */}
      {tab === 'security' && (
        <div className="space-y-3">
          <div className={`rounded-2xl border divide-y ${isDark ? 'divide-white/[0.07]' : 'divide-zinc-200'} ${cardCls}`}>
            {(
              [
                ['auto_connect', 'Автоподключение при старте Luma OS', 'Мгновенно поднимает туннель после запуска системы', Activity],
                ['auto_protect_public_wifi', 'Автозащита в публичных Wi-Fi сетях', 'Включает VPN автоматически при подключении к открытым сетям', Wifi],
                ['kill_switch', 'Kill Switch (Блокировка утечек)', 'Останавливает незащищённый трафик при обрыве туннеля', ShieldAlert],
                ['block_webrtc_leaks', 'Блокировка утечек WebRTC', 'Скрывает локальный и реальный IP в браузерах и WebView', ShieldCheck],
                ['block_ipv6_leaks', 'Блокировка утечек IPv6', 'Запрещает обход туннеля через IPv6-маршруты', Lock],
              ] as const
            ).map(([field, title, desc, Icon]) => {
              const active = Boolean(vpn?.[field]);
              return (
                <div key={field} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold inline-flex items-center gap-1.5">
                      <Icon className="w-3.5 h-3.5 text-sky-400" /> {title}
                    </div>
                    <div className="text-[11px] opacity-65">{desc}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void updateConfig({ [field]: !active })}
                    className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer shrink-0 ${
                      active ? 'bg-emerald-500' : isDark ? 'bg-zinc-600' : 'bg-zinc-300'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform shadow-sm ${active ? 'translate-x-5' : ''}`} />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Double VPN Multi-Hop */}
          <div className={`rounded-2xl border p-4 space-y-2.5 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <div>
                <div className="font-bold inline-flex items-center gap-1.5">
                  <Network className="w-4 h-4 text-violet-400" /> Мультихоп (Double VPN · Entry → Exit)
                </div>
                <div className="text-[11px] opacity-65">Двойное шифрование трафика через два независимых узла</div>
              </div>
              <button
                type="button"
                onClick={() => void updateConfig({ multi_hop_enabled: !vpn?.multi_hop_enabled })}
                className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                  vpn?.multi_hop_enabled ? 'bg-violet-500' : isDark ? 'bg-zinc-600' : 'bg-zinc-300'
                }`}
              >
                <div className={`w-5 h-5 rounded-full bg-white transition-transform shadow-sm ${vpn?.multi_hop_enabled ? 'translate-x-5' : ''}`} />
              </button>
            </div>
            {vpn?.multi_hop_enabled && (
              <label className="block space-y-1">
                <span className="text-[11px] opacity-70">Входной узел (Entry Hop):</span>
                <select
                  value={vpn.entry_profile_id || ''}
                  onChange={(e) => void updateConfig({ entry_profile_id: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-xl bg-zinc-900 border border-white/15 text-white"
                >
                  <option value="">Выберите входной сервер...</option>
                  {(vpn.profiles || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.protocol.toUpperCase()} · {p.server})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {/* Encrypted DNS & Anti-Tracker + DPI Obfuscation */}
          <div className={`rounded-2xl border p-4 grid grid-cols-1 md:grid-cols-2 gap-3 ${cardCls}`}>
            <label className="space-y-1">
              <span className="font-bold">Зашифрованный DNS / Анти-трекер</span>
              <select
                value={vpn?.dns_mode || 'cloudflare_doh'}
                onChange={(e) => void updateConfig({ dns_mode: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-white"
              >
                <option value="cloudflare_doh">Cloudflare 1.1.1.1 (DoH · Максимальная скорость)</option>
                <option value="adguard_adblock">AdGuard DNS (Блокировка рекламы и трекеров)</option>
                <option value="quad9_security">Quad9 9.9.9.9 (Защита от фишинга и вирусов)</option>
                <option value="google">Google DNS 8.8.8.8 (DoH)</option>
                <option value="auto">Системный / Авто</option>
                <option value="custom">Пользовательский DoH / IP</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-bold inline-flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" /> Обфускация трафика (DPI Bypass)
              </span>
              <select
                value={vpn?.dpi_obfuscation || 'off'}
                onChange={(e) => void updateConfig({ dpi_obfuscation: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-white"
              >
                <option value="off">Выключена (Стандарт)</option>
                <option value="fragment">TLS ClientHello Fragmentation</option>
                <option value="reality">XTLS-Reality / Fake SNI</option>
                <option value="amnezia_junk">AmneziaWG Junk-пакеты</option>
              </select>
            </label>

            {vpn?.dns_mode === 'custom' && (
              <div className="md:col-span-2 flex gap-2">
                <input
                  value={customDnsDraft}
                  onChange={(e) => setCustomDnsDraft(e.target.value)}
                  placeholder="https://dns.quad9.net/dns-query или 1.1.1.2"
                  className="flex-1 px-3 py-1.5 rounded-xl bg-black/30 border border-white/15 font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    void updateConfig({ custom_dns: customDnsDraft });
                    onPushToast('Luma VPN', 'Пользовательский DNS сохранён', 'success');
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-sky-500 text-white font-bold cursor-pointer"
                >
                  Сохранить
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SPLIT TUNNELING (APPS + DOMAINS) */}
      {tab === 'split' && (
        <div className={`rounded-2xl border p-4 space-y-4 ${cardCls}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold inline-flex items-center gap-1.5">
              <Split className="w-4 h-4 text-sky-400" /> Режим раздельного туннелирования
            </div>
            <div className="flex gap-1">
              {(
                [
                  ['all', 'Весь трафик'],
                  ['bypass_list', 'Исключить список (Напрямую)'],
                  ['only_list', 'Только через VPN'],
                ] as const
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => void updateConfig({ split_tunnel_mode: m })}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    vpn?.split_tunnel_mode === m
                      ? 'bg-[var(--luma-accent)] text-white'
                      : isDark
                      ? 'bg-white/10 text-zinc-200'
                      : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Apps list */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold opacity-75">Приложения (.exe процессы)</div>
            <div className="flex flex-wrap gap-1.5">
              {(vpn?.split_apps || []).map((app) => (
                <span key={app} className="px-2.5 py-1 rounded-xl bg-white/10 inline-flex items-center gap-1.5 font-mono text-[11px]">
                  {app}
                  <button
                    type="button"
                    onClick={() => void updateConfig({ split_apps: (vpn?.split_apps || []).filter((x) => x !== app) })}
                    className="opacity-60 hover:opacity-100 cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={newSplitApp}
                onChange={(e) => setNewSplitApp(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newSplitApp.trim()) {
                    void updateConfig({ split_apps: [...(vpn?.split_apps || []), newSplitApp.trim()] });
                    setNewSplitApp('');
                  }
                }}
                placeholder="Добавить процесс (chrome.exe, telegram.exe, obs64.exe)..."
                className="flex-1 px-3 py-1.5 rounded-xl bg-black/30 border border-white/15 outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const v = newSplitApp.trim();
                  if (!v) return;
                  void updateConfig({ split_apps: [...(vpn?.split_apps || []), v] });
                  setNewSplitApp('');
                }}
                className="px-3 py-1.5 rounded-xl bg-sky-500 text-white font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Domains list */}
          <div className="space-y-2 pt-3 border-t border-white/10">
            <div className="text-[11px] font-bold opacity-75">Домены и маски (*.ru, локальные адреса)</div>
            <div className="flex flex-wrap gap-1.5">
              {(vpn?.split_domains || []).map((dom) => (
                <span key={dom} className="px-2.5 py-1 rounded-xl bg-sky-500/15 text-sky-300 inline-flex items-center gap-1.5 font-mono text-[11px]">
                  {dom}
                  <button
                    type="button"
                    onClick={() => void updateConfig({ split_domains: (vpn?.split_domains || []).filter((x) => x !== dom) })}
                    className="opacity-60 hover:opacity-100 cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={newSplitDomain}
                onChange={(e) => setNewSplitDomain(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newSplitDomain.trim()) {
                    void updateConfig({ split_domains: [...(vpn?.split_domains || []), newSplitDomain.trim()] });
                    setNewSplitDomain('');
                  }
                }}
                placeholder="Добавить домен (например: *.ru, steamcontent.com)..."
                className="flex-1 px-3 py-1.5 rounded-xl bg-black/30 border border-white/15 outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const v = newSplitDomain.trim();
                  if (!v) return;
                  void updateConfig({ split_domains: [...(vpn?.split_domains || []), v] });
                  setNewSplitDomain('');
                }}
                className="px-3 py-1.5 rounded-xl bg-sky-500 text-white font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: IMPORT KEYS, BATCH URIS, SUBSCRIPTION URLS & FILES */}
      {tab === 'import' && (
        <div className="space-y-3">
          {/* Subscription URL Importer */}
          <div className={`rounded-2xl border p-4 space-y-2.5 ${cardCls}`}>
            <div className="font-bold text-[13px] inline-flex items-center gap-2">
              <Link2 className="w-4 h-4 text-emerald-400" /> Импорт подписки по URL (Base64 / VLESS / VMess / Trojan / Hysteria2)
            </div>
            <div className="flex gap-2">
              <input
                value={subUrlInput}
                onChange={(e) => setSubUrlInput(e.target.value)}
                placeholder="https://example.com/sub/your-subscription-link"
                className="flex-1 px-3 py-2 rounded-xl bg-black/30 border border-white/15 font-mono text-[11px] outline-none"
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleImportSubscription()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer shrink-0"
              >
                Загрузить
              </button>
            </div>
          </div>

          {/* Direct Key / File Import */}
          <div className={`rounded-2xl border p-4 space-y-3 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <div className="font-bold text-[13px] inline-flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-sky-400" /> Импорт конфигурации или списка ключей
              </div>
              <label className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/15 font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Файл .conf / .ovpn
                <input
                  type="file"
                  accept=".conf,.ovpn,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setNewName(f.name.replace(/\.(conf|ovpn|txt)$/i, ''));
                    f.text().then((txt) => setRawCfg(txt));
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            </div>

            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Название сервера (необязательно для URI-ключей)"
              className="w-full px-3 py-2 rounded-xl bg-black/30 border border-white/15 outline-none"
            />
            <textarea
              rows={4}
              value={rawCfg}
              onChange={(e) => setRawCfg(e.target.value)}
              placeholder="Вставьте vless://..., vmess://..., trojan://..., hysteria2://..., ss://... (можно сразу списком по строкам), WireGuard / AmneziaWG ([Interface]...) или OpenVPN..."
              className="w-full px-3 py-2 rounded-xl bg-black/30 border border-white/15 font-mono text-[11px] outline-none resize-none"
            />
            <button
              type="button"
              disabled={importing}
              onClick={() => void handleImport()}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" /> Сохранить профиль в %AppData%\LumaOS\
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
