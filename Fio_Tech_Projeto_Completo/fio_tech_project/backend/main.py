"""Fio Tech – API FastAPI, regras de PCP e persistência SQLite."""
from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
import json
import os

from fastapi import FastAPI, HTTPException, Depends, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import create_engine, String, JSON, select
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, Session, sessionmaker

BASE = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get('FIO_DB_PATH', str(BASE / 'fio_tech.sqlite3')))
DATA_DIR = Path(os.environ.get('FIO_DATA_DIR', str(BASE / 'data')))
engine = create_engine(f'sqlite:///{DB_PATH}', connect_args={'check_same_thread': False})
SessionLocal = sessionmaker(engine, expire_on_commit=False)

SOURCES = {
    'produtos': 'codigo', 'materiais': 'codigo', 'estrutura_produtos': 'produto', 'estoque': 'material',
    'recursos': 'codigo', 'pedidos': 'numero', 'ordens_producao': 'numero',
}
PRIORIDADES = ('alta', 'normal', 'baixa')
STATUS_PEDIDO = ('pendente', 'em_producao', 'atendido', 'cancelado')
STATUS_ORDEM = ('planejada', 'liberada', 'em_producao', 'concluida', 'cancelada')
ORDEM_ENCERRADA = ('concluida', 'cancelada')


class Base(DeclarativeBase):
    pass


class Record(Base):
    __tablename__ = 'records'
    key: Mapped[str] = mapped_column(String, primary_key=True)
    kind: Mapped[str] = mapped_column(String, index=True)
    data: Mapped[dict] = mapped_column(JSON, nullable=False)


# ---------------------------------------------------------------- persistência
def load_seed(db: Session):
    if db.scalar(select(Record.key).limit(1)):
        return
    for kind, keyfield in SOURCES.items():
        path = DATA_DIR / f'{kind}.json'
        if not path.exists():
            raise RuntimeError(f'JSON obrigatório ausente: {path}')
        objs = json.loads(path.read_text(encoding='utf-8'))
        if not isinstance(objs, list):
            raise RuntimeError(f'{path.name} deve conter um array')
        for row in objs:
            db.add(Record(key=f'{kind}:{row[keyfield]}', kind=kind, data=row))
    db.commit()


def collect(db: Session) -> dict[str, list[dict]]:
    ret = {name: [] for name in SOURCES}
    for rec in db.scalars(select(Record).order_by(Record.key)):
        ret[rec.kind].append(dict(rec.data))
    return ret


def find(db: Session, kind: str, key: str) -> Record:
    item = db.get(Record, f'{kind}:{key}')
    if not item:
        raise HTTPException(404, f'{kind} {key} não encontrado')
    return item


def store(db: Session, rec: Record, data: dict, commit: bool = True):
    rec.data = data
    db.add(rec)
    if commit:
        db.commit()


STATUS_TEXTO = {'pendente': 'pendente', 'em_producao': 'em produção', 'atendido': 'atendido', 'cancelado': 'cancelado'}


def num_br(x: float) -> str:
    """80.6 -> '80,6'; 80.0 -> '80'."""
    return f'{x:.3f}'.rstrip('0').rstrip('.').replace('.', ',')


def next_number(rows: list[dict], prefix: str) -> str:
    nums = [int(r['numero'].split('-')[-1]) for r in rows if str(r.get('numero', '')).split('-')[-1].isdigit()]
    return f'{prefix}-{max(nums, default=0) + 1:04d}'


