import { createContext, useContext } from 'react';
import type { AnyRec, Dataset, Situacao } from './api';

export type Section = 'visao' | 'pedidos' | 'estoque' | 'ordens' | 'acompanhamento';
export const SECTION_LABEL: Record<Section, string> = {
  visao: 'Visão geral', pedidos: 'Pedidos', estoque: 'Estoque', ordens: 'Ordens de produção', acompanhamento: 'Acompanhamento',
};

export type OrderPrefill = { pedido: string; produto: string; quantidade_planejada: number; data_inicio_prevista: string; data_fim_prevista: string; prioridade: string };

export type Ctx = {
  data: Dataset; sit: Situacao; line: string;
  products: Record<string, AnyRec>; mats: Record<string, AnyRec>; pedidos: Record<string, AnyRec>; stock: Record<string, AnyRec>;
  ordersByNum: Record<string, AnyRec>;
  lineOf: (produto: string) => string; lineMatch: (produto: string) => boolean;
  go: (s: Section) => void;
  selectedPedido: string; setSelectedPedido: (n: string) => void;
  selectedOrder: string; setSelectedOrder: (n: string) => void;
  openPedido: (n: string) => void; openOrder: (n: string) => void;
  /** Executa uma chamada à API, mostra o retorno e recarrega os dados. */
  act: <T>(fn: () => Promise<T>, success?: string | ((r: T) => string)) => Promise<T | null>;
  newPedido: () => void; editPedido: (p: AnyRec) => void;
  newOrder: (prefill?: Partial<OrderPrefill>) => void; orderForPedido: (numero: string) => void;
  editStock: (s: AnyRec) => void; editResource: (r: AnyRec) => void; registerProgress: (o: AnyRec) => void;
  late: (o: AnyRec) => boolean;
};

export const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => useContext(AppCtx)!;
