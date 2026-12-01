"""Testes isolados: cada execução recebe um SQLite temporário e JSONs originais."""
import importlib, os
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

@pytest.fixture
def client(tmp_path,monkeypatch):
 monkeypatch.setenv('FIO_DB_PATH',str(tmp_path/'test.sqlite'))
 import main
 importlib.reload(main)
 with TestClient(main.app) as app:
  yield app

def test_arquivos_e_consistencia(client):
 r=client.get('/api/dados'); assert r.status_code==200
 d=r.json()
 assert {x for x in d}=={'produtos','materiais','estrutura_produtos','estoque','recursos','pedidos','ordens_producao'}
 assert (len(d['produtos']),len(d['materiais']),len(d['pedidos']),len(d['ordens_producao']))==(4,14,8,5)
 assert client.get('/api/saude').json()['status']=='ok'

def test_calculo_moletom(client):
 rows={x['material']:x for x in client.get('/api/necessidades/PED-0002').json()['materiais']}
 assert rows['M002']['necessario']==210.6
 assert rows['M002']['livre']==130
 assert rows['M002']['falta']==80.6
 assert rows['M009']['falta']==80
 assert rows['M003']['necessario']==31.5
 assert rows['M002']['prazo_reposicao_dias']==10

def test_atendivel_e_recurso_em_manutencao(client):
 rows=client.get('/api/necessidades/PED-0001').json()['materiais']
 assert all(x['falta']==0 for x in rows)
 alerts=client.get('/api/alertas').json()
 assert any('R04' in s for s in alerts['OP-0003'])
 assert any('prazo' in s.lower() for s in alerts['OP-0004'])

def test_edicao_e_persistencia(client):
 resp=client.patch('/api/ordens/OP-0004',json={'data_fim_prevista':'2026-11-24','prioridade':'normal'})
 assert resp.status_code==200,resp.text
 assert client.get('/api/alertas').json()['OP-0004']==[]
 assert next(o for o in client.get('/api/dados').json()['ordens_producao'] if o['numero']=='OP-0004')['data_fim_prevista']=='2026-11-24'

def test_validacao_datas(client):
 assert client.patch('/api/ordens/OP-0004',json={'data_fim_prevista':'2026-11-01'}).status_code==422
 assert client.patch('/api/estoque/M009',json={'quantidade_disponivel':20,'quantidade_reservada':30,'estoque_minimo':500}).status_code==422

def test_filtro_restricao_e_criacao(client):
 payload={'pedido':'PED-0002','produto':'P002','quantidade_planejada':300,'data_inicio_prevista':'2026-11-16','data_fim_prevista':'2026-11-24','prioridade':'alta'}
 assert client.post('/api/ordens',json=payload).status_code==409
 response=client.post('/api/ordens',json={**payload,'confirmar_restricoes':True})
 assert response.status_code==200,response.text
 assert response.json()['numero']=='OP-0006'
 assert len(client.get('/api/dados').json()['ordens_producao'])==6

def test_alterar_sequencia(client):
 before={o['numero']:o['sequencia_programacao'] for o in client.get('/api/dados').json()['ordens_producao']}
 assert client.post('/api/ordens/OP-0004/mover',json={'direcao':-1}).status_code==200
 after={o['numero']:o['sequencia_programacao'] for o in client.get('/api/dados').json()['ordens_producao']}
 assert after['OP-0004']==before['OP-0001'] and after['OP-0001']==before['OP-0004']

def test_progresso_e_recursos(client):
 assert client.post('/api/ordens/OP-0004/progresso',json={'quantidade_produzida':100,'status':'em_producao'}).status_code==200
 assert client.patch('/api/recursos/R04',json={'status':'disponivel'}).status_code==200
 assert not any('R04' in s for s in client.get('/api/alertas').json()['OP-0003'])
 assert client.patch('/api/estoque/M009',json={'quantidade_disponivel':900,'quantidade_reservada':0,'estoque_minimo':500}).status_code==200
 rows={r['material']:r for r in client.get('/api/necessidades/PED-0002').json()['materiais']}
 assert rows['M009']['falta']==0


# ------------------------------------------------------------ cadastro e edição de pedidos
NOVO = {'cliente': '  Loja   Pampa ', 'produto': 'P002', 'quantidade': 120, 'data_pedido': '2026-12-01',
        'data_entrega': '2026-12-20', 'prioridade': 'alta'}