# ---------------------------------------------------------------- regras de PCP
def inventory_rows(data, product, qty):
    prod = next((p for p in data['produtos'] if p['codigo'] == product), None)
    if not prod:
        raise HTTPException(404, 'Produto não encontrado')
    structure = next((s for s in data['estrutura_produtos'] if s['produto'] == product), None)
    if not structure:
        raise HTTPException(422, 'Produto sem estrutura')
    mats = {m['codigo']: m for m in data['materiais']}
    stocks = {s['material']: s for s in data['estoque']}
    rows = []
    for c in structure['componentes']:
        m = mats[c['material']]
        stock = stocks[c['material']]
        need = Decimal(str(qty)) * Decimal(str(c['quantidade'])) * (Decimal(1) + Decimal(str(c.get('perda_percentual') or 0)) / Decimal(100))
        need = float(need.quantize(Decimal('0.001'), rounding=ROUND_HALF_UP))
        free = round(stock['quantidade_disponivel'] - stock['quantidade_reservada'], 3)
        lack = round(max(0, need - free), 3)
        rows.append(dict(
            material=m['codigo'], descricao=m['descricao'], unidade=m['unidade_medida'], por_unidade=c['quantidade'],
            perda_percentual=c.get('perda_percentual') or 0, necessario=need, disponivel=stock['quantidade_disponivel'],
            reservado=stock['quantidade_reservada'], livre=free, falta=lack, situacao='FALTA' if lack > 0 else 'OK',
            prazo_reposicao_dias=m['prazo_reposicao_dias'],
        ))
    return rows


def resources_for(data, product):
    p = next(p for p in data['produtos'] if p['codigo'] == product)
    rm = {r['codigo']: r for r in data['recursos']}
    return [dict(**rm[x['recurso']], sequencia=x['sequencia'], tempo_unitario_min=x['tempo_unitario_min'])
            for x in sorted(p['roteiro'], key=lambda x: x['sequencia'])]


def orders_of(data, pedido: str, active_only=False):
    return [o for o in data['ordens_producao'] if o['pedido'] == pedido and (not active_only or o['status'] != 'cancelada')]


def order_alerts(data, order):
    alerts = []
    if order['pedido'] and order['status'] not in ORDEM_ENCERRADA:
        ped = next((p for p in data['pedidos'] if p['numero'] == order['pedido']), None)
        if ped and order['data_fim_prevista'] > ped['data_entrega']:
            alerts.append('Previsão após o prazo de entrega')
        if ped and ped['status'] == 'cancelado':
            alerts.append('Pedido cancelado')
    resource_map = {r['codigo']: r for r in data['recursos']}
    resource_codes = order.get('recursos_programados') or [r['codigo'] for r in resources_for(data, order['produto'])]
    if order['status'] not in ORDEM_ENCERRADA:
        for code in resource_codes:
            r = resource_map.get(code)
            if r and r['status'] != 'disponivel':
                alerts.append(f"Recurso {r['codigo']} {r['status']}")
    return alerts


def pedido_situation(data, ped):
    """Situação consolidada de um pedido, usada pela visão geral, pedidos e ordens."""
    rows = inventory_rows(data, ped['produto'], ped['quantidade'])
    blocked = [r['codigo'] for r in resources_for(data, ped['produto']) if r['status'] != 'disponivel']
    ops = orders_of(data, ped['numero'], active_only=True)
    planned = sum(o['quantidade_planejada'] for o in ops)
    produced = sum(o['quantidade_produzida'] for o in ops)
    open_ops = [o for o in ops if o['status'] not in ORDEM_ENCERRADA]
    late = [o['numero'] for o in open_ops if o['data_fim_prevista'] > ped['data_entrega']]
    return dict(
        materiais_em_falta=[r['material'] for r in rows if r['falta'] > 0],
        recursos_bloqueados=blocked,
        ordens=[o['numero'] for o in ops],
        quantidade_planejada=planned,
        quantidade_produzida=produced,
        sem_ordem=ped['status'] in ('pendente', 'em_producao') and not ops,
        planejamento_incompleto=ped['status'] in ('pendente', 'em_producao') and 0 < planned < ped['quantidade'],
        ordens_apos_entrega=late,
    )


def sync_pedido(db: Session, numero: str | None) -> str | None:
    """Mantém o status do pedido coerente com as ordens ligadas a ele.

    Pedidos cancelados não são alterados. Devolve uma descrição do efeito, se houve.
    """
    if not numero:
        return None
    rec = db.get(Record, f'pedidos:{numero}')
    if not rec or rec.data['status'] == 'cancelado':
        return None
    data = collect(db)
    ops = orders_of(data, numero, active_only=True)
    current = rec.data['status']
    if ops and all(o['status'] == 'concluida' for o in ops):
        new = 'atendido'
    elif any(o['status'] == 'em_producao' or o['quantidade_produzida'] > 0 for o in ops):
        new = 'em_producao'
    elif current in ('em_producao', 'atendido'):
        new = 'pendente'
    else:
        new = current
    if new != current:
        store(db, rec, {**rec.data, 'status': new})
        return f'{numero} passou para {STATUS_TEXTO[new]}'
    return None


