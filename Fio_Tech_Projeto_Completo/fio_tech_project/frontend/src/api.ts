export type AnyRec = Record<string, any>;
export type Dataset = {
  produtos: AnyRec[]; materiais: AnyRec[]; estrutura_produtos: AnyRec[]; estoque: AnyRec[];
  recursos: AnyRec[]; pedidos: AnyRec[]; ordens_producao: AnyRec[];
};
export type PedidoSituacao = {
  materiais_em_falta: string[]; recursos_bloqueados: string[]; ordens: string[];
  quantidade_planejada: number; quantidade_produzida: number; sem_ordem: boolean;
  planejamento_incompleto: boolean; ordens_apos_entrega: string[];
};
export type Situacao = { pedidos: Record<string, PedidoSituacao>; ordens: Record<string, string[]> };
export type Need = {
  material: string; descricao: string; unidade: string; por_unidade: number; perda_percentual: number;
  necessario: number; livre: number; disponivel: number; reservado: number; falta: number;
  situacao: string; prazo_reposicao_dias: number | null;
};
export type Details = { pedido: AnyRec; materiais: Need[]; roteiro: AnyRec[]; situacao: PedidoSituacao };

/** Erro da API com as restrições (HTTP 409) separadas da mensagem. */
export class ApiError extends Error {
  status: number; restricoes: string[];
  constructor(message: string, status: number, restricoes: string[] = []) {
    super(message); this.status = status; this.restricoes = restricoes;
  }
}

export async function request<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api' + path, {
      method, headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Sem conexão com a API. Confira se o back-end está rodando na porta 8000.', 0);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const info = json.detail;
    if (info && typeof info === 'object' && !Array.isArray(info)) {
      throw new ApiError(info.mensagem || 'Operação não concluída', res.status, info.restricoes || []);
    }
    if (Array.isArray(info)) throw new ApiError(info.map((x: AnyRec) => x.msg).join('; '), res.status);
    throw new ApiError(typeof info === 'string' ? info : `Falha HTTP ${res.status}`, res.status);
  }
  return json as T;
}

const LABELS: Record<string, string> = {
  pendente: 'Pendente', em_producao: 'Em produção', atendido: 'Atendido', cancelado: 'Cancelado',
  planejada: 'Planejada', liberada: 'Liberada', concluida: 'Concluída', cancelada: 'Cancelada',
  alta: 'Alta', normal: 'Normal', baixa: 'Baixa', manutencao: 'Manutenção', disponivel: 'Disponível',
  inativo: 'Inativo', maquina: 'Máquina', equipe: 'Equipe', materia_prima: 'Matéria-prima',
  componente: 'Componente', embalagem: 'Embalagem',
};
export const label = (v: unknown) => LABELS[String(v)] || String(v ?? '—');
export const fmt = (n: number, digits = 3) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: digits }).format(n);
export const dt = (x?: string | null) => (x ? x.split('-').reverse().join('/') : '—');
/** Data curta dd/mm, com o ano só quando difere do ano corrente de referência. */
export const dts = (x?: string | null) => (x ? x.slice(8, 10) + '/' + x.slice(5, 7) : '—');
export const pct = (n: number, d: number) => (d ? Math.min(100, Math.round((n / d) * 100)) : 0);
export const today = () => {
  const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};
export const addDays = (iso: string, days: number) => {
  const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000);

export const PRIORIDADES = ['alta', 'normal', 'baixa'];
export const LINHAS: Record<string, string> = { L1: 'Vestuário', L2: 'Acessórios' };
