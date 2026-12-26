import React, { useEffect, useState } from 'react';
import { LumaDeveloperSdkStudio } from '../components/LumaDeveloperSdkStudio';
import type { CustomThemeConfig, PluginItem } from '../data/launcherData';
import { notify, problem, request, useSaved, type AppProps } from './runtime';

export default function SDK(props: AppProps) {
  const [themes, setThemes] = useState<CustomThemeConfig[]>([]);
  const [plugins, setPlugins] = useState<PluginItem[]>([]);
  const [active, select] = useSaved('theme', '');
  useEffect(() => {
    request('v3/themes')
      .then((r) => setThemes(r.themes || []))
      .catch(problem);
    request('v3/plugins')
      .then((r) => setPlugins(r.plugins || []))
      .catch(problem);
  }, []);
  useEffect(() => {
    const current = themes.find((t) => t.id === active);
    if (current) {
      document.documentElement.style.setProperty(
        '--luma-accent',
        current.accentHex,
      );
      props.setDark(current.isDark);
    } else document.documentElement.style.removeProperty('--luma-accent');
  }, [active, themes, props.setDark]);
  async function save(
    kind: 'themes' | 'plugins',
    item: CustomThemeConfig | PluginItem | string,
  ) {
    const value =
      typeof item === 'string'
        ? await request(
            'v3/' + kind + '?id=' + encodeURIComponent(item),
            undefined,
            'DELETE',
          )
        : await request('v3/' + kind, item);
    if (kind === 'themes') setThemes(value.themes ?? []);
    else setPlugins(value.plugins ?? []);
    return value;
  }
  return (
    <LumaDeveloperSdkStudio
      {...props}
      customThemes={themes}
      plugins={plugins}
      activeThemeKey={active}
      onRegisterTheme={async (t, apply) => {
        const d = await save('themes', t);
        if (apply) select(d.theme.id);
      }}
      onApplyTheme={(t) => {
        select(t);
        notify(
          'Тема',
          'Применена в SDK Studio. В Luma OS выберите её в настройках оформления.',
        );
      }}
      onDeleteTheme={async (id) => {
        await save('themes', id);
        if (active === id) select('');
      }}
      onRegisterPlugin={async (p) => {
        await save('plugins', p);
      }}
      onDeletePlugin={async (id) => {
        await save('plugins', id);
      }}
      onRunPlugin={(p) => {
        request('kernel/plugins/api', {
          plugin_id: p.id,
          action: p.actionId || 'sys.snapshot',
        })
          .then((r) => notify(p.name, r.summary || JSON.stringify(r.result)))
          .catch(problem);
      }}
      onNotify={notify}
    />
  );
}
