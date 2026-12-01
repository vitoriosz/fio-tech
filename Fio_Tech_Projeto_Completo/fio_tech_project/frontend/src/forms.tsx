import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Plus, Trash2 } from 'lucide-react';
import { ApiError, AnyRec, LINHAS, PRIORIDADES, Need, addDays, dt, fmt, label, request, today } from './api';
import { Field, Modal, Status } from './ui';
import { OrderPrefill, useApp } from './store';

/* ------------------------------------------------------------------ pedido */
export function PedidoForm({ pedido, onClose }: { pedido?: AnyRec; onClose: () => void }) {
  const app = useApp();
  const editing = !!pedido;
  const sit = pedido ? app.sit.pedidos[pedido.numero] : undefined;
  const hasOrders = !!sit?.ordens.length;
  const activeProducts = app.data.produtos.filter((p) => p.ativo !== false);
  const [f, setF] = useState<AnyRec>(() => pedido ? { ...pedido } : {
    cliente: '', produto: activeProducts[0]?.codigo || '', quantidade: '', data_pedido: today(),
    data_entrega: addDays(today(), 21), prioridade: 'normal',
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ materiais: Need[]; roteiro: AnyRec[] } | null>(null);
  const clients = useMemo(() => [...new Set(app.data.pedidos.map((p) => p.cliente))].sort(), [app.data]);
  const set = (k: string, v: unknown) => { setF((x) => ({ ...x, [k]: v })); setErr(''); };
  const qty = Number(f.quantidade);

  // Conferência de materiais e recursos enquanto o pedido é digitado
  useEffect(() => {
    if (!f.produto || !(qty > 0)) { setPreview(null); return; }
    const t = setTimeout(() => {
      request(`/necessidades-produto/${f.produto}/${Math.round(qty)}`).then(setPreview).catch(() => setPreview(null));
    }, 250);
    return () => clearTimeout(t);
  }, [f.produto, qty]);

  const problems = (() => {
    const out: string[] = [];
    if (!String(f.cliente || '').trim()) out.push('Informe o cliente.');
    if (!(qty > 0) || !Number.isInteger(qty)) out.push('A quantidade deve ser um número inteiro maior que zero.');
    if (!f.data_entrega) out.push('Informe a data de entrega.');
    else if (f.data_pedido && f.data_entrega < f.data_pedido) out.push('A entrega não pode ser antes da data do pedido.');
    return out;
  })();

  async function save() {
    if (problems.length) { setErr(problems.join(' ')); return; }
    setBusy(true); setErr('');
    const body = {
      cliente: f.cliente, produto: f.produto, quantidade: qty, data_pedido: f.data_pedido,
      data_entrega: f.data_entrega, prioridade: f.prioridade, ...(editing ? { status: f.status } : {}),
    };
    try {
      if (editing) {
        const r = await request<AnyRec>(`/pedidos/${pedido!.numero}`, 'PATCH', body);
        await app.act(async () => r, () => r.efeitos?.length ? `Pedido salvo. ${r.efeitos.join('; ')}.` : 'Pedido salvo');
      } else {
        const r = await request<AnyRec>('/pedidos', 'POST', body);
        await app.act(async () => r, `Pedido ${r.numero} cadastrado`);
        app.openPedido(r.numero);
      }
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }

  async function remove() {
    if (!window.confirm(`Excluir o pedido ${pedido!.numero}? Esta ação não pode ser desfeita.`)) return;
    const ok = await app.act(() => request(`/pedidos/${pedido!.numero}`, 'DELETE'), `Pedido ${pedido!.numero} excluído`);
    if (ok) { app.setSelectedPedido(''); onClose(); }
  }

  const prod = app.products[f.produto];
  const short = preview?.materiais.filter((m) => m.falta > 0) || [];
  const blocked = preview?.roteiro.filter((r) => r.status !== 'disponivel') || [];
  const leadTime = Math.max(0, ...short.map((m) => m.prazo_reposicao_dias || 0));

  return (
    <Modal title={editing ? `Editar pedido ${pedido!.numero}` : 'Novo pedido'} subtitle={editing ? pedido!.cliente : 'O pedido entra como pendente e aparece na visão geral, na consulta de pedidos e na geração de ordens.'} onClose={onClose} size="wide">
      <div className="form-split">
        <div className="form-grid">
          <Field name="Cliente" wide>
            <input list="clientes" value={f.cliente} maxLength={80} placeholder="Nome do cliente" onChange={(e) => set('cliente', e.target.value)} />
            <datalist id="clientes">{clients.map((c) => <option key={c} value={c} />)}</datalist>
          </Field>
          <Field name="Produto" wide hint={hasOrders ? `Bloqueado: o pedido já tem ${sit!.ordens.join(', ')}.` : prod ? `Linha ${prod.linha_producao} (${LINHAS[prod.linha_producao]}), lote mínimo de ${prod.lote_minimo} un.` : undefined}>
            <select value={f.produto} disabled={hasOrders} onChange={(e) => set('produto', e.target.value)}>
              {activeProducts.map((p) => <option key={p.codigo} value={p.codigo}>{p.codigo} {p.descricao}</option>)}
            </select>
          </Field>
          <Field name="Quantidade" hint={editing && sit && sit.quantidade_planejada > 0 ? `${sit.quantidade_planejada} un. já planejadas em ordens` : undefined}>
            <input type="number" min={1} step={1} inputMode="numeric" value={f.quantidade} onChange={(e) => set('quantidade', e.target.value)} />
          </Field>
          <Field name="Prioridade">
            <select value={f.prioridade} onChange={(e) => set('prioridade', e.target.value)}>{PRIORIDADES.map((p) => <option key={p} value={p}>{label(p)}</option>)}</select>
          </Field>
          <Field name="Data do pedido">
            <input type="date" value={f.data_pedido} onChange={(e) => set('data_pedido', e.target.value)} />
          </Field>
          <Field name="Data de entrega">
            <input type="date" value={f.data_entrega} min={f.data_pedido} onChange={(e) => set('data_entrega', e.target.value)} />
          </Field>
          {editing && (
            <Field name="Situação" wide hint={f.status === 'cancelado' && pedido!.status !== 'cancelado' && hasOrders ? 'As ordens planejadas ou liberadas deste pedido também serão canceladas.' : undefined}>
              <select value={f.status} onChange={(e) => set('status', e.target.value)}>
                {['pendente', 'em_producao', 'atendido', 'cancelado'].map((p) => <option key={p} value={p}>{label(p)}</option>)}
              </select>
            </Field>
          )}
        </div>
        <aside className="preview" aria-live="polite">
          <h3>Conferência de estoque</h3>
          {!preview ? <p className="muted">Informe produto e quantidade para conferir materiais e recursos.</p> : (
            <>
              {short.length === 0
                ? <p className="preview-ok"><Check size={16} /> Os {preview.materiais.length} materiais têm saldo livre suficiente.</p>
                : <>
                  <p className="preview-bad"><AlertTriangle size={16} /> Faltam {short.length} {short.length === 1 ? 'material' : 'materiais'}</p>
                  <ul className="preview-list">{short.map((m) => <li key={m.material}><b>{m.material}</b> {m.descricao}<span>{fmt(m.falta)} {m.unidade}</span></li>)}</ul>
                  <p className="muted">Reposição mais longa: {leadTime} dias.</p>
                </>}
              {blocked.length > 0 && <p className="preview-bad"><AlertTriangle size={16} /> {blocked.map((r) => `${r.codigo} ${r.descricao}`).join(', ')} em {label(blocked[0].status).toLowerCase()}</p>}
              <p className="muted">O pedido pode ser salvo mesmo assim. As restrições voltam a ser conferidas ao gerar a ordem.</p>
            </>
          )}
        </aside>
      </div>
      {err && <div className="form-error" role="alert"><AlertTriangle size={16} />{err}</div>}
      <footer className="modal-foot">
        {editing && !hasOrders && <button className="btn btn-danger-quiet" onClick={remove}><Trash2 size={16} /> Excluir pedido</button>}
        <span className="grow" />
        <button className="btn" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" disabled={busy} onClick={save}>{editing ? 'Salvar pedido' : <><Plus size={16} /> Cadastrar pedido</>}</button>
      </footer>
    </Modal>
  );
}

/* ------------------------------------------------------------------ ordem */
export function OrderForm({ prefill, onClose }: { prefill: Partial<OrderPrefill>; onClose: () => void }) {
  const app = useApp();
  const first = app.data.produtos[0]?.codigo || '';
  const [f, setF] = useState<AnyRec>({
    pedido: '', produto: first, quantidade_planejada: app.products[first]?.lote_minimo || 50,
    data_inicio_prevista: today(), data_fim_prevista: addDays(today(), 7), prioridade: 'normal', ...prefill,
  });
  const [restr, setRestr] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const set = (patch: AnyRec) => { setF((x) => ({ ...x, ...patch })); setRestr([]); setErr(''); };
  const eligible = app.data.pedidos.filter((p) => ['pendente', 'em_producao'].includes(p.status) || p.numero === f.pedido);
  const ped = f.pedido ? app.pedidos[f.pedido] : null;
  const sit = ped ? app.sit.pedidos[ped.numero] : null;

  async function submit(force: boolean) {
    setErr('');
    try {
      const r = await request<AnyRec>('/ordens', 'POST', { ...f, pedido: f.pedido || null, quantidade_planejada: Number(f.quantidade_planejada), confirmar_restricoes: force });
      await app.act(async () => r, 'Ordem criada');
      app.openOrder(r.numero);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) { setRestr(e.restricoes); return; }
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <Modal title="Gerar ordem de produção" subtitle={ped ? `${ped.numero}, ${ped.cliente}: ${ped.quantidade} un. com entrega em ${dt(ped.data_entrega)}` : 'Ordem para reposição de estoque'} onClose={onClose}>
      <div className="form-grid">
        <Field name="Pedido" wide hint={sit && sit.ordens.length ? `Já planejado: ${sit.quantidade_planejada} de ${ped!.quantidade} un. (${sit.ordens.join(', ')})` : undefined}>
          <select value={f.pedido} onChange={(e) => {
            const p = app.pedidos[e.target.value];
            set(p ? { pedido: p.numero, produto: p.produto, quantidade_planejada: p.quantidade, prioridade: p.prioridade, data_fim_prevista: p.data_entrega } : { pedido: '' });
          }}>
            <option value="">Sem pedido (reposição de estoque)</option>
            {eligible.map((p) => <option key={p.numero} value={p.numero}>{p.numero} {p.cliente} ({app.products[p.produto]?.descricao})</option>)}
          </select>
        </Field>
        <Field name="Produto" wide>
          <select value={f.produto} disabled={!!f.pedido} onChange={(e) => set({ produto: e.target.value, quantidade_planejada: app.products[e.target.value]?.lote_minimo || 50 })}>
            {app.data.produtos.map((p) => <option key={p.codigo} value={p.codigo}>{p.codigo} {p.descricao}</option>)}
          </select>
        </Field>
        <Field name="Quantidade planejada" hint={`Lote mínimo: ${app.products[f.produto]?.lote_minimo ?? '—'} un.`}>
          <input type="number" min={app.products[f.produto]?.lote_minimo || 1} value={f.quantidade_planejada} onChange={(e) => set({ quantidade_planejada: e.target.value })} />
        </Field>
        <Field name="Prioridade">
          <select value={f.prioridade} onChange={(e) => set({ prioridade: e.target.value })}>{PRIORIDADES.map((p) => <option key={p} value={p}>{label(p)}</option>)}</select>
        </Field>
        <Field name="Início previsto"><input type="date" value={f.data_inicio_prevista} onChange={(e) => set({ data_inicio_prevista: e.target.value })} /></Field>
        <Field name="Fim previsto"><input type="date" value={f.data_fim_prevista} onChange={(e) => set({ data_fim_prevista: e.target.value })} /></Field>
      </div>
      {restr.length > 0 && (
        <div className="restrictions" role="alert">
          <p><AlertTriangle size={16} /> A ordem tem {restr.length} {restr.length === 1 ? 'restrição' : 'restrições'}. Confirme para criar mesmo assim.</p>
          <ul>{restr.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
      )}
      {err && <div className="form-error" role="alert"><AlertTriangle size={16} />{err}</div>}
      <footer className="modal-foot">
        <span className="grow" />
        <button className="btn" onClick={onClose}>Cancelar</button>
        {restr.length > 0
          ? <button className="btn btn-warn" onClick={() => submit(true)}>Confirmar mesmo com restrições</button>
          : <button className="btn btn-primary" onClick={() => submit(false)}><Plus size={16} /> Criar ordem</button>}
      </footer>
    </Modal>
  );
}

/* ------------------------------------------------------------------ estoque, recurso, progresso */
export function StockForm({ item, onClose }: { item: AnyRec; onClose: () => void }) {
  const app = useApp();
  const [f, setF] = useState<AnyRec>({ ...item });
  const unit = app.mats[item.material]?.unidade_medida;
  const fields = [['quantidade_disponivel', 'Disponível'], ['quantidade_reservada', 'Reservado'], ['estoque_minimo', 'Estoque mínimo']] as const;
  return (
    <Modal title={`Atualizar estoque de ${item.material}`} subtitle={app.mats[item.material]?.descricao} onClose={onClose}>
      <div className="form-grid three">
        {fields.map(([k, n]) => (
          <Field key={k} name={n} hint={unit}>
            <input type="number" min={0} step="0.001" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
          </Field>
        ))}
      </div>
      <p className="muted pad">Saldo livre depois de salvar: <b>{fmt(Number(f.quantidade_disponivel) - Number(f.quantidade_reservada))} {unit}</b></p>
      <footer className="modal-foot">
        <span className="grow" />
        <button className="btn" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" onClick={async () => {
          const ok = await app.act(() => request('/estoque/' + item.material, 'PATCH', {
            quantidade_disponivel: Number(f.quantidade_disponivel), quantidade_reservada: Number(f.quantidade_reservada), estoque_minimo: Number(f.estoque_minimo),
          }), `Estoque de ${item.material} salvo`);
          if (ok) onClose();
        }}>Salvar estoque</button>
      </footer>
    </Modal>
  );
}

export function ResourceForm({ item, onClose }: { item: AnyRec; onClose: () => void }) {
  const app = useApp();
  const [status, setStatus] = useState(item.status);
  const affected = app.data.ordens_producao.filter((o) => !['concluida', 'cancelada'].includes(o.status) && (o.recursos_programados || app.products[o.produto]?.roteiro.map((r: AnyRec) => r.recurso) || []).includes(item.codigo));
  return (
    <Modal title={`Recurso ${item.codigo}`} subtitle={`${item.descricao}, ${item.capacidade_horas_dia} h/dia`} onClose={onClose}>
      <div className="form-grid">
        <Field name="Situação" wide hint={affected.length ? `Usado por ${affected.map((o) => o.numero).join(', ')}` : 'Nenhuma ordem aberta usa este recurso.'}>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {['disponivel', 'manutencao', 'inativo'].map((s) => <option key={s} value={s}>{label(s)}</option>)}
          </select>
        </Field>
      </div>
      <footer className="modal-foot">
        <span className="grow" />
        <button className="btn" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" onClick={async () => { if (await app.act(() => request('/recursos/' + item.codigo, 'PATCH', { status }), `Recurso ${item.codigo} salvo`)) onClose(); }}>Salvar recurso</button>
      </footer>
    </Modal>
  );
}

export function ProgressForm({ order, onClose }: { order: AnyRec; onClose: () => void }) {
  const app = useApp();
  const [f, setF] = useState<AnyRec>({ ...order });
  const qty = Number(f.quantidade_produzida);
  // Status acompanha a quantidade: produzir numa ordem planejada/liberada a coloca em produção.
  const setQty = (v: string) => {
    const n = Number(v);
    setF((x) => ({ ...x, quantidade_produzida: v, status: n > 0 && ['planejada', 'liberada'].includes(x.status) ? 'em_producao' : x.status }));
  };
  return (
    <Modal title={`Registrar produção da ${order.numero}`} subtitle={`${app.products[order.produto]?.descricao}${order.pedido ? `, pedido ${order.pedido}` : ''}`} onClose={onClose}>
      <div className="form-grid">
        <Field name={`Quantidade produzida (de ${order.quantidade_planejada})`}>
          <input type="number" min={0} max={order.quantidade_planejada} value={f.quantidade_produzida} onChange={(e) => setQty(e.target.value)} />
        </Field>
        <Field name="Situação">
          <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
            {['planejada', 'liberada', 'em_producao', 'concluida'].map((p) => <option key={p} value={p} disabled={qty > 0 && ['planejada', 'liberada'].includes(p)}>{label(p)}</option>)}
          </select>
        </Field>
        {f.status === 'concluida' && <Field name="Data de conclusão" hint="Em branco, usa a data de hoje."><input type="date" value={f.data_conclusao || ''} onChange={(e) => setF({ ...f, data_conclusao: e.target.value || null })} /></Field>}
        <Field name="Observação" wide><input value={f.observacao || ''} onChange={(e) => setF({ ...f, observacao: e.target.value })} placeholder="Refugo, parada, ajuste de máquina" /></Field>
      </div>
      <footer className="modal-foot">
        <span className="grow" />
        <button className="btn" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary" onClick={async () => {
          const ok = await app.act(() => request<AnyRec>(`/ordens/${order.numero}/progresso`, 'POST', {
            quantidade_produzida: qty, status: f.status, data_conclusao: f.status === 'concluida' ? f.data_conclusao : null, observacao: f.observacao,
          }), (r) => r.efeito ? `Produção registrada. ${r.efeito}.` : 'Produção registrada');
          if (ok) onClose();
        }}>Salvar progresso</button>
      </footer>
    </Modal>
  );
}

export { Status };