def validate_seed(data):
    codes = {k: set(r[SOURCES[k]] for r in rows) for k, rows in data.items()}
    for k, rows in data.items():
        if len(codes[k]) != len(rows):
            raise ValueError(f'Códigos duplicados em {k}')
    for prod in data['produtos']:
        for step in prod['roteiro']:
            if step['recurso'] not in codes['recursos']:
                raise ValueError('Recurso inexistente')
    for e in data['estrutura_produtos']:
        if e['produto'] not in codes['produtos']:
            raise ValueError('Estrutura sem produto')
        for c in e['componentes']:
            if c['material'] not in codes['materiais']:
                raise ValueError('Estrutura sem material')
    for e in data['estoque']:
        if e['material'] not in codes['materiais'] or e['quantidade_reservada'] > e['quantidade_disponivel']:
            raise ValueError('Estoque inválido')
    if {e['produto'] for e in data['estrutura_produtos']} != codes['produtos']:
        raise ValueError('Falta estrutura')
    if {e['material'] for e in data['estoque']} != codes['materiais']:
        raise ValueError('Falta estoque')
    for ped in data['pedidos']:
        if ped['produto'] not in codes['produtos']:
            raise ValueError(f"Pedido {ped['numero']} com produto inexistente")
    for op in data['ordens_producao']:
        if op['produto'] not in codes['produtos']:
            raise ValueError('OP sem produto')
        if op['pedido']:
            ped = next((p for p in data['pedidos'] if p['numero'] == op['pedido']), None)
            if not ped or ped['produto'] != op['produto']:
                raise ValueError('OP/pedido incompatíveis')
        if op['status'] == 'concluida' and (not op['data_conclusao'] or op['quantidade_produzida'] <= 0):
            raise ValueError('Conclusão inválida')
        if op['status'] in ('planejada', 'liberada') and op['quantidade_produzida']:
            raise ValueError('Produção de OP não iniciada')
    return True


# ---------------------------------------------------------------- aplicação
@asynccontextmanager
async def lifespan(app):
    DB_PATH.parent.mkdir(exist_ok=True, parents=True)
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        load_seed(db)
        validate_seed(collect(db))
    yield

app = FastAPI(title='Fio Tech – PCP', version='1.1.0', lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=['http://localhost:5173', 'http://127.0.0.1:5173'],
                   allow_methods=['*'], allow_headers=['*'])


FIELD_NAMES = {
    'cliente': 'Cliente', 'produto': 'Produto', 'quantidade': 'Quantidade', 'quantidade_planejada': 'Quantidade planejada',
    'quantidade_produzida': 'Quantidade produzida', 'data_entrega': 'Data de entrega', 'data_pedido': 'Data do pedido',
    'quantidade_disponivel': 'Disponível', 'quantidade_reservada': 'Reservado', 'estoque_minimo': 'Estoque mínimo',
}


@app.exception_handler(RequestValidationError)
async def readable_validation(request: Request, exc: RequestValidationError):
    msgs = []
    for err in exc.errors():
        field = str(err['loc'][-1]) if err.get('loc') else ''
        name = FIELD_NAMES.get(field, field)
        msg = str(err.get('msg', 'valor inválido')).removeprefix('Value error, ')
        kind = err.get('type', '')
        if kind == 'greater_than':
            msg = f"deve ser maior que {err['ctx']['gt']}"
        elif kind == 'greater_than_equal':
            msg = f"não pode ser negativo" if err['ctx']['ge'] == 0 else f"deve ser no mínimo {err['ctx']['ge']}"
        elif kind == 'less_than_equal':
            msg = f"deve ser no máximo {err['ctx']['le']}"
        elif kind == 'missing':
            msg = 'é obrigatório'
        elif kind in ('int_parsing', 'float_parsing', 'int_type', 'float_type'):
            msg = 'deve ser um número'
        msgs.append(msg if field == 'cliente' and kind == 'value_error' else f'{name}: {msg}')
    return JSONResponse(status_code=422, content={'detail': '; '.join(msgs)})


