import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Globe,
  KeyRound,
  Lock,
  Plus,
  Power,
  Shield,
  ShieldAlert,
  Split,
  Trash2,
  Upload,
} from 'lucide-react';

interface VPNProfile {
  id: string;
  name: string;
  protocol: 'wireguard' | 'openvpn' | 'vless' | 'shadowsocks';
  server: string;
  port: string;
  added_at: string;
  latency_ms: number;
}

interface VPNState {
  connected: boolean;
  active_profile_id: string;
  auto_connect: boolean;
  kill_switch: boolean;
  split_tunnel_mode: 'all' | 'bypass_list' | 'only_list';
  split_apps: string[];
  connected_since?: string;
  virtual_ip?: string;
  profiles: VPNProfile[];
}

export interface LumaVPNPanelProps {
  isDark: boolean;
  onStatusChange?: (connected: boolean) => void;
  onPushToast: (title: string, msg: string, level?: 'info' | 'success' | 'warning') => void;
}

export const LumaVPNPanel: React.FC<LumaVPNPanelProps> = ({ isDark, onStatusChange, onPushToast }) => {
  const [vpn, setVpn] = useState<VPNState | null>(null);
  const [newName, setNewName] = useState('');
  const [rawCfg, setRawCfg] = useState('');
  const [newSplitApp, setNewSplitApp] = useState('');
  const [importing, setImporting] = useState(false);

  const load = async () => {
    try {
      const r = await fetch('/api/kernel/vpn/status');
      if (r.ok) {
        const d = await r.json();
        if (d?.vpn) {
          setVpn(d.vpn);
          onStatusChange?.(Boolean(d.vpn.connected));
        }
      }
    } catch {
      /* offline */
    }
  };

  useEffect(() => {
    void load();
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
      if (r.ok) {
        const d = await r.json();
        if (d?.vpn) {
          setVpn(d.vpn);
          onStatusChange?.(Boolean(d.vpn.connected));
          onPushToast(
            'Luma VPN',
            d.vpn.connected ? 'Защищённое соединение установлено' : 'VPN-туннель отключён',
            d.vpn.connected ? 'success' : 'info'
          );
        }
      }
    } catch {
      /* ignore */
    }
  };

  const handleImport = async () => {
    if (!rawCfg.trim()) {
      onPushToast('Импорт VPN', 'Вставьте ключ vless://, ss:// или конфиг WireGuard / OpenVPN', 'warning');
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
        onPushToast('Профиль импортирован', `Протокол: ${(d?.profile?.protocol || 'VPN').toUpperCase()}`, 'success');
      }
    } finally {
      setImporting(false);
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
    ? 'bg-white/[0.06] border-white/[0.08] text-zinc-100'
    : 'bg-white border-zinc-200 text-zinc-900';

  return (
    <div className="space-y-4 text-xs pb-6">
      {/* Main Connection Hero */}
      <div
        className={`rounded-[24px] border p-5 flex flex-wrap items-center justify-between gap-4 ${
          vpn?.connected
            ? 'bg-emerald-500/12 border-emerald-400/40'
            : cardCls
        }`}
      >
        <div className="flex items-center gap-4">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
              vpn?.connected ? 'bg-emerald-500 text-white shadow-[0_0_28px_rgba(16,185,129,0.5)]' : 'bg-white/10 text-zinc-400'
            }`}
          >
            <Shield className="w-7 h-7" />
          </div>
          <div>
            <div className="text-base font-extrabold flex items-center gap-2">
              <span>Luma VPN · {vpn?.connected ? 'Защищено' : 'Отключено'}</span>
              {vpn?.connected && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
            </div>
            <div className="text-xs opacity-70 mt-0.5">
              {vpn?.connected
                ? `Виртуальный IP: ${vpn.virtual_ip || '10.66.0.2'} · Подключено с ${vpn.connected_since || 'сейчас'}`
                : 'Поддержка WireGuard, OpenVPN, VLESS и Shadowsocks с Kill Switch и Split Tunneling'}
            </div>
          </div>
        </div>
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

      {/* Security Toggles: Auto-Connect, Kill Switch, Split Tunneling */}
      <div className={`rounded-2xl border divide-y ${isDark ? 'divide-white/[0.07]' : 'divide-zinc-200'} ${cardCls}`}>
        <div className="px-4 py-3.5 flex items-center justify-between">
          <div>
            <div className="font-bold">Автоподключение при старте Luma OS</div>
            <div className="text-[11px] opacity-65">Мгновенно поднимает туннель после запуска системы</div>
          </div>
          <button
            type="button"
            onClick={() => void updateConfig({ auto_connect: !vpn?.auto_connect })}
            className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
              vpn?.auto_connect ? 'bg-[var(--luma-accent)]' : isDark ? 'bg-zinc-600' : 'bg-zinc-300'
            }`}
          >
            <div className={`w-5 h-5 rounded-full bg-white transition-transform shadow-sm ${vpn?.auto_connect ? 'translate-x-5' : ''}`} />
          </button>
        </div>

        <div className="px-4 py-3.5 flex items-center justify-between">
          <div>
            <div className="font-bold inline-flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-amber-500" /> Kill Switch (Блокировка утечек)
            </div>
            <div className="text-[11px] opacity-65">Останавливает незащищённый трафик при обрыве туннеля</div>
          </div>
          <button
            type="button"
            onClick={() => void updateConfig({ kill_switch: !vpn?.kill_switch })}
            className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
              vpn?.kill_switch ? 'bg-emerald-500' : isDark ? 'bg-zinc-600' : 'bg-zinc-300'
            }`}
          >
            <div className={`w-5 h-5 rounded-full bg-white transition-transform shadow-sm ${vpn?.kill_switch ? 'translate-x-5' : ''}`} />
          </button>
        </div>

        <div className="p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold inline-flex items-center gap-1.5">
              <Split className="w-4 h-4 text-sky-500" /> Разделение трафика по приложениям (Split Tunneling)
            </div>
            <div className="flex gap-1">
              {(
                [
                  ['all', 'Весь трафик'],
                  ['bypass_list', 'Исключить список'],
                  ['only_list', 'Только список'],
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
          <div className="flex flex-wrap gap-1.5">
            {(vpn?.split_apps || []).map((app) => (
              <span
                key={app}
                className="px-2.5 py-1 rounded-xl bg-white/10 inline-flex items-center gap-1.5 font-mono text-[11px]"
              >
                {app}
                <button
                  type="button"
                  onClick={() =>
                    void updateConfig({
                      split_apps: (vpn?.split_apps || []).filter((x) => x !== app),
                    })
                  }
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
              placeholder="Добавить процесс (например, chrome.exe, telegram.exe)..."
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
      </div>

      {/* Import Profiles: WireGuard / OpenVPN / VLESS / Shadowsocks */}
      <div className={`rounded-2xl border p-4 space-y-3 ${cardCls}`}>
        <div className="flex items-center justify-between">
          <div className="font-bold text-[13px] inline-flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-sky-400" /> Импорт конфигурации или ключа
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
          placeholder="Название сервера (например, Нидерланды · VLESS)"
          className="w-full px-3 py-2 rounded-xl bg-black/30 border border-white/15 outline-none"
        />
        <textarea
          rows={3}
          value={rawCfg}
          onChange={(e) => setRawCfg(e.target.value)}
          placeholder="Вставьте vless://..., ss://..., конфиг WireGuard ([Interface]...) или OpenVPN..."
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

      {/* Saved Profiles List */}
      <div className="space-y-2">
        <div className="px-1 text-[11px] font-semibold opacity-60">Сохранённые серверы ({vpn?.profiles?.length || 0})</div>
        {(vpn?.profiles || []).length === 0 ? (
          <div className={`p-4 rounded-2xl border text-center opacity-60 ${cardCls}`}>
            Нет сохранённых профилей — импортируйте ключ или файл конфигурации выше
          </div>
        ) : (
          <div className="space-y-2">
            {(vpn?.profiles || []).map((p) => {
              const isActive = vpn?.active_profile_id === p.id;
              return (
                <div
                  key={p.id}
                  className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                    isActive ? 'border-emerald-400/50 bg-emerald-500/10' : cardCls
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold flex items-center gap-2">
                      <Globe className="w-4 h-4 text-sky-400 shrink-0" />
                      <span className="truncate">{p.name}</span>
                      <span className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[9.5px] uppercase">
                        {p.protocol}
                      </span>
                    </div>
                    <div className="text-[11px] opacity-60 mt-0.5 font-mono">
                      {p.server}:{p.port} · ~{p.latency_ms} мс
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void toggleConnection(p.id)}
                      className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                    >
                      {isActive && vpn?.connected ? 'Активен' : 'Выбрать'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteProfile(p.id)}
                      className="p-1.5 rounded-xl hover:bg-rose-500/20 text-rose-400 cursor-pointer"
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
    </div>
  );
};
