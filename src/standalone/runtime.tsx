import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Moon, Sun } from 'lucide-react';

const session = new URL(location.href).searchParams.get('session')!;
const nativeFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url = new URL(
    input instanceof Request ? input.url : input,
    location.href,
  );
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/'))
    return nativeFetch(input, init);
  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined),
  );
  headers.set('X-Luma-Token', session);
  return nativeFetch(input, { ...init, headers, redirect: 'error' });
};

export async function request(
  route: string,
  data?: unknown,
  method = data === undefined ? 'GET' : 'POST',
) {
  const res = await fetch('/api/' + route, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const value = await res.json().catch(() => null);
  if (!res.ok || !value || value.ok === false)
    throw Error(value?.error || 'Операция не выполнена · ' + res.status);
  return value;
}

export function useSaved<T>(key: string, initial: T) {
  const [value, set] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null') ?? initial;
    } catch {
      return initial;
    }
  });
  const save = React.useCallback(
    (next: T) => {
      localStorage.setItem(key, JSON.stringify(next));
      set(next);
    },
    [key],
  );
  return [value, save] as const;
}

let timeout = 0;
export function notify(title: string, message: string, type = 'info') {
  const toast = document.getElementById('toast')!;
  toast.replaceChildren();
  const b = document.createElement('b');
  b.textContent = title;
  toast.append(b, document.createTextNode(message));
  toast.hidden = false;
  toast.dataset.error = String(
    ['warn', 'warning', 'danger', 'error'].includes(type),
  );
  window.clearTimeout(timeout);
  timeout = window.setTimeout(() => {
    toast.hidden = true;
  }, 5600);
}
export function problem(e: unknown) {
  notify(document.title, e instanceof Error ? e.message : String(e), 'warning');
}
window.addEventListener('unhandledrejection', (e) => problem(e.reason));
class Boundary extends React.Component<
  React.PropsWithChildren,
  { error?: Error }
> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    return this.state.error ? (
      <div className="p-8" role="alert">
        <h2>Не удалось открыть приложение</h2>
        <p>{this.state.error.message}</p>
        <button onClick={() => location.reload()}>Повторить</button>
      </div>
    ) : (
      this.props.children
    );
  }
}

export type AppProps = {
  isDark: boolean;
  surfaceCls: string;
  btnCls: string;
  mutedCls: string;
  setDark: (dark: boolean) => void;
};
export function mount(
  Window: React.ComponentType<AppProps>,
  name: string,
  version: string,
) {
  document.title = name;
  function Desktop() {
    const [isDark, setDark] = useSaved('luma.dark', true);
    React.useLayoutEffect(() => {
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    }, [isDark]);
    const props = {
      isDark,
      setDark,
      surfaceCls: isDark
        ? 'bg-[#1b202a] border-white/10 text-white'
        : 'bg-white border-black/10 text-slate-900',
      btnCls: isDark
        ? 'bg-white/5 hover:bg-white/10 border-white/10'
        : 'bg-slate-100 hover:bg-slate-200 border-black/10',
      mutedCls: isDark ? 'text-slate-400' : 'text-slate-500',
    };
    return (
      <>
        <header id="app-header">
          <img src="icon.png" width={24} height={24} alt="" />
          <strong>{name}</strong>
          <span>{version}</span>
          <button
            aria-label="Сменить тему"
            title={isDark ? 'Светлая тема' : 'Тёмная тема'}
            onClick={() => setDark(!isDark)}
          >
            {isDark ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </header>
        <div id="workspace">
          <Boundary>
            <Window {...props} />
          </Boundary>
        </div>
        <button
          type="button"
          hidden
          id="toast"
          role="status"
          onClick={(e) => {
            e.currentTarget.hidden = true;
          }}
        />
      </>
    );
  }
  createRoot(document.getElementById('root')!).render(<Desktop />);
}