def get_db():
    with SessionLocal() as db:
        yield db


class OrderEdit(BaseModel):
    data_inicio_prevista: str | None = None
    data_fim_prevista: str | None = None
    prioridade: str | None = None
    observacao: str | None = None
    status: str | None = None
    recursos: list[str] | None = None


class OrderCreate(BaseModel):
    pedido: str | None = None
    produto: str
    quantidade_planejada: int = Field(gt=0)
    data_inicio_prevista: str
    data_fim_prevista: str
    prioridade: str = 'normal'
    confirmar_restricoes: bool = False


class Progress(BaseModel):
    quantidade_produzida: int = Field(ge=0)
    status: str | None = None
    data_conclusao: str | None = None
    observacao: str | None = None


class StockEdit(BaseModel):
    quantidade_disponivel: float = Field(ge=0)
    quantidade_reservada: float = Field(ge=0)
    estoque_minimo: float = Field(ge=0)


class ResourceEdit(BaseModel):
    status: str


def _clean_cliente(v):
    if v is None:
        return v
    v = ' '.join(str(v).split())
    if len(v) < 2:
        raise ValueError('Informe o nome do cliente')
    if len(v) > 80:
        raise ValueError('Nome do cliente com mais de 80 caracteres')
    return v


class PedidoCreate(BaseModel):
    cliente: str
    produto: str
    quantidade: int = Field(gt=0, le=100000)
    data_pedido: str | None = None
    data_entrega: str
    prioridade: str = 'normal'

    @field_validator('cliente')
    @classmethod
    def _cliente(cls, v):
        return _clean_cliente(v)


class PedidoEdit(BaseModel):
    cliente: str | None = None
    produto: str | None = None
    quantidade: int | None = Field(default=None, gt=0, le=100000)
    data_pedido: str | None = None
    data_entrega: str | None = None
    prioridade: str | None = None
    status: str | None = None

    @field_validator('cliente')
    @classmethod
    def _cliente(cls, v):
        return _clean_cliente(v)


class Move(BaseModel):
    direcao: int


def valid_date(s):
    try:
        return date.fromisoformat(s)
    except (TypeError, ValueError):
        raise HTTPException(422, 'Data inválida: use AAAA-MM-DD')


def valid_priority(x):
    if x not in PRIORIDADES:
        raise HTTPException(422, 'Prioridade inválida')


def valid_product(data, codigo):
    prod = next((p for p in data['produtos'] if p['codigo'] == codigo), None)
    if not prod:
        raise HTTPException(422, 'Produto inexistente')
    if not prod.get('ativo', True):
        raise HTTPException(422, f"Produto {codigo} está inativo")
    return prod


# ---------------------------------------------------------------- consultas
@app.get('/api/saude')
def health():
    return {'status': 'ok', 'banco': 'SQLite'}


@app.get('/api/dados')
def get_data(db: Session = Depends(get_db)):
    return collect(db)


@app.get('/api/situacao')
def situation(db: Session = Depends(get_db)):
    """Situação calculada de pedidos e ordens: uma única fonte para todas as telas."""
    data = collect(db)
    return {
        'pedidos': {p['numero']: pedido_situation(data, p) for p in data['pedidos']},
        'ordens': {o['numero']: order_alerts(data, o) for o in data['ordens_producao']},
    }


@app.get('/api/necessidades/{pedido}')
def needs(pedido: str, db: Session = Depends(get_db)):
    data = collect(db)
    p = find(db, 'pedidos', pedido).data
    return {'pedido': p, 'materiais': inventory_rows(data, p['produto'], p['quantidade']),
            'roteiro': resources_for(data, p['produto']), 'situacao': pedido_situation(data, p)}


@app.get('/api/necessidades-produto/{produto}/{quantidade}')
def needs_product(produto: str, quantidade: int, db: Session = Depends(get_db)):
    if quantidade <= 0:
        raise HTTPException(422, 'Quantidade inválida')
    data = collect(db)
    return {'materiais': inventory_rows(data, produto, quantidade), 'roteiro': resources_for(data, produto)}


