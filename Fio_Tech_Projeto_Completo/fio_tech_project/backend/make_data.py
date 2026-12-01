"""Dados fictícios do estudo de caso Vento Sul, no layout exigido pelo professor."""
import json
from pathlib import Path
D=Path(__file__).parent/'data'; D.mkdir(exist_ok=True)
def dump(n,x): (D/(n+'.json')).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
products=[('P001','Camiseta oversized de algodão','L1',50,['R01','R02','R03','R05']),('P002','Moletom canguru com capuz','L1',30,['R01','R02','R03','R05']),('P003','Boné aba curva bordado','L2',50,['R01','R04','R03','R05']),('P004','Ecobag de lona estampada','L2',50,['R01','R02','R03','R05'])]
dump('produtos',[dict(codigo=c,descricao=d,unidade_medida='UN',lote_minimo=l,ativo=True,linha_producao=ln,roteiro=[dict(sequencia=i+1,recurso=r,tempo_unitario_min=t) for i,(r,t) in enumerate(zip(rs,[1.5,2,3,1]))]) for c,d,ln,l,rs in products])
materials=[
('M001','Malha de algodão penteado 30.1','materia_prima','KG',7,420,90,150),
('M002','Malha de moletom flanelado','materia_prima','KG',10,150,20,60),
('M003','Ribana de algodão','materia_prima','KG',5,60,15,25),
('M004','Linha de costura (cone)','materia_prima','UN',4,80,12,20),
('M005','Tinta plastisol para serigrafia','materia_prima','KG',7,45,8,15),
('M006','Lona de algodão cru','materia_prima','M',6,300,60,100),
('M007','Entretela termocolante','materia_prima','M',7,200,40,60),
('M008','Etiqueta tecida da marca','componente','UN',3,3500,600,800),
('M009','Cordão de algodão para capuz','componente','M',7,400,0,500),
('M010','Ilhós metálico','componente','UN',5,4000,500,1000),
('M011','Fecho regulador de boné','componente','UN',6,900,150,300),
('M012','Linha de bordado (cone)','materia_prima','UN',5,30,4,10),
('M013','Saco plástico individual','embalagem','UN',3,5000,800,1500),
('M014','Caixa de papelão para envio','embalagem','UN',5,700,120,200)]
dump('materiais',[dict(codigo=c,descricao=d,tipo=t,unidade_medida=u,prazo_reposicao_dias=p) for c,d,t,u,p,*_ in materials])
dump('estoque',[dict(material=c,quantidade_disponivel=av,quantidade_reservada=res,estoque_minimo=mi,data_atualizacao='2026-11-03') for c,d,t,u,p,av,res,mi in materials])
def cs(items):return [dict(material=c,quantidade=q,perda_percentual=loss) for c,q,loss in items]
# 300 moletons: M002 300*.65*1.08=210.6; M009 300*1.6=480; M003 300*.1*1.05=31.5
dump('estrutura_produtos',[
 dict(produto='P001',componentes=cs([('M001',.3,0.7777777778),('M004',.03,0),('M005',.02,10),('M008',1,0),('M013',1,0),('M014',.25,0)])),
 dict(produto='P002',componentes=cs([('M002',.65,8),('M003',.1,5),('M004',.04,0),('M005',.02,10),('M008',1,0),('M009',1.6,0),('M010',2,0),('M013',1,0),('M014',.25,0)])),
 dict(produto='P003',componentes=cs([('M001',.08,5),('M004',.02,0),('M007',.2,3),('M008',1,0),('M011',1,0),('M012',.02,5),('M013',1,0),('M014',.25,0)])),
 dict(produto='P004',componentes=cs([('M006',.7,5),('M004',.02,0),('M005',.025,10),('M008',1,0),('M013',1,0),('M014',.25,0)]))])
resources=[('R01','Mesa de corte automática','maquina',16,'disponivel'),('R02','Estamparia serigráfica','maquina',16,'disponivel'),('R03','Célula de costura','equipe',16,'disponivel'),('R04','Bordado computadorizado','maquina',16,'manutencao'),('R05','Acabamento e embalagem','equipe',8,'disponivel')]
dump('recursos',[dict(codigo=c,descricao=d,tipo=t,capacidade_horas_dia=h,status=s) for c,d,t,h,s in resources])
orders=[
('PED-0001','Cliente Alfa','P001',600,'2026-11-01','2026-11-20','normal','em_producao'),
('PED-0002','Cliente Beta','P002',300,'2026-11-02','2026-11-25','alta','pendente'),
('PED-0003','Cliente Gama','P003',200,'2026-11-03','2026-11-30','normal','pendente'),
('PED-0004','Cliente Delta','P004',200,'2026-11-04','2026-11-28','baixa','pendente'),
('PED-0005','Atlética Central','P001',100,'2026-11-04','2026-12-01','normal','pendente'),
('PED-0006','Loja Horizonte','P001',50,'2026-10-25','2026-11-02','normal','atendido'),
('PED-0007','Evento Sul','P004',70,'2026-11-01','2026-11-18','baixa','cancelado'),
('PED-0008','Coleção Verão','P004',100,'2026-11-03','2026-12-01','normal','pendente')]
dump('pedidos',[dict(numero=n,cliente=c,produto=p,quantidade=q,data_pedido=dp,data_entrega=de,prioridade=pri,status=s) for n,c,p,q,dp,de,pri,s in orders])
ops=[
('OP-0001','P001','PED-0001','normal',1,600,300,'2026-11-01','2026-11-02','2026-11-12',None,'em_producao',None),
('OP-0002','P004',None,'baixa',4,200,0,'2026-11-05','2026-11-13','2026-11-17',None,'planejada','Ordem para reposição de estoque'),
('OP-0003','P003','PED-0003','normal',3,200,0,'2026-11-03','2026-11-18','2026-11-24',None,'liberada','R04 em manutenção'),
('OP-0004','P002','PED-0002','alta',2,300,0,'2026-11-03','2026-11-16','2026-11-27',None,'planejada','Falta de materiais; prazo em risco'),
('OP-0005','P001','PED-0006','normal',5,50,48,'2026-10-26','2026-10-27','2026-10-30','2026-10-30','concluida','2 unidades refugadas')]
dump('ordens_producao',[dict(numero=n,produto=p,pedido=ped,prioridade=pri,sequencia_programacao=seq,quantidade_planejada=q,quantidade_produzida=done,data_emissao=em,data_inicio_prevista=ini,data_fim_prevista=fim,data_conclusao=con,status=s,observacao=obs) for n,p,ped,pri,seq,q,done,em,ini,fim,con,s,obs in ops])
print('Dados criados:',len(list(D.glob('*.json'))))
