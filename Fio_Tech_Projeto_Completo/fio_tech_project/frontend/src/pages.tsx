import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Download, Pencil, Plus, Save, Search } from 'lucide-react';
import { AnyRec, Details, LINHAS, PRIORIDADES, daysBetween, dt, dts, fmt, label, pct, request, today } from './api';
import { Empty, Field, Status, Thread } from './ui';
import { useApp } from './store';

const CLOSED = ['concluida', 'cancelada'];

async function download(kind: string) {
  const json = await request('/exportar/' + kind);
  const href = URL.createObjectURL(new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = href; a.download = kind + '.json'; a.click(); URL.revokeObjectURL(href);
}

/** Situação de materiais/recursos de um pedido, em uma palavra. */
function supplyOf(app: ReturnType<typeof useApp>, numero: string) {
  const s = app.sit.pedidos[numero];
  if (!s) return '—';
  if (s.materiais_em_falta.length) return 'FALTA';
  if (s.recursos_bloqueados.length) return `Recurso ${s.recursos_bloqueados.join(', ')}`;
  return 'Atendível';
}

/* ================================================================ Visão geral */
export function Overview() {
  const app = useApp();
  const { data, sit, lineMatch, products, pedidos } = app;
  const pend = data.pedidos.filter((p) => p.status === 'pendente' && lineMatch(p.produto));
  const orders = data.ordens_producao.filter((o) => lineMatch(o.produto));
  const open = orders.filter((o) => !CLOSED.includes(o.status)).sort((a, b) => a.sequencia_programacao - b.sequencia_programacao);
  const risk = open.filter(app.late);
  const shortMats = new Set(pend.flatMap((p) => sit.pedidos[p.numero]?.materiais_em_falta || []));
  const down = data.recursos.filter((r) => r.status !== 'disponivel');

  const kpis: { n: number; t: string; go: () => void; bad?: boolean }[] = [
    { n: pend.length, t: 'Pedidos pendentes', go: () => app.go('pedidos') },
    { n: orders.filter((o) => o.status === 'em_producao').length, t: 'Ordens em produção', go: () => app.go('ordens') },
    { n: risk.length, t: 'Prazos em risco', go: () => app.go('ordens'), bad: true },
    { n: shortMats.size, t: 'Materiais em falta', go: () => app.go('estoque'), bad: true },
    { n: down.length, t: 'Recursos indisponíveis', go: () => app.go('acompanhamento'), bad: true },
  ];

  type Alert = { key: string; tone: string; tag: string; text: React.ReactNode; onClick: () => void };
  const alerts: Alert[] = [];
  data.pedidos.filter((p) => ['pendente', 'em_producao'].includes(p.status) && lineMatch(p.produto)).forEach((p) => {
    const s = sit.pedidos[p.numero]; if (!s) return;
    const prod = products[p.produto]?.descricao;
    if (s.sem_ordem) alerts.push({ key: p.numero + 'so', tone: 'Sem ordem', tag: 'Sem ordem', text: <><b>{p.numero}</b> {p.cliente}, {p.quantidade} {prod?.toLowerCase()}: ainda sem ordem de produção</>, onClick: () => app.orderForPedido(p.numero) });
    if (p.status === 'pendente' && s.materiais_em_falta.length) alerts.push({ key: p.numero + 'f', tone: 'FALTA', tag: 'FALTA', text: <><b>{p.numero}</b> {prod}: falta {s.materiais_em_falta.join(' e ')}</>, onClick: () => app.openPedido(p.numero) });
    if (p.status === 'pendente' && s.recursos_bloqueados.length) alerts.push({ key: p.numero + 'r', tone: 'Recurso parado', tag: `Recurso ${s.recursos_bloqueados.join(', ')}`, text: <><b>{p.numero}</b> {prod}: {s.recursos_bloqueados.map((c) => data.recursos.find((r) => r.codigo === c)?.descricao.toLowerCase()).join(', ')} em {label(data.recursos.find((r) => r.codigo === s.recursos_bloqueados[0])?.status).toLowerCase()}</>, onClick: () => app.openPedido(p.numero) });
    if (s.planejamento_incompleto) alerts.push({ key: p.numero + 'pi', tone: 'Plano incompleto', tag: 'Plano incompleto', text: <><b>{p.numero}</b>: ordens cobrem {s.quantidade_planejada} de {p.quantidade} un.</>, onClick: () => app.orderForPedido(p.numero) });
  });
  risk.forEach((o) => alerts.push({ key: o.numero + 'late', tone: 'Após entrega', tag: 'Após entrega', text: <><b>{o.numero}</b> termina em {dt(o.data_fim_prevista)}, depois da entrega de {dt(pedidos[o.pedido]?.data_entrega)}</>, onClick: () => app.openOrder(o.numero) }));
  open.filter((o) => sit.ordens[o.numero]?.includes('Pedido cancelado')).forEach((o) => alerts.push({ key: o.numero + 'pc', tone: 'cancelado', tag: 'Pedido cancelado', text: <><b>{o.numero}</b> continua aberta, mas o pedido {o.pedido} foi cancelado</>, onClick: () => app.openOrder(o.numero) }));
  data.estoque.filter((s) => s.quantidade_disponivel < s.estoque_minimo).forEach((s) => alerts.push({ key: s.material + 'min', tone: 'Abaixo do mínimo', tag: 'Mínimo', text: <><b>{s.material}</b> {app.mats[s.material]?.descricao}: {fmt(s.quantidade_disponivel)} de {fmt(s.estoque_minimo)} {app.mats[s.material]?.unidade_medida}</>, onClick: () => app.go('estoque') }));

  const lineProgress = (ln: string) => {
    const ops = data.ordens_producao.filter((o) => app.lineOf(o.produto) === ln && !CLOSED.includes(o.status));
    const planned = ops.reduce((a, o) => a + o.quantidade_planejada, 0);
    const done = ops.reduce((a, o) => a + o.quantidade_produzida, 0);
    return { p: pct(done, planned), done, planned, n: ops.length };
  };

  return (
    <>
      <div className="kpi-strip" role="list">
        {kpis.map((k) => (
          <button role="listitem" key={k.t} className={'kpi' + (k.bad && k.n > 0 ? ' kpi-bad' : '')} onClick={k.go}>
            <strong>{k.n}</strong><span>{k.t}</span>
          </button>
        ))}
      </div>

      <section className="rail-section" aria-labelledby="fila">
        <div className="section-head">
          <h2 id="fila">Fila de produção</h2>
          <p className="muted">Ordens abertas na sequência programada. Clique numa etiqueta para editar.</p>
          <button className="btn" onClick={() => app.go('ordens')}>Abrir programação</button>
        </div>
        {open.length === 0 ? <Empty action={<button className="btn btn-primary" onClick={() => app.newOrder()}><Plus size={16} /> Gerar ordem</button>}>Nenhuma ordem aberta nesta linha.</Empty> : (
          <div className="rail">
            {open.map((o, i) => {
              const late = app.late(o);
              const s = app.sit.ordens[o.numero] || [];
              const res = s.find((x) => x.startsWith('Recurso'));
              return (
                <button key={o.numero} className={'tag' + (late ? ' tag-late' : '')} style={{ ['--i' as string]: i }} onClick={() => app.openOrder(o.numero)} aria-label={`${o.numero}, posição ${o.sequencia_programacao} na fila`}>
                  <span className="tag-string" aria-hidden="true" />
                  <span className="tag-card">
                  <span className="tag-hole" aria-hidden="true" />
                  <span className="tag-seq">{o.sequencia_programacao}</span>
                  <span className="tag-op">{o.numero}</span>
                  <span className="tag-prod">{products[o.produto]?.descricao}</span>
                  <span className="tag-meta">{o.pedido ? `${o.pedido}, ${pedidos[o.pedido]?.cliente}` : 'Reposição de estoque'}</span>
                  <Thread percent={pct(o.quantidade_produzida, o.quantidade_planejada)} text={`${o.quantidade_produzida} de ${o.quantidade_planejada}`} />
                  <span className="tag-foot">
                    <span>Fim {dt(o.data_fim_prevista)}</span>
                    {late ? <span className="stamp">Após entrega</span> : res ? <span className="stamp stamp-warn">{res.replace('Recurso ', '').replace(' manutencao', ' parado')}</span> : <span>{label(o.status)}</span>}
                  </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <div className="split split-overview">
        <section className="panel">
          <div className="panel-head"><h2>Precisa de atenção</h2><span className="count">{alerts.length}</span></div>
          {alerts.length === 0 ? <Empty>Nada pendente. Pedidos, ordens e estoque estão em ordem.</Empty> : (
            <ul className="alerts">
              {alerts.map((a) => (
                <li key={a.key}><button onClick={a.onClick}><Status value={a.tag} tone={a.tone === 'FALTA' || a.tone === 'Após entrega' || a.tone === 'Abaixo do mínimo' || a.tone === 'cancelado' ? 'bad' : 'warn'} /><span>{a.text}</span></button></li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel">
          <div className="panel-head"><h2>Progresso por linha</h2></div>
          {['L1', 'L2'].map((ln) => {
            const lp = lineProgress(ln);
            return (
              <div key={ln} className={'line-progress' + (app.line !== 'Todas' && app.line !== ln ? ' dim' : '')}>
                <div className="lp-head"><b>{ln} {LINHAS[ln]}</b><strong>{lp.p}%</strong></div>
                <Thread percent={lp.p} />
                <small className="muted">{lp.done} de {lp.planned} peças em {lp.n} {lp.n === 1 ? 'ordem aberta' : 'ordens abertas'}</small>
              </div>
            );
          })}
          <div className="resource-list">
            <h3>Recursos</h3>
            {data.recursos.map((r) => (
              <button key={r.codigo} className="resource-row" onClick={() => app.editResource(r)}>
                <b>{r.codigo}</b><span>{r.descricao}</span><Status value={r.status} />
              </button>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

/* ================================================================ Pedidos */
export function Pedidos() {
  const app = useApp();
  const { data, sit, products, lineMatch } = app;
  const [q, setQ] = useState('');
  const [prod, setProd] = useState('Todos');
  const [prio, setPrio] = useState('Todas');
  const [status, setStatus] = useState('Todos');
  const [onlyShort, setOnlyShort] = useState(false);
  const [details, setDetails] = useState<Details | null>(null);
  const [tab, setTab] = useState('Necessidades e estoque');

  const rows = data.pedidos.filter((p) => lineMatch(p.produto)
    && (!q || [p.numero, p.cliente, products[p.produto]?.descricao].join(' ').toLowerCase().includes(q.toLowerCase()))
    && (prod === 'Todos' || prod === p.produto) && (prio === 'Todas' || prio === p.prioridade)
    && (status === 'Todos' || (status === 'abertos' ? ['pendente', 'em_producao'].includes(p.status) : status === p.status))
    && (!onlyShort || sit.pedidos[p.numero]?.materiais_em_falta.length > 0))
    .sort((a, b) => b.numero.localeCompare(a.numero));

  const sel = app.selectedPedido;
  useEffect(() => {
    if (!sel || !data.pedidos.some((p) => p.numero === sel)) { setDetails(null); return; }
    request<Details>('/necessidades/' + sel).then(setDetails).catch(() => setDetails(null));
  }, [data, sel]);

  const ped = details?.pedido;
  const s = ped ? sit.pedidos[ped.numero] : null;
  const days = ped ? daysBetween(today(), ped.data_entrega) : 0;
  const canPlan = ped && ['pendente', 'em_producao'].includes(ped.status);

  return (
    <div className="split split-detail">
      <section className="panel">
        <div className="toolbar">
          <div className="input-search"><Search size={16} /><input aria-label="Buscar pedido ou cliente" placeholder="Buscar pedido, cliente ou produto" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select aria-label="Filtrar produto" value={prod} onChange={(e) => setProd(e.target.value)}><option value="Todos">Todos os produtos</option>{data.produtos.map((p) => <option key={p.codigo} value={p.codigo}>{p.descricao}</option>)}</select>
          <select aria-label="Filtrar prioridade" value={prio} onChange={(e) => setPrio(e.target.value)}><option value="Todas">Todas as prioridades</option>{PRIORIDADES.map((p) => <option key={p} value={p}>{label(p)}</option>)}</select>
          <select aria-label="Filtrar situação" value={status} onChange={(e) => setStatus(e.target.value)}><option value="Todos">Todas as situações</option><option value="abertos">Em aberto</option>{['pendente', 'em_producao', 'atendido', 'cancelado'].map((p) => <option key={p} value={p}>{label(p)}</option>)}</select>
          <label className="toggle"><input type="checkbox" checked={onlyShort} onChange={(e) => setOnlyShort(e.target.checked)} /> Só com falta</label>
          <span className="grow" />
          <button className="btn btn-quiet" onClick={() => download('pedidos')}><Download size={16} /> Exportar</button>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Pedido</th><th>Produto</th><th>Entrega</th><th>Situação</th><th>Materiais</th><th>Ordens</th><th><span className="sr">Editar</span></th></tr></thead>
            <tbody>
              {rows.map((p) => {
                const ps = sit.pedidos[p.numero];
                const open = ['pendente', 'em_producao'].includes(p.status);
                const days = daysBetween(today(), p.data_entrega);
                return (
                  <tr key={p.numero} className={'click-row' + (sel === p.numero ? ' selected' : '')} onClick={() => app.setSelectedPedido(p.numero)}>
                    <td><b>{p.numero}</b><small className="sub">{p.cliente}</small></td>
                    <td className="wrap">{products[p.produto]?.descricao}<small className="sub">{app.lineOf(p.produto)}, {p.quantidade} un.</small></td>
                    <td className="nowrap">{dt(p.data_entrega)}{open && <small className={'sub' + (days < 0 ? ' bad' : '')}>{days < 0 ? `vencido há ${-days} d` : days === 0 ? 'hoje' : `em ${days} d`}</small>}</td>
                    <td><Status value={p.status} />{p.prioridade === 'alta' && <small className="sub prio">prioridade alta</small>}</td>
                    <td><Status value={supplyOf(app, p.numero)} /></td>
                    <td className="nowrap">{ps?.ordens.length ? ps.ordens.join(', ') : open ? <Status value="Sem ordem" /> : '—'}</td>
                    <td><button className="btn btn-icon" title={`Editar ${p.numero}`} aria-label={`Editar ${p.numero}`} onClick={(e) => { e.stopPropagation(); app.editPedido(p); }}><Pencil size={15} /></button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <Empty action={<button className="btn btn-primary" onClick={app.newPedido}><Plus size={16} /> Novo pedido</button>}>Nenhum pedido com esses filtros.</Empty>}
        </div>
        <p className="table-foot muted">{rows.length} de {data.pedidos.length} pedidos</p>
      </section>

      <section className="panel detail" aria-live="polite">
        {!details || !ped ? <Empty>Selecione um pedido para ver estrutura, necessidades e roteiro.</Empty> : (
          <>
            <div className="detail-head">
              <div>
                <h2>{ped.numero}</h2>
                <p>{ped.cliente}</p>
              </div>
              <button className="btn" onClick={() => app.editPedido(ped)}><Pencil size={15} /> Editar pedido</button>
            </div>
            <dl className="facts">
              <div><dt>Produto</dt><dd>{products[ped.produto]?.descricao}</dd></div>
              <div><dt>Quantidade</dt><dd>{ped.quantidade} un.</dd></div>
              <div><dt>Linha</dt><dd>{app.lineOf(ped.produto)} {LINHAS[app.lineOf(ped.produto)]}</dd></div>
              <div><dt>Pedido em</dt><dd>{dt(ped.data_pedido)}</dd></div>
              <div><dt>Entrega</dt><dd>{dt(ped.data_entrega)}{canPlan && <small className={days < 0 ? 'bad' : ''}>{days < 0 ? `${-days} dias atrás` : days === 0 ? 'hoje' : `em ${days} dias`}</small>}</dd></div>
              <div><dt>Situação</dt><dd><Status value={ped.status} /> <Status value={ped.prioridade} tone={ped.prioridade === 'alta' ? 'warn' : 'mute'} /></dd></div>
            </dl>
            {s && (
              <div className="coverage">
                <div className="lp-head"><b>Cobertura por ordens</b><span>{s.ordens.length ? s.ordens.join(', ') : 'nenhuma ordem'}</span></div>
                <Thread percent={pct(s.quantidade_planejada, ped.quantidade)} text={`${s.quantidade_planejada} de ${ped.quantidade} planejadas`} tone={s.planejamento_incompleto ? 'bad' : undefined} />
                <Thread percent={pct(s.quantidade_produzida, ped.quantidade)} text={`${s.quantidade_produzida} de ${ped.quantidade} produzidas`} tone="ok" />
              </div>
            )}
            <div className="tabs" role="tablist">
              {['Estrutura do produto', 'Necessidades e estoque', 'Roteiro'].map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{t}</button>)}
            </div>
            {tab === 'Estrutura do produto' && <div className="table-wrap"><table className="compact"><thead><tr><th>Material</th><th>Descrição</th><th className="num">Consumo/un.</th><th className="num">Perda</th></tr></thead><tbody>{details.materiais.map((x) => <tr key={x.material}><td><b>{x.material}</b></td><td>{x.descricao}</td><td className="num">{fmt(x.por_unidade)} {x.unidade}</td><td className="num">{fmt(x.perda_percentual, 1)}%</td></tr>)}</tbody></table></div>}
            {tab === 'Necessidades e estoque' && <>
              <div className="table-wrap"><table className="compact needs"><thead><tr><th>Material</th><th className="num">Necessário</th><th className="num">Saldo livre</th><th className="num">Falta</th><th>Situação</th></tr></thead>
                <tbody>{details.materiais.map((x) => <tr key={x.material} className={x.falta > 0 ? 'row-bad' : ''}><td><b>{x.material}</b><small className="sub">{x.descricao}</small></td><td className="num">{fmt(x.necessario)} {x.unidade}</td><td className="num">{fmt(x.livre)} {x.unidade}</td><td className="num">{x.falta ? `${fmt(x.falta)} ${x.unidade}` : '—'}</td><td><Status value={x.situacao} /></td></tr>)}</tbody></table></div>
              {details.materiais.some((x) => x.falta > 0) && <p className="notice"><AlertTriangle size={16} /> Materiais em falta. Reposição em até {Math.max(...details.materiais.filter((x) => x.falta > 0).map((x) => x.prazo_reposicao_dias || 0))} dias; confira antes de liberar a produção.</p>}
            </>}
            {tab === 'Roteiro' && <ol className="route">{details.roteiro.map((r) => <li key={r.codigo} className={r.status !== 'disponivel' ? 'route-bad' : ''}><span className="route-n">{r.sequencia}</span><div><b>{r.codigo} {r.descricao}</b><small>{fmt(r.tempo_unitario_min)} min/un., {r.capacidade_horas_dia} h/dia, {fmt(r.tempo_unitario_min * ped.quantidade / 60, 1)} h para o pedido</small></div><Status value={r.status} /></li>)}</ol>}
            <div className="detail-actions">
              <button className="btn" disabled={!s?.ordens.length} onClick={() => s?.ordens[0] && app.openOrder(s.ordens[s.ordens.length - 1])}>Ver na programação</button>
              <button className="btn btn-primary" disabled={!canPlan} title={canPlan ? '' : `Pedido ${label(ped.status).toLowerCase()}`} onClick={() => app.orderForPedido(ped.numero)}><Plus size={16} /> Gerar ordem de produção</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

/* ================================================================ Estoque */
export function Estoque() {
  const app = useApp();
  const [q, setQ] = useState('');
  const rows = app.data.estoque.filter((s) => [s.material, app.mats[s.material]?.descricao].join(' ').toLowerCase().includes(q.toLowerCase()));
  const demand = useMemo(() => {
    const m: Record<string, string[]> = {};
    app.data.pedidos.filter((p) => p.status === 'pendente').forEach((p) => (app.sit.pedidos[p.numero]?.materiais_em_falta || []).forEach((c) => (m[c] ||= []).push(p.numero)));
    return m;
  }, [app.data, app.sit]);
  return (
    <section className="panel">
      <div className="toolbar">
        <div className="input-search"><Search size={16} /><input aria-label="Buscar material" placeholder="Buscar código ou material" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <span className="muted">Saldo livre = disponível menos reservado</span>
        <span className="grow" />
        <button className="btn btn-quiet" onClick={() => download('estoque')}><Download size={16} /> Exportar JSON</button>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Código</th><th>Material</th><th className="num">Disponível</th><th className="num">Reservado</th><th className="num">Saldo livre</th><th>Nível frente ao mínimo</th><th>Situação</th><th>Falta para</th><th><span className="sr">Ações</span></th></tr></thead>
          <tbody>
            {rows.map((s) => {
              const m = app.mats[s.material]; const low = s.quantidade_disponivel < s.estoque_minimo;
              return (
                <tr key={s.material} className={low ? 'row-bad' : ''}>
                  <td><b>{s.material}</b></td><td>{m?.descricao}<small className="sub">{label(m?.tipo)}, reposição em {m?.prazo_reposicao_dias} dias</small></td>
                  <td className="num">{fmt(s.quantidade_disponivel)} {m?.unidade_medida}</td><td className="num">{fmt(s.quantidade_reservada)}</td>
                  <td className="num"><b>{fmt(s.quantidade_disponivel - s.quantidade_reservada)}</b></td>
                  <td><Thread percent={pct(s.quantidade_disponivel, s.estoque_minimo * 2)} text={`mín. ${fmt(s.estoque_minimo)}`} tone={low ? 'bad' : undefined} /></td>
                  <td><Status value={low ? 'Abaixo do mínimo' : 'OK'} /></td>
                  <td>{demand[s.material]?.join(', ') || '—'}</td>
                  <td><button className="btn btn-sm" onClick={() => app.editStock(s)}>Editar</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ================================================================ Ordens */
export function Ordens() {
  const app = useApp();
  const { data, products, pedidos } = app;
  const [filter, setFilter] = useState('Todas');
  const [edit, setEdit] = useState<AnyRec | null>(null);
  const orders = data.ordens_producao.filter((o) => app.lineMatch(o.produto)).sort((a, b) => (CLOSED.includes(a.status) ? 1 : 0) - (CLOSED.includes(b.status) ? 1 : 0) || a.sequencia_programacao - b.sequencia_programacao);
  const risk = orders.filter((o) => !CLOSED.includes(o.status) && app.late(o));
  const visible = orders.filter((o) => filter === 'Todas' || (filter === 'Atrasada' ? risk.includes(o) : o.status === filter));
  const resetEdit = () => {
    const o = app.ordersByNum[app.selectedOrder];
    setEdit(o ? { ...o, recursos: (o.recursos_programados || products[o.produto]?.roteiro.map((r: AnyRec) => r.recurso) || []).join(', ') } : null);
  };
  useEffect(resetEdit, [data, app.selectedOrder]);

  const save = async () => {
    if (!edit) return;
    await app.act(() => request(`/ordens/${edit.numero}`, 'PATCH', {
      data_inicio_prevista: edit.data_inicio_prevista, data_fim_prevista: edit.data_fim_prevista, prioridade: edit.prioridade,
      status: edit.status, observacao: edit.observacao, recursos: String(edit.recursos).split(',').map((x) => x.trim().toUpperCase()).filter(Boolean),
    }), `Programação da ${edit.numero} salva`);
  };
  const move = (o: AnyRec, d: number) => app.act(() => request(`/ordens/${o.numero}/mover`, 'POST', { direcao: d }), 'Ordem reordenada');
  const ped = edit?.pedido ? pedidos[edit.pedido] : null;
  const editLate = ped && edit && edit.data_fim_prevista > ped.data_entrega;

  return (
    <div className="split split-detail">
      <section className="panel">
        <div className="toolbar">
          <div className="segmented" role="tablist" aria-label="Filtrar por situação">
            {['Todas', 'planejada', 'liberada', 'em_producao', 'concluida', 'Atrasada'].map((s) => (
              <button key={s} role="tab" aria-selected={filter === s} className={filter === s ? 'active' : ''} onClick={() => setFilter(s)}>
                {s === 'Atrasada' ? 'Após entrega' : label(s)} <b>{s === 'Todas' ? orders.length : s === 'Atrasada' ? risk.length : orders.filter((o) => o.status === s).length}</b>
              </button>
            ))}
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Seq.</th><th>Ordem</th><th>Produto</th><th>Início e fim</th><th>Entrega</th><th>Progresso</th><th>Situação</th><th><span className="sr">Mover</span></th></tr></thead>
            <tbody>
              {visible.map((o) => {
                const closed = CLOSED.includes(o.status); const late = !closed && app.late(o);
                return (
                  <tr key={o.numero} onClick={() => app.setSelectedOrder(o.numero)} className={'click-row' + (app.selectedOrder === o.numero ? ' selected' : '') + (closed ? ' row-closed' : '')}>
                    <td className="seq">{closed ? '—' : o.sequencia_programacao}</td>
                    <td><b>{o.numero}</b><small className="sub">{o.pedido || 'Para estoque'}</small></td>
                    <td className="wrap">{products[o.produto]?.descricao}<small className="sub">{app.lineOf(o.produto)}, {o.quantidade_planejada} un.</small></td>
                    <td className="nowrap" title={`${dt(o.data_inicio_prevista)} a ${dt(o.data_fim_prevista)}`}>{dts(o.data_inicio_prevista)} a {dts(o.data_fim_prevista)}</td>
                    <td className={'nowrap' + (late ? ' bad' : '')}>{o.pedido ? dts(pedidos[o.pedido]?.data_entrega) : '—'}</td>
                    <td><Thread percent={pct(o.quantidade_produzida, o.quantidade_planejada)} text={`${o.quantidade_produzida}/${o.quantidade_planejada}`} /></td>
                    <td><Status value={late ? 'Após entrega' : o.status} /></td>
                    <td><div className="move">
                      <button aria-label={'Subir ' + o.numero} disabled={closed} onClick={(e) => { e.stopPropagation(); move(o, -1); }}><ChevronUp size={17} /></button>
                      <button aria-label={'Descer ' + o.numero} disabled={closed} onClick={(e) => { e.stopPropagation(); move(o, 1); }}><ChevronDown size={17} /></button>
                    </div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visible.length === 0 && <Empty>Nenhuma ordem nesta situação.</Empty>}
        </div>
        <div className="chips">
          <span className="muted">Recursos</span>
          {data.recursos.map((r) => <button key={r.codigo} className={'chip' + (r.status !== 'disponivel' ? ' chip-bad' : '')} onClick={() => app.editResource(r)}><b>{r.codigo}</b> {r.descricao}</button>)}
        </div>
      </section>

      <section className="panel detail">
        {!edit ? <Empty action={<button className="btn btn-primary" onClick={() => app.newOrder()}><Plus size={16} /> Nova ordem</button>}>Selecione uma ordem para editar a programação.</Empty> : (
          <>
            <div className="detail-head">
              <div><h2>{edit.numero}</h2><p>{products[edit.produto]?.descricao}, {edit.pedido ? <button className="link" onClick={() => app.openPedido(edit.pedido)}>{edit.pedido} {ped?.cliente}</button> : 'reposição de estoque'}</p></div>
              <button className="btn" onClick={() => app.registerProgress(app.ordersByNum[edit.numero])}>Registrar produção</button>
            </div>
            <Thread percent={pct(edit.quantidade_produzida, edit.quantidade_planejada)} text={`${edit.quantidade_produzida} de ${edit.quantidade_planejada} produzidas`} />
            <h3 className="sub-head">Editar programação</h3>
            <div className="form-grid">
              <Field name="Início previsto"><input type="date" value={edit.data_inicio_prevista || ''} onChange={(e) => setEdit({ ...edit, data_inicio_prevista: e.target.value })} /></Field>
              <Field name="Fim previsto"><input type="date" value={edit.data_fim_prevista || ''} onChange={(e) => setEdit({ ...edit, data_fim_prevista: e.target.value })} /></Field>
              <Field name="Prioridade"><select value={edit.prioridade} onChange={(e) => setEdit({ ...edit, prioridade: e.target.value })}>{PRIORIDADES.map((p) => <option key={p} value={p}>{label(p)}</option>)}</select></Field>
              <Field name="Situação"><select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>{['planejada', 'liberada', 'em_producao', 'concluida', 'cancelada'].map((p) => <option key={p} value={p}>{label(p)}</option>)}</select></Field>
              <Field name="Recursos" wide hint="Códigos separados por vírgula, na ordem do roteiro"><input value={edit.recursos} onChange={(e) => setEdit({ ...edit, recursos: e.target.value })} /></Field>
              <Field name="Observação" wide><input value={edit.observacao || ''} onChange={(e) => setEdit({ ...edit, observacao: e.target.value })} /></Field>
            </div>
            {editLate && <p className="notice"><AlertTriangle size={16} /> O fim previsto ({dt(edit.data_fim_prevista)}) é depois da entrega do pedido ({dt(ped!.data_entrega)}).</p>}
            {(app.sit.ordens[edit.numero] || []).filter((a) => !a.startsWith('Previsão')).map((a) => <p key={a} className="notice notice-warn"><AlertTriangle size={16} /> {a.replace('manutencao', 'em manutenção').replace('inativo', 'inativo')}</p>)}
            <div className="detail-actions">
              <button className="btn" onClick={resetEdit}>Descartar alterações</button>
              <button className="btn btn-primary" onClick={save}><Save size={16} /> Salvar programação</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

/* ================================================================ Acompanhamento */
export function Acompanhamento() {
  const app = useApp();
  const { data, products } = app;
  const orders = data.ordens_producao.filter((o) => app.lineMatch(o.produto)).sort((a, b) => (CLOSED.includes(a.status) ? 1 : 0) - (CLOSED.includes(b.status) ? 1 : 0) || a.sequencia_programacao - b.sequencia_programacao);
  return (
    <div className="split split-wide">
      <section className="panel">
        <div className="panel-head"><h2>Produção por ordem</h2><span className="muted">Planejado, produzido, restante e prazo</span></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Ordem</th><th>Produto</th><th>Pedido</th><th className="num">Planejado</th><th className="num">Produzido</th><th className="num">Restante</th><th>Conclusão</th><th>Situação</th><th><span className="sr">Ações</span></th></tr></thead>
            <tbody>
              {orders.map((o) => {
                const p = pct(o.quantidade_produzida, o.quantidade_planejada); const closed = CLOSED.includes(o.status);
                return (
                  <tr key={o.numero} className={closed ? 'row-closed' : ''}>
                    <td><b>{o.numero}</b></td><td>{products[o.produto]?.descricao}<small className="sub">{app.lineOf(o.produto)}</small></td>
                    <td>{o.pedido ? <button className="link" onClick={() => app.openPedido(o.pedido)}>{o.pedido}</button> : '—'}</td>
                    <td className="num">{o.quantidade_planejada}</td><td className="num">{o.quantidade_produzida}</td><td className="num">{Math.max(0, o.quantidade_planejada - o.quantidade_produzida)}</td>
                    <td><Thread percent={p} text={p + '%'} /></td>
                    <td><Status value={!closed && app.late(o) ? 'Após entrega' : o.status} /></td>
                    <td><button className="btn btn-sm" disabled={o.status === 'cancelada'} onClick={() => app.registerProgress(o)}>Atualizar</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><h2>Recursos produtivos</h2></div>
        <div className="resource-list">
          {data.recursos.map((r) => {
            const using = data.ordens_producao.filter((o) => !CLOSED.includes(o.status) && (o.recursos_programados || products[o.produto]?.roteiro.map((x: AnyRec) => x.recurso) || []).includes(r.codigo));
            return (
              <button key={r.codigo} className="resource-row tall" onClick={() => app.editResource(r)}>
                <b>{r.codigo}</b>
                <span>{r.descricao}<small>{label(r.tipo)}, {r.capacidade_horas_dia} h/dia, {using.length} {using.length === 1 ? 'ordem aberta' : 'ordens abertas'}</small></span>
                <Status value={r.status} />
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
