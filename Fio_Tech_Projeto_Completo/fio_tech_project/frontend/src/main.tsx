import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AlertTriangle, Check, Plus, RefreshCw, X } from 'lucide-react';
import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import { AnyRec, Dataset, LINHAS, Situacao, dt, request } from './api';
import { Mark } from './ui';
import { AppCtx, Ctx, OrderPrefill, SECTION_LABEL, Section } from './store';
import { OrderForm, PedidoForm, ProgressForm, ResourceForm, StockForm } from './forms';
import { Acompanhamento, Estoque, Ordens, Overview, Pedidos } from './pages';

const SECTIONS = Object.keys(SECTION_LABEL) as Section[];
const SUBTITLE: Record<Section, string> = {
  visao: 'O que está na fila, o que está parado e o que precisa de decisão hoje.',
  pedidos: 'Cadastre e edite pedidos; confira estrutura, necessidades de material e roteiro.',
  estoque: 'Saldos de materiais frente ao estoque mínimo e às faltas dos pedidos.',
  ordens: 'Sequência, datas, prioridade e recursos de cada ordem de produção.',
  acompanhamento: 'Quanto foi produzido por ordem e a situação dos recursos.',
};
const fromHash = (): Section => {
  const h = window.location.hash.replace('#', '') as Section;
  return SECTIONS.includes(h) ? h : 'visao';
};

type Toast = { id: number; text: string };