def test_criar_pedido_aparece_em_todos_os_processos(client):
    r = client.post('/api/pedidos', json=NOVO)
    assert r.status_code == 201, r.text
    ped = r.json()
    assert ped['numero'] == 'PED-0009' and ped['status'] == 'pendente' and ped['cliente'] == 'Loja Pampa'
    dados = client.get('/api/dados').json()
    assert any(p['numero'] == 'PED-0009' for p in dados['pedidos'])
    # necessidades calculadas como qualquer outro pedido: 120 × 0,65 × 1,08 = 84,24 kg de M002
    rows = {x['material']: x for x in client.get('/api/necessidades/PED-0009').json()['materiais']}
    assert rows['M002']['necessario'] == 84.24
    sit = client.get('/api/situacao').json()['pedidos']['PED-0009']
    assert sit['sem_ordem'] is True and sit['ordens'] == []
    # gerar a ordem a partir do novo pedido
    op = client.post('/api/ordens', json={'pedido': 'PED-0009', 'produto': 'P002', 'quantidade_planejada': 120,
                                          'data_inicio_prevista': '2026-12-02', 'data_fim_prevista': '2026-12-15',
                                          'prioridade': 'alta', 'confirmar_restricoes': True}).json()
    sit = client.get('/api/situacao').json()['pedidos']['PED-0009']
    assert sit['ordens'] == [op['numero']] and sit['sem_ordem'] is False
    # produção sobe o status do pedido e a conclusão o atende
    client.post(f"/api/ordens/{op['numero']}/progresso", json={'quantidade_produzida': 40})
    assert next(p for p in client.get('/api/dados').json()['pedidos'] if p['numero'] == 'PED-0009')['status'] == 'em_producao'
    client.post(f"/api/ordens/{op['numero']}/progresso", json={'quantidade_produzida': 120, 'status': 'concluida'})
    assert next(p for p in client.get('/api/dados').json()['pedidos'] if p['numero'] == 'PED-0009')['status'] == 'atendido'


def test_validacao_novo_pedido(client):
    assert client.post('/api/pedidos', json={**NOVO, 'cliente': ' '}).status_code == 422
    assert client.post('/api/pedidos', json={**NOVO, 'quantidade': 0}).status_code == 422
    assert client.post('/api/pedidos', json={**NOVO, 'produto': 'P999'}).status_code == 422
    assert client.post('/api/pedidos', json={**NOVO, 'data_entrega': '2026-11-01'}).status_code == 422
    assert client.post('/api/pedidos', json={**NOVO, 'prioridade': 'urgente'}).status_code == 422
    msg = client.post('/api/pedidos', json={**NOVO, 'quantidade': 0}).json()['detail']
    assert isinstance(msg, str) and 'Quantidade' in msg


def test_editar_pedido_completo_e_regras(client):
    num = client.post('/api/pedidos', json=NOVO).json()['numero']
    r = client.patch(f'/api/pedidos/{num}', json={'cliente': 'Loja Pampa Centro', 'produto': 'P001', 'quantidade': 200})
    assert r.status_code == 200, r.text
    assert r.json()['pedido']['produto'] == 'P001'
    # pedido com ordem não pode trocar de produto
    assert client.patch('/api/pedidos/PED-0002', json={'produto': 'P001'}).status_code == 422
    # prioridade do pedido propaga para as ordens abertas
    r = client.patch('/api/pedidos/PED-0002', json={'prioridade': 'baixa'}).json()
    assert any('OP-0004' in e for e in r['efeitos'])
    assert next(o for o in client.get('/api/dados').json()['ordens_producao'] if o['numero'] == 'OP-0004')['prioridade'] == 'baixa'
    # aumento da quantidade avisa que as ordens não cobrem o pedido
    r = client.patch('/api/pedidos/PED-0002', json={'quantidade': 400}).json()
    assert any('cobrem 300 de 400' in e for e in r['efeitos'])
    assert client.get('/api/situacao').json()['pedidos']['PED-0002']['planejamento_incompleto'] is True


def test_cancelar_pedido_cancela_ordens_nao_iniciadas(client):
    r = client.patch('/api/pedidos/PED-0003', json={'status': 'cancelado'})
    assert r.status_code == 200
    op3 = next(o for o in client.get('/api/dados').json()['ordens_producao'] if o['numero'] == 'OP-0003')
    assert op3['status'] == 'cancelada'
    # pedido com ordem em produção não pode ser cancelado direto
    assert client.patch('/api/pedidos/PED-0001', json={'status': 'cancelado'}).status_code == 422
    # ordem não pode ser gerada para pedido cancelado
    assert client.post('/api/ordens', json={'pedido': 'PED-0003', 'produto': 'P003', 'quantidade_planejada': 200,
                                            'data_inicio_prevista': '2026-11-18', 'data_fim_prevista': '2026-11-24',
                                            'confirmar_restricoes': True}).status_code == 422


def test_excluir_pedido(client):
    num = client.post('/api/pedidos', json=NOVO).json()['numero']
    assert client.delete(f'/api/pedidos/{num}').status_code == 200
    assert client.delete('/api/pedidos/PED-0002').status_code == 422


def test_progresso_em_ordem_planejada(client):
    """Passo 9 do roteiro: registrar 100 peças numa ordem planejada a coloca em produção."""
    r = client.post('/api/ordens/OP-0004/progresso', json={'quantidade_produzida': 100, 'status': 'planejada'})
    assert r.status_code == 200, r.text
    assert r.json()['status'] == 'em_producao'
    assert next(p for p in client.get('/api/dados').json()['pedidos'] if p['numero'] == 'PED-0002')['status'] == 'em_producao'


def test_novo_pedido_persiste_apos_reinicio(tmp_path, monkeypatch):
    import importlib, main
    monkeypatch.setenv('FIO_DB_PATH', str(tmp_path / 'persist.sqlite'))
    importlib.reload(main)
    with TestClient(main.app) as c:
        num = c.post('/api/pedidos', json=NOVO).json()['numero']
    importlib.reload(main)
    with TestClient(main.app) as c:
        assert any(p['numero'] == num for p in c.get('/api/dados').json()['pedidos'])
