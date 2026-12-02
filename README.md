[README.md](https://github.com/user-attachments/files/35684556/README.md)
# Fio Tech — Sistema de Planejamento e Controle da Produção

**Empresa:** Vento Sul Streetwear Ltda. (fictícia, Santa Cruz do Sul/RS)  
**Disciplina:** Análise e Projeto de Sistemas — Prof. Rafael Peiter  
**Integrantes:** Guilherme Dutra Broquá, Samuel Rene Fischborn, João Victor Moreira Carilli, Jonathan Mickael Renz, Otávio Rezende da Silva, Gabriel Nascimento, Leonardo Trinks e Vitório Augusto.

## Tecnologias

- Back-end: Python 3.13, FastAPI, Pydantic, SQLAlchemy, Uvicorn.
- Persistência: SQLite, com importação dos sete arquivos JSON na primeira execução.
- Front-end: TypeScript, React 19, Vite 6, lucide-react e fonte Archivo (empacotada via @fontsource, funciona sem internet).
- Testes: pytest + FastAPI TestClient (httpx).
- Organização: Git/GitHub, Trello e prototipação no Figma.

## Instalação (Windows, macOS ou Linux)

**Pré-requisitos:** Python 3.11+ (usado: 3.13), Node.js 26 LTS (previsto no estudo de caso; versões 22.12+ também são compatíveis com Vite 6), npm, Git. Não é necessário instalar um servidor SQLite.

1. Clone ou extraia este projeto e abra a pasta `fio_tech_project` no VS Code.
2. Abra um terminal na pasta `backend` e crie o ambiente virtual:

   **Windows (PowerShell):**
   ```powershell
   cd backend
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   uvicorn main:app --reload
   ```

   **Linux/macOS:**
   ```bash
   cd backend
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn main:app --reload
   ```

3. Deixe a API aberta. Em um **segundo terminal**, entre na pasta `frontend`:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
4. Abra **http://localhost:5173** no navegador. A documentação da API fica em **http://localhost:8000/docs**.

### Rodar no GitHub Codespaces

No repositório, **Code → Codespaces → Create codespace on main**. O Codespace é Linux, então use os comandos abaixo (não o `.bat`).

Atalho, num único terminal:

```bash
cd Fio_Tech_Projeto_Completo/fio_tech_project
bash INICIAR_LINUX_MAC.sh
```

Ou em dois terminais. Terminal 1, a API:

```bash
cd /workspaces/fio-tech/Fio_Tech_Projeto_Completo/fio_tech_project/backend
pip install -r requirements.txt
uvicorn main:app --reload
```

Terminal 2 (botão **+** do painel), a interface:

```bash
cd /workspaces/fio-tech/Fio_Tech_Projeto_Completo/fio_tech_project/frontend
npm install
npm run dev
```

Depois, na aba **Portas**, clique no globo da porta **5173**. Só a 5173 precisa ser aberta: a interface conversa com a API pela própria porta 5173. Se a pasta tiver outro nome, rode `ls /workspaces` para ver qual é. O `cd` com o caminho completo só funciona a partir da raiz; se o terminal já mostra `.../backend`, você já está na pasta certa.

**Importante:** a primeira execução cria `backend/fio_tech.sqlite3` importando os sete JSON em `backend/data/`. As edições seguintes são gravadas no banco. Alterar os JSON depois da primeira execução **não** atualiza o banco automaticamente. Para reiniciar o conjunto de demonstração, desligue a API, faça uma cópia de segurança e apague `backend/fio_tech.sqlite3`; ao reiniciar, os sete JSON serão reimportados.

## Pastas

- `backend/main.py`: API REST, regras de PCP, validação e persistência SQLite.
- `backend/data/`: sete JSON com os nomes e campos exigidos na especificação.
- `backend/make_data.py`: gera novamente o conjunto fictício inicial de JSON.
- `backend/tests/`: testes automatizados das regras e da API.
- `frontend/src/main.tsx`: estrutura da aplicação, navegação (com a seção no endereço, mantida no F5) e janelas.
- `frontend/src/pages.tsx`: telas Visão geral, Pedidos, Estoque, Ordens de produção e Acompanhamento.
- `frontend/src/forms.tsx`: formulários de pedido (cadastro e edição), ordem, estoque, recurso e progresso.
- `frontend/src/api.ts`, `ui.tsx`, `store.ts`: acesso à API, componentes visuais e contexto compartilhado.
- `frontend/src/style.css`: identidade visual (anil, etiqueta amarela e costura; ver abaixo).
- `frontend/vite.config.ts`: proxy local para a API FastAPI.
- `prototipos_extraidos/`: versões HTML estáticas extraídas do arquivo fornecido, para referência (não usadas na execução).

## Funcionalidades implementadas

| Área | Funcionalidades |
|---|---|
| Visão geral | KPIs, alertas de faltas, recursos em manutenção, prazos, progresso por linha, cartões e linhas clicáveis |
| Pedidos | **Cadastro de novos pedidos** com conferência de estoque e recursos enquanto se digita; **edição completa** (cliente, produto, quantidade, datas, prioridade, situação); exclusão de pedido sem ordens; consulta, busca, filtros por produto/prioridade/situação/linha/falta; cobertura do pedido por ordens |
| Estrutura | Lista de materiais, consumo por unidade, perdas, roteiro de fabricação |
| Necessidades | `quantidade × consumo unitário × (1 + perda/100)`; saldo livre `disponível − reservado`; diferenças/faltas |
| Estoque | Consulta, pesquisa, edição de disponível/reservado/mínimo, exportação do JSON atual |
| Ordens | Consulta e filtros, criar ordem, confirmar restrições, editar programação/prioridade/status/recursos, mudar sequência com setas |
| Acompanhamento | Produzido, restante, percentual de conclusão, registro de progresso e conclusão, administração dos recursos |
| Integração dos pedidos | Pedido novo aparece na visão geral (contadores e “sem ordem”), na consulta, nas necessidades, na geração de ordens, na fila de produção e no acompanhamento. O status do pedido acompanha as ordens: produção registrada → *em produção*; todas as ordens concluídas → *atendido*. Prioridade alterada no pedido passa às ordens abertas; cancelar o pedido cancela as ordens ainda não iniciadas |
| Persistência | Todas as alterações feitas nos endpoints são gravadas no arquivo SQLite e permanecem ao reiniciar |
| Linha L1/L2 | Filtro global da navegação, visão geral, pedidos, ordens e acompanhamento (requisito extra) |

### Cenários do estudo de caso

- **PED-0001 (600 camisetas):** pedido atendível em materiais.
- **PED-0002 (300 moletons):** falta de **80,6 kg de M002** e **80 m de M009**; reposição da malha em 10 dias.
- **PED-0003 / OP-0003:** bordado **R04** em manutenção.
- **OP-0004:** fim 27/11/2026, após o prazo de entrega 25/11/2026. Ajustar a data para até 25/11 retira o alerta de prazo.
- **OP-0005:** concluída com 48 de 50 peças e 2 refugadas.

## Testes

Dentro de `backend`, com dependências instaladas:

```bash
python -m pytest -q
```

São 15 testes, incluindo cadastro, edição, cancelamento e exclusão de pedidos, sincronização de status e persistência após reiniciar a API.

Para verificar a compilação do front-end, dentro de `frontend`, após `npm install`:

```bash
npm run build
```

A API utiliza erros 422 para campos inválidos (com mensagem em português, campo a campo) e 409 quando uma ordem exige confirmação de restrições. O painel informa essas ocorrências ao usuário.

### Endpoints de pedidos

| Método | Caminho | Uso |
|---|---|---|
| `POST` | `/api/pedidos` | Cadastra pedido (`cliente`, `produto`, `quantidade`, `data_pedido` opcional, `data_entrega`, `prioridade`). Número gerado em sequência (`PED-0009`…), status `pendente`. |
| `PATCH` | `/api/pedidos/{numero}` | Edita qualquer campo. Não troca o produto de pedido que já tem ordem; não cancela pedido com ordem em produção. Retorna `{pedido, efeitos}`. |
| `DELETE` | `/api/pedidos/{numero}` | Exclui pedido sem ordens (com ordens, deve ser cancelado). |
| `GET` | `/api/situacao` | Situação calculada de todos os pedidos (faltas, recursos, ordens, cobertura) e alertas das ordens, usada por todas as telas. |

### Correções desta revisão

- Não existia rota para incluir pedidos; a edição cobria só prioridade, status e entrega.
- Passo 9 do roteiro falhava: registrar produção numa ordem *planejada* devolvia “Status incompatível com quantidade produzida”. Agora a ordem passa a *em produção* e o pedido acompanha.
- A mensagem de restrições aparecia como JSON cru; agora é uma lista dentro da janela, com o botão “Confirmar mesmo com restrições”.
- Alertas de prazo e de recurso deixam de valer para ordens concluídas ou canceladas.
- Gerar ordem para pedido cancelado ou atendido é recusado; planejar acima da quantidade do pedido vira restrição a confirmar.

## Identidade visual

Paleta de tinturaria: anil `#1D2363` (índigo do denim), giz de alfaiate `#ECEEF1`, etiqueta amarela `#FFD43B`, vermelho de costura `#C8232C`. Uma só família tipográfica, Archivo, usando o eixo de largura: expandida e pesada nos títulos e números (como etiqueta de roupa), normal no texto. A fila de produção da visão geral é desenhada como etiquetas penduradas num varal, na ordem da sequência programada; tracejados fazem as vezes de costura nas divisões e nas barras de progresso.

## Premissas adotadas

Os dados são fictícios; cada pedido corresponde a um único produto; a estrutura de produtos é de um nível; as quantidades de componentes e percentuais de perda são aplicados na unidade de medida do material; L1 = vestuário, L2 = acessórios; recursos podem ser compartilhados; o alerta de prazo considera a previsão de fim depois da entrega e **não** simula carga finita de capacidade ao longo do calendário. A edição dos recursos programados é registrada como campo extra na ordem, conservando os campos originais do layout. O status de atraso é um alerta calculado e não um novo valor de `status` no JSON, preservando os domínios exigidos.

## Uso de IA

Foi utilizado o **ChatGPT (OpenAI, GPT-6)** como apoio à leitura e organização da especificação, geração dos dados de exemplo, implementação da API, da interface, dos testes e deste README. A conferência incluiu testes automatizados no back-end e conferência dos cenários obrigatórios do estudo de caso.  O HTML do protótipo original foi usado como referência de estrutura visual. Também foi utilizado o *Claude (Anthropic)* como apoio na revisão e em ajustes do código. Os resultados foram conferidos pelo grupo.

## Testes realizados

- pytest: 15 testes aprovados.
- npm run build: sem erros.
- Teste manual (GitHub Codespaces): cenários dos pedidos PED-0001 e PED-0002, criação de ordem com e sem confirmação de restrições, ajuste de prazo da OP-0004, mudança de sequência, edição de estoque, registro de progresso, persistência após recarregar a página e filtro por linha (L1/L2).

## Observações de entrega

A pasta é um **projeto-fonte** pronto para instalar e executar localmente; não é um site hospedado. A aplicação precisa ser iniciada com dois terminais (API e interface). A instalação das dependências do Node.js requer acesso ao registro de pacotes npm. O repositório remoto GitHub deve ser adicionados pelo grupo no momento da entrega.

## Prints do Site Fio Tech
<img width="1916" height="878" alt="image" src="https://github.com/user-attachments/assets/f743ec3d-2360-45aa-bb33-73c6d2cadfde" />
<img width="1823" height="715" alt="image" src="https://github.com/user-attachments/assets/180a8771-d383-4b13-835e-976b61180484" />
<img width="1857" height="871" alt="image" src="https://github.com/user-attachments/assets/c3599b84-f1b5-4f71-92ae-fae541a23b81" />
<img width="1842" height="876" alt="image" src="https://github.com/user-attachments/assets/042a4b83-7636-4c29-ac65-362fd468a90b" />
<img width="1822" height="877" alt="image" src="https://github.com/user-attachments/assets/214ffddf-95d1-4849-8007-77fb1e1b8131" />
<img width="1837" height="867" alt="image" src="https://github.com/user-attachments/assets/fad893aa-b705-47a0-981a-bf1f796b0b16" />