function App() {
  const [data, setData] = useState<Dataset | null>(null);
  const [sit, setSit] = useState<Situacao | null>(null);
  const [section, setSection] = useState<Section>(fromHash);
  const [line, setLine] = useState(() => localStorage.getItem('fio-linha') || 'Todas');
  const [error, setError] = useState('');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedPedido, setSelectedPedido] = useState('PED-0002');
  const [selectedOrder, setSelectedOrder] = useState('OP-0004');
  const [modal, setModal] = useState<React.ReactNode>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [d, s] = await Promise.all([request<Dataset>('/dados'), request<Situacao>('/situacao')]);
      setData(d); setSit(s); setError('');
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    const onHash = () => setSection(fromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => { try { localStorage.setItem('fio-linha', line); } catch { /* armazenamento indisponível */ } }, [line]);
  useEffect(() => { document.title = `${SECTION_LABEL[section]} | Fio Tech`; }, [section]);

  const go = (s: Section) => { window.location.hash = s; setSection(s); window.scrollTo({ top: 0 }); };
  const toast = (text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  };
  const close = () => setModal(null);

  const ctx: Ctx | null = useMemo(() => {
    if (!data || !sit) return null;
    const by = <K extends keyof Dataset>(k: K, key: string) => Object.fromEntries(data[k].map((r: AnyRec) => [r[key], r]));
    const products = by('produtos', 'codigo'); const pedidos = by('pedidos', 'numero');
    const lineOf = (p: string) => products[p]?.linha_producao || '—';
    const c: Ctx = {
      data, sit, line, products, pedidos,
      mats: by('materiais', 'codigo'), stock: by('estoque', 'material'), ordersByNum: by('ordens_producao', 'numero'),
      lineOf, lineMatch: (p) => line === 'Todas' || lineOf(p) === line,
      go, selectedPedido, setSelectedPedido, selectedOrder, setSelectedOrder,
      openPedido: (n) => { setSelectedPedido(n); go('pedidos'); },
      openOrder: (n) => { setSelectedOrder(n); go('ordens'); },
      act: async (fn, success) => {
        try {
          const r = await fn();
          if (success) toast(typeof success === 'function' ? success(r) : success);
          setError('');
          await reload();
          return r ?? (true as any);
        } catch (e) { setError(e instanceof Error ? e.message : String(e)); return null; }
      },
      newPedido: () => setModal(<PedidoForm onClose={close} />),
      editPedido: (p) => setModal(<PedidoForm pedido={p} onClose={close} />),
      newOrder: (prefill: Partial<OrderPrefill> = {}) => setModal(<OrderForm prefill={prefill} onClose={close} />),
      orderForPedido: (numero) => {
        const p = pedidos[numero]; const s = sit.pedidos[numero];
        const rest = p.quantidade - (s?.quantidade_planejada || 0);
        const lote = products[p.produto]?.lote_minimo || 1;
        setModal(<OrderForm onClose={close} prefill={{
          pedido: p.numero, produto: p.produto, prioridade: p.prioridade,
          quantidade_planejada: rest > 0 ? Math.max(rest, lote) : p.quantidade,
          data_inicio_prevista: p.data_pedido, data_fim_prevista: p.data_entrega,
        }} />);
      },
      editStock: (s) => setModal(<StockForm item={s} onClose={close} />),
      editResource: (r) => setModal(<ResourceForm item={r} onClose={close} />),
      registerProgress: (o) => setModal(<ProgressForm order={o} onClose={close} />),
      late: (o) => !!o.pedido && !!pedidos[o.pedido] && o.data_fim_prevista > pedidos[o.pedido].data_entrega,
    };
    return c;
  }, [data, sit, line, selectedPedido, selectedOrder]);

  const stockDate = data?.estoque.map((s) => s.data_atualizacao).sort().at(-1);

  return (
    <AppCtx.Provider value={ctx}>
      <a className="skip" href="#conteudo">Ir para o conteúdo</a>
      <header className="topbar">
        <div className="brand"><Mark /><span className="wordmark">fio tech</span><span className="brand-sub">PCP Vento Sul</span></div>
        <nav aria-label="Seções">
          {SECTIONS.map((s) => (
            <a key={s} href={'#' + s} className={'nav-item' + (section === s ? ' active' : '')} aria-current={section === s ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(s); }}>{SECTION_LABEL[s]}</a>
          ))}
        </nav>
        <div className="line-switch" role="group" aria-label="Linha de produção">
          {['Todas', 'L1', 'L2'].map((l) => (
            <button key={l} aria-pressed={line === l} className={line === l ? 'chosen' : ''} onClick={() => setLine(l)} title={LINHAS[l] || 'Todas as linhas'}>
              {l}{LINHAS[l] && <span>{LINHAS[l]}</span>}
            </button>
          ))}
        </div>
      </header>

      <main className="main" id="conteudo">
        <div className="page-head">
          <div>
            <h1>{SECTION_LABEL[section]}</h1>
            <p>{SUBTITLE[section]}{line !== 'Todas' && <> Mostrando só a linha <b>{line} {LINHAS[line]}</b>.</>}</p>
          </div>
          <div className="page-actions">
            {stockDate && <span className="stamp-date">Estoque de {dt(stockDate)}</span>}
            <button className="btn btn-quiet" onClick={reload} aria-label="Atualizar dados"><RefreshCw size={16} className={loading ? 'spin' : ''} /> Atualizar</button>
            {ctx && (section === 'ordens'
              ? <button className="btn btn-primary" onClick={() => ctx.newOrder()}><Plus size={16} /> Nova ordem</button>
              : <button className="btn btn-primary" onClick={ctx.newPedido}><Plus size={16} /> Novo pedido</button>)}
          </div>
        </div>

        {error && <div className="banner-error" role="alert"><AlertTriangle size={17} /><span>{error}</span><button className="btn btn-icon" onClick={() => setError('')} aria-label="Fechar aviso"><X size={16} /></button></div>}

        {!ctx ? (
          <section className="panel loading">{loading ? 'Carregando dados do sistema…' : 'Não foi possível carregar os dados. Inicie a API (uvicorn main:app --reload, na pasta backend) e clique em Atualizar.'}</section>
        ) : (
          <>
            {section === 'visao' && <Overview />}
            {section === 'pedidos' && <Pedidos />}
            {section === 'estoque' && <Estoque />}
            {section === 'ordens' && <Ordens />}
            {section === 'acompanhamento' && <Acompanhamento />}
          </>
        )}
        <footer className="page-foot">Vento Sul Streetwear Ltda., Santa Cruz do Sul. Dados fictícios para demonstração acadêmica.</footer>
      </main>

      {ctx && modal}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className="toast"><Check size={16} /><span>{t.text}</span><button aria-label="Fechar" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}><X size={14} /></button></div>)}
      </div>
    </AppCtx.Provider>
  );
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