@app.get('/api/alertas')
def alerts(db: Session = Depends(get_db)):
    data = collect(db)
    return {o['numero']: order_alerts(data, o) for o in data['ordens_producao']}


# ---------------------------------------------------------------- pedidos
@app.post('/api/pedidos', status_code=201)
def create_pedido(body: PedidoCreate, db: Session = Depends(get_db)):
    data = collect(db)
    valid_product(data, body.produto)
    valid_priority(body.prioridade)
    dp = body.data_pedido or date.today().isoformat()
    if valid_date(body.data_entrega) < valid_date(dp):
        raise HTTPException(422, 'Entrega anterior à data do pedido')
    numero = next_number(data['pedidos'], 'PED')
    d = dict(numero=numero, cliente=body.cliente, produto=body.produto, quantidade=body.quantidade,
             data_pedido=dp, data_entrega=body.data_entrega, prioridade=body.prioridade, status='pendente')
    db.add(Record(key=f'pedidos:{numero}', kind='pedidos', data=d))
    db.commit()
    return d


@app.patch('/api/pedidos/{numero}')
def edit_pedido(numero: str, body: PedidoEdit, db: Session = Depends(get_db)):
    rec = find(db, 'pedidos', numero)
    old = dict(rec.data)
    v = {k: x for k, x in body.model_dump(exclude_unset=True).items() if x is not None}
    data = collect(db)
    ops = orders_of(data, numero, active_only=True)
    open_ops = [o for o in ops if o['status'] not in ORDEM_ENCERRADA]
    effects = []

    if 'prioridade' in v:
        valid_priority(v['prioridade'])
    if 'status' in v and v['status'] not in STATUS_PEDIDO:
        raise HTTPException(422, 'Status inválido')
    if 'produto' in v and v['produto'] != old['produto']:
        valid_product(data, v['produto'])
        if ops:
            raise HTTPException(422, f"O pedido já tem a ordem {', '.join(o['numero'] for o in ops)}. "
                                     'Cancele a ordem antes de trocar o produto.')
    new = {**old, **v}
    if valid_date(new['data_entrega']) < valid_date(new['data_pedido']):
        raise HTTPException(422, 'Entrega anterior à data do pedido')
    if new['status'] == 'cancelado' and old['status'] != 'cancelado':
        running = [o['numero'] for o in open_ops if o['status'] == 'em_producao']
        if running:
            raise HTTPException(422, f"A ordem {', '.join(running)} já está em produção. "
                                     'Conclua ou cancele a ordem antes de cancelar o pedido.')

    store(db, rec, new, commit=False)

    # Efeitos nas ordens ligadas ao pedido
    for o in open_ops:
        orec = find(db, 'ordens_producao', o['numero'])
        od = dict(orec.data)
        if new['status'] == 'cancelado' and old['status'] != 'cancelado':
            od['status'] = 'cancelada'
            note = f'Cancelada com o pedido {numero}'
            od['observacao'] = f"{od['observacao']}; {note}" if od.get('observacao') else note
            effects.append(f"{o['numero']} cancelada")
        elif new['prioridade'] != old['prioridade'] and od['prioridade'] != new['prioridade']:
            od['prioridade'] = new['prioridade']
            effects.append(f"{o['numero']} com prioridade {new['prioridade']}")
        store(db, orec, od, commit=False)
    if new['quantidade'] != old['quantidade'] and ops:
        planned = sum(o['quantidade_planejada'] for o in ops)
        if planned < new['quantidade']:
            effects.append(f"ordens cobrem {planned} de {new['quantidade']} un.; gere uma ordem complementar")
        elif planned > new['quantidade']:
            effects.append(f"ordens planejam {planned} un., acima do pedido ({new['quantidade']})")
    db.commit()
    return {'pedido': new, 'efeitos': effects}


@app.delete('/api/pedidos/{numero}')
def delete_pedido(numero: str, db: Session = Depends(get_db)):
    rec = find(db, 'pedidos', numero)
    ops = orders_of(collect(db), numero)
    if ops:
        raise HTTPException(422, f"O pedido tem a ordem {', '.join(o['numero'] for o in ops)}. "
                                 'Cancele o pedido em vez de excluí-lo.')
    db.delete(rec)
    db.commit()
    return {'excluido': numero}


