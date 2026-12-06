import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface RootErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class LumaRootErrorBoundary extends React.Component<{ children: React.ReactNode }, RootErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): RootErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Непредвиденная ошибка интерфейса Luma OS',
    };
  }

  componentDidCatch(error: Error) {
    console.error('[LumaOS RootErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'radial-gradient(circle at top, #101b38 0%, #070b14 75%)',
            color: '#f8fafc',
            fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
            padding: '24px',
          }}
        >
          <div
            style={{
              maxWidth: '460px',
              width: '100%',
              borderRadius: '24px',
              padding: '24px',
              background: 'rgba(15, 23, 42, 0.85)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              boxShadow: '0 24px 64px rgba(0, 0, 0, 0.55)',
            }}
          >
            <div style={{ fontSize: '18px', fontWeight: 800, marginBottom: '8px' }}>
              Защита Luma OS 2.0.4b — Восстановление сессии
            </div>
            <div style={{ fontSize: '13px', opacity: 0.78, marginBottom: '14px', lineHeight: 1.5 }}>
              Произошёл сбой в одном из модулей интерфейса. Все данные сохранены — нажмите кнопку ниже для мгновенного восстановления.
            </div>
            <div
              style={{
                fontSize: '11px',
                fontFamily: 'monospace',
                padding: '10px 12px',
                borderRadius: '12px',
                background: 'rgba(244, 63, 94, 0.12)',
                border: '1px solid rgba(244, 63, 94, 0.3)',
                color: '#fda4af',
                marginBottom: '16px',
                wordBreak: 'break-word',
              }}
            >
              {this.state.errorMessage}
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: '12px',
                  border: 'none',
                  background: '#2563eb',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Продолжить работу
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: '12px',
                  border: '1px solid rgba(255,255,255,0.2)',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Перезагрузить оболочку
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <LumaRootErrorBoundary>
    <App />
  </LumaRootErrorBoundary>
);
