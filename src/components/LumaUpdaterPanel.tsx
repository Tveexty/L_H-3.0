import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  History,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

export interface UpdaterBetaInfo {
  ok?: boolean;
  has_update?: boolean;
  latest_beta_version?: string;
  build_date?: string;
  summary?: string;
  highlights?: string[];
  download_url?: string;
  error?: string;
}

export interface UpdaterReleaseInfo {
  ok?: boolean;
  has_update?: boolean;
  current_name?: string;
  current_version?: string;
  latest_tag?: string;
  latest_version?: string;
  release_title?: string;
  release_url?: string;
  release_notes?: string;
  changelog_highlights?: string[];
  update_level?: string;
  update_level_label?: string;
  download_url?: string;
  checked_at?: string;
  error?: string;
}

export interface UpdaterProgressInfo {
  running: boolean;
  stage: string;
  percent: number;
  downloaded_bytes: number;
  total_bytes: number;
  speed_mbps: number;
  target_version: string;
  message: string;
  sha256?: string;
}

export interface UpdaterRollbackItem {
  version: string;
  title?: string;
  summary?: string;
  download_url?: string;
  is_current?: boolean;
  local_backup?: boolean;
}

interface LumaUpdaterPanelProps {
  isDark: boolean;
  surfaceCls: string;
  btnCls: string;
  mutedCls: string;
  currentVersion: string;
  isRunningBeta: boolean;
  isPro: boolean;
  updateChannel: 'stable' | 'beta';
  switchingChannel: boolean;
  checking: boolean;
  updateStatus: string;
  githubAutoUpdate: boolean;
  githubRepoUrl: string;
  updateInfo: UpdaterReleaseInfo | null;
  betaInfo: UpdaterBetaInfo | null;
  updateProgress: UpdaterProgressInfo;
  rollbackReleases: UpdaterRollbackItem[];
  rollbackLoading: boolean;
  kernelConnected: boolean;
  cryptoKeyVersion: number;
  cpuLoad: number;
  ramLoad: number;
  hostWindowsCount: number;
  diagnosticsTime: string;
  onCheckUpdates: () => void;
  onSwitchChannel: (ch: 'stable' | 'beta') => void;
  onToggleAutoUpdate: () => void;
  onStartUpdate: (url?: string, version?: string) => void;
  onRefreshRollback: () => void;
  onRequestRollback: (rel: UpdaterRollbackItem) => void;
  onPlayCinemaDemo: () => void;
  onRunDiagnostics: () => void;
}