# ---------------------------------------------------------------- estoque e recursos
@app.patch('/api/estoque/{material}')
def edit_stock(material: str, body: StockEdit, db: Session = Depends(get_db)):
    if body.quantidade_reservada > body.quantidade_disponivel:
        raise HTTPException(422, 'Reserva maior do que disponível')
    rec = find(db, 'estoque', material)
    d = {**rec.data, **body.model_dump(), 'data_atualizacao': date.today().isoformat()}
    store(db, rec, d)
    return d


@app.patch('/api/recursos/{codigo}')
def edit_resource(codigo: str, body: ResourceEdit, db: Session = Depends(get_db)):
    if body.status not in ('disponivel', 'manutencao', 'inativo'):
        raise HTTPException(422, 'Status inválido')
    rec = find(db, 'recursos', codigo)
    d = {**rec.data, 'status': body.status}
    store(db, rec, d)
    return d


# ---------------------------------------------------------------- ordens
@app.patch('/api/ordens/{numero}')
def edit_order(numero: str, body: OrderEdit, db: Session = Depends(get_db)):
    rec = find(db, 'ordens_producao', numero)
    d = dict(rec.data)
    change = body.model_dump(exclude_unset=True)
    if 'recursos' in change:
        data = collect(db)
        allowed = {r['codigo'] for r in data['recursos']}
        if not change['recursos'] or any(r not in allowed for r in change['recursos']):
            raise HTTPException(422, 'Recursos inválidos')
        d['recursos_programados'] = change.pop('recursos')
    if 'prioridade' in change:
        valid_priority(change['prioridade'])
    if 'status' in change and change['status'] not in STATUS_ORDEM:
        raise HTTPException(422, 'Status inválido')
    d.update(change)
    if valid_date(d['data_inicio_prevista']) < valid_date(d['data_emissao']):
        raise HTTPException(422, 'Início anterior à emissão')
    if valid_date(d['data_fim_prevista']) < valid_date(d['data_inicio_prevista']):
        raise HTTPException(422, 'Fim anterior ao início')
    if d['status'] in ('planejada', 'liberada') and d['quantidade_produzida'] > 0:
        raise HTTPException(422, 'Ordem já tem produção')
    if d['status'] == 'concluida' and (not d['data_conclusao'] or not d['quantidade_produzida']):
        raise HTTPException(422, 'Conclusão requer data e produção')
    store(db, rec, d)
    sync_pedido(db, d['pedido'])
    return d


@app.post('/api/ordens')
def create_order(body: OrderCreate, db: Session = Depends(get_db)):
    data = collect(db)
    products = {p['codigo']: p for p in data['produtos']}
    valid_product(data, body.produto)
    if body.quantidade_planejada < products[body.produto]['lote_minimo']:
        raise HTTPException(422, f"Quantidade inferior ao lote mínimo ({products[body.produto]['lote_minimo']} un.)")
    ped = None
    if body.pedido:
        ped = next((p for p in data['pedidos'] if p['numero'] == body.pedido), None)
        if not ped or ped['produto'] != body.produto:
            raise HTTPException(422, 'Pedido incompatível')
        if ped['status'] in ('cancelado', 'atendido'):
            raise HTTPException(422, f"Pedido {ped['numero']} está {ped['status']}")
    valid_priority(body.prioridade)
    if valid_date(body.data_fim_prevista) < valid_date(body.data_inicio_prevista):
        raise HTTPException(422, 'Fim anterior ao início')
    rows = inventory_rows(data, body.produto, body.quantidade_planejada)
    issues = [f"Falta {r['material']}: {num_br(r['falta'])} {r['unidade']}" for r in rows if r['falta'] > 0]
    issues += [f"Recurso {r['codigo']} indisponível" for r in resources_for(data, body.produto) if r['status'] != 'disponivel']
    if ped:
        if body.data_fim_prevista > ped['data_entrega']:
            issues.append('Previsão após a data de entrega')
        existing = orders_of(data, ped['numero'], active_only=True)
        planned = sum(o['quantidade_planejada'] for o in existing) + body.quantidade_planejada
        if existing and planned > ped['quantidade']:
            issues.append(f"Pedido já tem {', '.join(o['numero'] for o in existing)}; total planejado {planned} de {ped['quantidade']} un.")
    if issues and not body.confirmar_restricoes:
        raise HTTPException(409, {'restricoes': issues, 'mensagem': 'Confirme a criação mesmo com restrições'})
    n = next_number(data['ordens_producao'], 'OP')
    seq = max((o['sequencia_programacao'] for o in data['ordens_producao'] if o['status'] not in ORDEM_ENCERRADA), default=0) + 1
    em = min(date.today(), valid_date(body.data_inicio_prevista)).isoformat()
    d = dict(numero=n, produto=body.produto, pedido=body.pedido, prioridade=body.prioridade, sequencia_programacao=seq,
             quantidade_planejada=body.quantidade_planejada, quantidade_produzida=0, data_emissao=em,
             data_inicio_prevista=body.data_inicio_prevista, data_fim_prevista=body.data_fim_prevista,
             data_conclusao=None, status='planejada', observacao='; '.join(issues) if issues else None)
    db.add(Record(key=f'ordens_producao:{n}', kind='ordens_producao', data=d))
    db.commit()
    return d


