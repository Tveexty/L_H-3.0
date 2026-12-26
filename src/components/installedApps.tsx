import React, { useRef, useSyncExternalStore } from 'react';
import * as ReactDOM from 'react-dom';
import * as jsx from 'react/jsx-runtime';
import registry from '../../products/addons.json';

Object.defineProperty(globalThis, '__lumaRuntime', {
  value: Object.freeze({
    react: React,
    'react-dom': ReactDOM,
    'react/jsx-runtime': jsx,
  }),
  configurable: import.meta.env.DEV,
});

export function addonFor(id: string) {
  return registry.find((app) => app.id === id || app.alias === id);
}

const listeners = new Set<() => void>();
let versions: Record<string, string> = {};
let missing = registry.flatMap((a) => (a.alias ? [a.id, a.alias] : [a.id]));
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};
export const useMissingApps = () =>
  useSyncExternalStore(subscribe, () => missing);
export const isMissing = (id: string) => missing.includes(id);

let programs = new Set<string>();
export const hasProgram = (id:string) => programs.has(id);
export async function launchProgram(id:string) {
  const response=await fetch('/api/kernel/store/launch?id='+encodeURIComponent(id),{method:'POST'});
  if(!response.ok)throw Error((await response.text()).slice(0,160));
}
let generation = 0;
export async function refreshInstalled() {
  const request = ++generation;
  const r = await fetch('/api/kernel/store/apps', { cache: 'no-store' });
  if (!r.ok) throw Error('Luma Store недоступен');
  const data = await r.json();
  if (request !== generation || data.format !== 1) return;
  programs=new Set(data.programs || []);
  if (
    Object.keys(versions).length === Object.keys(data.installed).length &&
    Object.keys(versions).every((id) => versions[id] === data.installed[id])
  )
    return;
  versions = data.installed;
  missing = data.uninstalled_ids;
  listeners.forEach((notify) => notify());
}

// Keep open documents mounted during updates. A new window picks up the new version.
export function installedWindow<T extends React.ComponentType<any>>(
  id: string,
) {
  const app = addonFor(id)!;
  return function Installed(props: React.ComponentProps<T>) {
    const version = useSyncExternalStore(subscribe, () => versions[id]);
    const mounted = useRef<React.LazyExoticComponent<T> | null>(null);
    if (!mounted.current && version && !hasProgram(id)) {
      const url =
        '/api/kernel/store/module/' + id + '?v=' + encodeURIComponent(version);
      mounted.current = React.lazy(() => import(/* @vite-ignore */ url));
    }
    const Component = mounted.current;
    if (!Component)
      return (
        <div className="grid justify-items-center gap-3 p-8 text-center">
          <b>{app.name}</b>
          <button
            type="button"
            className="rounded-xl bg-blue-600 px-4 py-2 text-white"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent(hasProgram(id) ? 'luma-open-program' : 'luma-show-product', { detail: id }),
              )
            }
          >
            {hasProgram(id) ? 'Открыть ' + app.name : 'Найти в Luma Store'}
          </button>
        </div>
      );
    return (
      <React.Suspense fallback={<div className="p-6">Загрузка…</div>}>
        <Component {...(props as any)} />
      </React.Suspense>
    );
  };
}