/** Strips raw HTML tags, markdown images/badges, and table borders so release notes always render cleanly. */
function cleanReleaseNotes(raw: string): string[] {
  if (!raw) return [];
  return raw
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .split('\n')
    .map((line) => line.replace(/^[\s#>*\-•|]+/, '').replace(/\|/g, ' · ').trim())
    .filter(
      (line) =>
        line.length >= 6 &&
        !/^[-:\s·]+$/.test(line) &&
        !/^https?:\/\/\S+$/.test(line),
    )
    .slice(0, 12);
}

export const LumaUpdaterPanel: React.FC<LumaUpdaterPanelProps> = ({
  isDark,
  surfaceCls,
  btnCls,
  mutedCls,
  currentVersion,
  isRunningBeta,
  isPro,
  updateChannel,
  switchingChannel,
  checking,
  updateStatus,
  githubAutoUpdate,
  githubRepoUrl,
  updateInfo,
  betaInfo,
  updateProgress,
  rollbackReleases,
  rollbackLoading,
  kernelConnected,
  cryptoKeyVersion,
  cpuLoad,
  ramLoad,
  hostWindowsCount,
  diagnosticsTime,
  onCheckUpdates,
  onSwitchChannel,
  onToggleAutoUpdate,
  onStartUpdate,
  onRefreshRollback,
  onRequestRollback,
  onPlayCinemaDemo,
  onRunDiagnostics,
}) => {
  const [rollbackOpen, setRollbackOpen] = useState(false);

  const isBeta = updateChannel === 'beta';
  const stableBullets =
    updateInfo?.changelog_highlights && updateInfo.changelog_highlights.length > 0
      ? updateInfo.changelog_highlights.slice(0, 8)
      : cleanReleaseNotes(updateInfo?.release_notes || '');
  const betaBullets =
    betaInfo?.highlights && betaInfo.highlights.length > 0
      ? betaInfo.highlights.slice(0, 8)
      : [];

  return (
    <div className="space-y-4">
      {/* Unified Hero Status Card */}
      <div
        className={`p-5 rounded-3xl border space-y-5 ${
          isDark
            ? isBeta
              ? 'border-fuchsia-500/35 bg-gradient-to-br from-[#1f132e]/90 via-[#151828]/95 to-[#0f172a]/95'
              : 'border-white/12 bg-gradient-to-br from-[#0f2238]/90 via-[#121a2d]/95 to-[#0f1f27]/95'
            : isBeta
              ? 'border-fuchsia-300 bg-gradient-to-br from-fuchsia-50 via-white to-violet-50'
              : 'border-slate-200 bg-gradient-to-br from-sky-50 via-white to-emerald-50/70'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-lg shrink-0 ${
                isBeta
                  ? 'bg-gradient-to-br from-fuchsia-500 to-violet-600 shadow-fuchsia-500/25'
                  : 'bg-gradient-to-br from-emerald-400 via-teal-500 to-blue-600 shadow-teal-500/25'
              }`}
            >
              {isBeta ? <Sparkles className="w-6 h-6" /> : <CheckCircle2 className="w-6 h-6" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-black tracking-tight">
                  Luma OS {isRunningBeta ? `Beta ${currentVersion}` : currentVersion}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                    isPro
                      ? 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                      : 'bg-white/10 text-zinc-300 border-white/15'
                  }`}
                >
                  {isPro ? 'Pro' : 'Base'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    isBeta
                      ? 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/35'
                      : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                  }`}
                >
                  {isBeta ? 'Бета-ветка' : 'Основная ветка'}
                </span>
              </div>
              <div className={`text-xs mt-0.5 truncate ${mutedCls}`}>
                LumaCore-RS 4.0 · {updateStatus}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={checking || switchingChannel || updateProgress.running}
            onClick={onCheckUpdates}
            className={`px-5 py-2.5 rounded-2xl text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-lg transition cursor-pointer disabled:opacity-50 shrink-0 ${
              isBeta
                ? 'bg-gradient-to-r from-fuchsia-600 to-violet-600 hover:brightness-110 shadow-fuchsia-500/20'
                : 'bg-gradient-to-r from-emerald-500 via-teal-500 to-blue-600 hover:brightness-110 shadow-teal-500/20'
            }`}
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Проверка…' : 'Проверить обновления'}
          </button>
        </div>

        {/* Clean 2-way Branch Switcher */}
        <div className="space-y-1.5">
          <div className={`text-[11px] font-semibold ${mutedCls}`}>Ветка обновлений</div>
          <div
            className={`grid grid-cols-2 p-1 rounded-2xl border max-w-md ${
              isDark ? 'bg-black/30 border-white/10' : 'bg-slate-100 border-slate-200'
            }`}
          >
            <button
              type="button"
              disabled={switchingChannel || updateProgress.running}
              onClick={() => onSwitchChannel('stable')}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
                !isBeta
                  ? 'bg-gradient-to-r from-emerald-500 to-blue-600 text-white shadow'
                  : isDark
                    ? 'text-zinc-300 hover:bg-white/5'
                    : 'text-slate-600 hover:bg-white'
              }`}
            >
              Основная ветка <span className="opacity-75 font-mono text-[10px]">2.x.x</span>
            </button>
            <button
              type="button"
              disabled={switchingChannel || updateProgress.running}
              onClick={() => onSwitchChannel('beta')}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
                isBeta
                  ? 'bg-gradient-to-r from-fuchsia-600 to-violet-600 text-white shadow'
                  : isDark
                    ? 'text-zinc-300 hover:bg-white/5'
                    : 'text-slate-600 hover:bg-white'
              }`}
            >
              Бета-ветка <span className="opacity-75 font-mono text-[10px]">H26.12.x</span>
            </button>
          </div>
        </div>

        {/* Subtle Secondary Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-white/10 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={githubAutoUpdate}
              onChange={onToggleAutoUpdate}
              className="accent-emerald-500 w-3.5 h-3.5"
            />
            <span className={mutedCls}>Проверять автоматически раз в 24 часа</span>
          </label>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onPlayCinemaDemo}
              className={`text-xs font-semibold hover:underline cursor-pointer ${mutedCls}`}
            >
              Анимация обновления
            </button>
            <a
              href={updateInfo?.release_url || `${githubRepoUrl}/releases`}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-sky-400 hover:underline inline-flex items-center gap-1"
            >
              GitHub Релизы <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Active Channel Result Card */}
        {!isBeta && updateInfo && (
          <div
            className={`p-4 rounded-2xl border space-y-2.5 text-xs ${
              updateInfo.has_update
                ? 'border-emerald-400/50 bg-emerald-500/[0.08]'
                : btnCls
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="font-extrabold text-sm">
                  {updateInfo.has_update
                    ? `Доступно обновление: ${updateInfo.release_title || `v${updateInfo.latest_version}`}`
                    : updateInfo.ok
                      ? `У вас актуальная версия (${updateInfo.current_name || currentVersion})`
                      : updateInfo.error || 'Не удалось проверить релизы GitHub'}
                </div>
                {updateInfo.ok && (
                  <div className={`text-[11px] font-mono ${mutedCls}`}>
                    Текущая: v{updateInfo.current_version || currentVersion} · Последняя: {updateInfo.latest_tag}
                    {updateInfo.checked_at ? ` · ${updateInfo.checked_at}` : ''}
                  </div>
                )}
              </div>
              {updateInfo.ok && updateInfo.download_url && (
                <button
                  type="button"
                  disabled={updateProgress.running}
                  onClick={() => onStartUpdate(updateInfo.download_url, updateInfo.latest_version)}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-blue-600 hover:brightness-110 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  {updateInfo.has_update
                    ? `Обновить до ${updateInfo.latest_version}`
                    : `Переустановить ${updateInfo.latest_version}`}
                </button>
              )}
            </div>
            {stableBullets.length > 0 && (
              <ul className={`space-y-1 list-disc pl-4 text-[11.5px] leading-relaxed ${mutedCls}`}>
                {stableBullets.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {isBeta && betaInfo && (
          <div
            className={`p-4 rounded-2xl border space-y-2.5 text-xs ${
              betaInfo.has_update
                ? 'border-fuchsia-400/50 bg-fuchsia-500/[0.08]'
                : btnCls
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="font-extrabold text-sm text-fuchsia-300">
                  {betaInfo.ok
                    ? `Бета-сборка: ${betaInfo.latest_beta_version || 'H26.12.13'}`
                    : betaInfo.error || 'Не удалось проверить бета-сборки'}
                </div>
                <div className={`text-[11px] ${mutedCls}`}>
                  {betaInfo.summary || 'Тестовый канал обновлений Luma OS'}
                  {betaInfo.build_date ? ` · ${betaInfo.build_date}` : ''}
                </div>
              </div>
              {betaInfo.download_url && (
                <button
                  type="button"
                  disabled={updateProgress.running}
                  onClick={() => onStartUpdate(betaInfo.download_url, betaInfo.latest_beta_version)}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 hover:brightness-110 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isRunningBeta && currentVersion === betaInfo.latest_beta_version
                    ? `Переустановить ${betaInfo.latest_beta_version}`
                    : `Установить ${betaInfo.latest_beta_version}`}
                </button>
              )}
            </div>
            {betaBullets.length > 0 && (
              <ul className={`space-y-1 list-disc pl-4 text-[11.5px] leading-relaxed ${mutedCls}`}>
                {betaBullets.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Real-Time OTA Progress Bar */}
        {updateProgress.stage !== 'idle' && (
          <div className={`p-3.5 rounded-2xl border space-y-2 text-xs ${btnCls}`}>
            <div className="flex items-center justify-between gap-2 font-mono">
              <span className="font-bold text-emerald-400 uppercase">{updateProgress.stage}</span>
              <span className="font-black tabular-nums">{updateProgress.percent}%</span>
            </div>
            <div className="h-2 rounded-full bg-black/25 overflow-hidden border border-white/10">
              <div
                className="h-full rounded-full luma-shimmer-bar transition-all duration-300"
                style={{ width: `${Math.max(4, updateProgress.percent)}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <span className="truncate">{updateProgress.message}</span>
              {updateProgress.speed_mbps > 0 && (
                <span className={mutedCls}>{updateProgress.speed_mbps.toFixed(1)} МБ/с</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Rollback & Version Archive */}
      <div className={`rounded-2xl border overflow-hidden ${surfaceCls}`}>
        <button
          type="button"
          onClick={() => {
            const next = !rollbackOpen;
            setRollbackOpen(next);
            if (next && rollbackReleases.length === 0) onRefreshRollback();
          }}
          className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/[0.03] transition"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
              <History className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold">Откат и архив версий</div>
              <div className={`text-[11px] truncate ${mutedCls}`}>
                {rollbackReleases.length > 0
                  ? `Доступно сборок: ${rollbackReleases.length} · настройки и виджеты сохраняются`
                  : 'Безопасный переход на любую прошлую версию Luma OS'}
              </div>
            </div>
          </div>
          {rollbackOpen ? (
            <ChevronUp className="w-4 h-4 opacity-60 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 opacity-60 shrink-0" />
          )}
        </button>

        {rollbackOpen && (
          <div className="px-4 pb-4 space-y-2.5 border-t border-white/10 pt-3">
            <div className="flex justify-end">
              <button
                type="button"
                disabled={rollbackLoading}
                onClick={onRefreshRollback}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${btnCls}`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${rollbackLoading ? 'animate-spin' : ''}`} />
                Обновить список
              </button>
            </div>
            {rollbackReleases.length === 0 ? (
              <div className={`p-3 rounded-xl border text-xs ${btnCls} ${mutedCls}`}>
                {rollbackLoading ? 'Загрузка доступных сборок…' : 'Нет доступных сборок для отката.'}
              </div>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {rollbackReleases.map((rel) => (
                  <div
                    key={rel.version}
                    className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                      rel.is_current ? 'border-emerald-500/45 bg-emerald-500/[0.08]' : btnCls
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-extrabold">{rel.title || `Luma OS ${rel.version}`}</span>
                        {rel.is_current && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[9px] font-bold uppercase">
                            Текущая
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold border ${
                            rel.local_backup
                              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                              : 'bg-sky-500/15 border-sky-500/35 text-sky-400'
                          }`}
                        >
                          {rel.local_backup ? 'Локально' : 'GitHub'}
                        </span>
                      </div>
                      {rel.summary && <div className={`text-[11px] truncate ${mutedCls}`}>{rel.summary}</div>}
                    </div>
                    {!rel.is_current && (
                      <button
                        type="button"
                        disabled={updateProgress.running}
                        onClick={() => onRequestRollback(rel)}
                        className="px-3 py-1.5 rounded-xl border border-amber-500/45 bg-amber-500/15 hover:bg-amber-500 hover:text-white text-amber-400 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-45 shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Откатить
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Diagnostics Strip */}
      <div className={`px-4 py-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs ${surfaceCls}`}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-bold">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            LumaCore-RS 4.0:
            <span className={kernelConnected ? 'text-emerald-400' : 'text-amber-400'}>
              {kernelConnected ? 'ONLINE' : 'FALLBACK'}
            </span>
          </span>
          <span className={mutedCls}>Ключ #{cryptoKeyVersion}</span>
          <span className={mutedCls}>CPU {cpuLoad}% · RAM {ramLoad}%</span>
          <span className={mutedCls}>Окон: {hostWindowsCount}</span>
          {diagnosticsTime && <span className="text-emerald-400">{diagnosticsTime}</span>}
        </div>
        <button
          type="button"
          onClick={onRunDiagnostics}
          className={`px-3 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer ${btnCls}`}
        >
          Проверить ядро
        </button>
      </div>
    </div>
  );
};