@app.post('/api/ordens/{numero}/mover')
def move_order(numero: str, body: Move, db: Session = Depends(get_db)):
    if body.direcao not in (-1, 1):
        raise HTTPException(422, 'Direção deve ser -1 ou 1')
    data = collect(db)
    current = next((o for o in data['ordens_producao'] if o['numero'] == numero), None)
    if not current:
        raise HTTPException(404, 'Ordem não encontrada')
    if current['status'] in ORDEM_ENCERRADA:
        raise HTTPException(422, 'Ordem encerrada não pode ser reordenada')
    active = sorted((o for o in data['ordens_producao'] if o['status'] not in ORDEM_ENCERRADA),
                    key=lambda x: x['sequencia_programacao'])
    idx = next(i for i, o in enumerate(active) if o['numero'] == numero)
    j = idx + body.direcao
    if j < 0 or j >= len(active):
        return {'alterado': False}
    a, b = active[idx], active[j]
    ra = find(db, 'ordens_producao', a['numero'])
    rb = find(db, 'ordens_producao', b['numero'])
    ra.data = {**a, 'sequencia_programacao': b['sequencia_programacao']}
    rb.data = {**b, 'sequencia_programacao': a['sequencia_programacao']}
    db.add_all([ra, rb])
    db.commit()
    return {'alterado': True}


@app.post('/api/ordens/{numero}/progresso')
def update_progress(numero: str, body: Progress, db: Session = Depends(get_db)):
    rec = find(db, 'ordens_producao', numero)
    d = dict(rec.data)
    if body.quantidade_produzida > d['quantidade_planejada']:
        raise HTTPException(422, 'Produção maior que o planejado')
    if d['status'] == 'cancelada':
        raise HTTPException(422, 'Ordem cancelada')
    status = body.status or d['status']
    # Registrar produção numa ordem ainda não iniciada coloca-a em produção.
    if body.quantidade_produzida > 0 and status in ('planejada', 'liberada'):
        status = 'em_producao'
    if status not in ('planejada', 'liberada', 'em_producao', 'concluida'):
        raise HTTPException(422, 'Status inválido')
    con = body.data_conclusao or (date.today().isoformat() if status == 'concluida' else None)
    if status == 'concluida' and body.quantidade_produzida == 0:
        raise HTTPException(422, 'Conclusão sem produção')
    if status != 'concluida':
        con = None
    d.update(quantidade_produzida=body.quantidade_produzida, status=status, data_conclusao=con)
    if body.observacao is not None:
        d['observacao'] = body.observacao or None
    store(db, rec, d)
    effect = sync_pedido(db, d['pedido'])
    return {**d, **({'efeito': effect} if effect else {})}


@app.get('/api/exportar/{tipo}')
def export_records(tipo: str, db: Session = Depends(get_db)):
    if tipo not in SOURCES:
        raise HTTPException(404, 'Arquivo não encontrado')
    return collect(db)[tipo]
