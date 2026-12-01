import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { label } from './api';

type Tone = 'bad' | 'warn' | 'ok' | 'info' | 'mute';
const TONES: Record<string, Tone> = {
  FALTA: 'bad', cancelado: 'bad', cancelada: 'bad', manutencao: 'bad', inativo: 'bad', 'Após entrega': 'bad',
  'Abaixo do mínimo': 'bad', 'Sem ordem': 'warn',
  OK: 'ok', atendido: 'ok', concluida: 'ok', disponivel: 'ok', 'Atendível': 'ok',
  em_producao: 'info', liberada: 'info',
  alta: 'warn', pendente: 'warn', 'Recurso parado': 'warn', 'Plano incompleto': 'warn',
};

/** Marcador de situação: quadrado colorido + texto. */
export function Status({ value, tone, title }: { value: unknown; tone?: Tone; title?: string }) {
  const v = String(value);
  const t = tone || TONES[v] || (v.startsWith('Recurso') ? 'warn' : 'mute');
  return <span className={'st st-' + t} title={title}>{label(value)}</span>;
}

export function Field({ name, hint, children, wide }: { name: string; hint?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={'field' + (wide ? ' wide' : '')}>
      <span className="field-name">{name}</span>
      {children}
      {hint && <small className="field-hint">{hint}</small>}
    </label>
  );
}

/** Barra de progresso como um fio: trecho tracejado = a produzir, trecho cheio = produzido. */
export function Thread({ percent, text, tone }: { percent: number; text?: string; tone?: 'bad' | 'ok' }) {
  return (
    <div className={'thread' + (tone ? ' thread-' + tone : '')} role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
      <div className="thread-line"><i style={{ width: percent + '%' }} /></div>
      {text && <small>{text}</small>}
    </div>
  );
}

export function Modal({ title, subtitle, children, onClose, size }: {
  title: string; subtitle?: string; children: React.ReactNode; onClose: () => void; size?: 'wide';
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input:not([disabled]),select:not([disabled]),button.btn-primary')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'modal' + (size ? ' modal-' + size : '')} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header className="modal-head">
          <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
          <button className="btn btn-icon" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </header>
        {children}
      </div>
    </div>
  );
}

/** Marca: agulha com fio. */
export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
      <path d="M24.5 4.5 7 22" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <ellipse cx="23" cy="6" rx="1.2" ry="2.4" transform="rotate(45 23 6)" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M23.4 6.4c3 2.6 3.4 8-1 11.6s-11 4.4-13.6 8.6" fill="none" stroke="var(--etiqueta)" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function Empty({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return <div className="empty"><p>{children}</p>{action}</div>;
}
