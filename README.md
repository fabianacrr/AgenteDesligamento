# Escuta de Saída — Magnum Tires

Aplicação funcional para o RH enviar e acompanhar uma pesquisa de saída de três perguntas pelo WhatsApp. Backend Node.js/TypeScript, frontend React/TypeScript, integração direta com WPPConnect e Google Sheets privado. Sem banco adicional, sem WPPConnect Server e sem rotinas de lembrete.

## Iniciar a demonstração

Requisitos: Node.js 20.19+ e npm. Instale as dependências e configure um ambiente de demonstração:

```bash
# Se já possui Chrome no sistema, evita baixar outro navegador durante a instalação.
PUPPETEER_SKIP_DOWNLOAD=true npm ci
npm run setup:demo
npm run dev
```

Abra **http://localhost:5173**. Usuário `rh`; a senha gerada está em `RH_PASSWORD` no arquivo `.env`. O script não sobrescreve um `.env` existente. A demonstração também exige autenticação.

1. Informe um nome fictício e um telefone brasileiro de formato válido.
2. Clique em **Enviar pesquisa**. Em demonstração, o transporte simula o envio e nenhuma mensagem sai para o WhatsApp.
3. No histórico, abra **Ver respostas**. Use **Simular resposta** para responder `1`, `não`, `pular`, uma por vez.
4. Consulte o dashboard e a apresentação em Configurações.

O banner identifica permanentemente o modo de demonstração. Os dados começam vazios e são persistidos em `DATA_DIR/demo.json`. Não há indicadores pré-fabricados. Respostas simuladas nunca são gravadas na planilha real. As rotas de simulação existem somente em `APP_MODE=demo`.

## Testar WhatsApp real sem o JSON do Google

Use este modo temporário para gerar o QR Code e testar a pesquisa pelo WhatsApp, sem configurar o Google Sheets:

```env
APP_MODE=local
CHROME_PATH=/usr/bin/google-chrome
```

Mantenha `RH_PASSWORD`, `SESSION_SECRET` e `APP_ORIGIN` configurados. Reinicie com `npm run dev`, entre em **http://localhost:5173** e abra **Configurações → Conectar / reconectar**. Leia o QR Code em WhatsApp → Aparelhos conectados. Nenhuma mensagem é enviada apenas por conectar; para testar a pesquisa, cadastre seu próprio número no formulário.

**Neste modo o WhatsApp é real e os envios são reais.** O painel mostra um banner permanente de teste local. As pesquisas e o dashboard usam `DATA_DIR/local-tests.json`, com gravação protegida em disco e retomada após reinício. As pendências recebidas usam `DATA_DIR/local-inbox`. Os dados ficam separados da demonstração e da planilha. As rotas de simular respostas permanecem desabilitadas; responda pelo WhatsApp.

O JSON Google e o ID da planilha são ignorados nesse modo. A IA é opcional; sem configuração, números são classificados e texto livre vai para revisão do RH. Não há migração automática dos testes para o Sheets. Para o piloto com planilha, configure as credenciais e altere para `APP_MODE=real`; uma falha do Google nesse modo continua sendo reportada e nunca provoca troca silenciosa para armazenamento local.

## Configurar o piloto real

Copie `.env.example` para `.env` se ainda não existir. Mantenha esse arquivo fora do Git e com permissão `600`. Configure:

| Variável                                | Uso                                                                                                                                      |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_MODE=real`                         | Ativa Google Sheets e WPPConnect reais.                                                                                                  |
| `RH_USER`                               | Usuário único do RH; padrão `rh`.                                                                                                        |
| `RH_PASSWORD`                           | Senha forte de pelo menos 12 caracteres.                                                                                                 |
| `SESSION_SECRET`                        | Segredo aleatório com pelo menos 32 caracteres; `openssl rand -hex 32`.                                                                  |
| `APP_ORIGIN`                            | Origem exata da interface, sem barra final, por exemplo `https://escuta.suaempresa.com.br`. Em desenvolvimento, `http://localhost:5173`. |
| `PORT`                                  | Porta do backend, padrão `3001`.                                                                                                         |
| `NODE_ENV`                              | `production` na implantação com HTTPS; ativa cookie Secure.                                                                              |
| `DATA_DIR`                              | Diretório absoluto persistente e privado na produção.                                                                                    |
| `GOOGLE_APPLICATION_CREDENTIALS`        | Caminho absoluto do JSON da conta de serviço.                                                                                            |
| `GOOGLE_SHEET_ID`                       | ID da planilha privada.                                                                                                                  |
| `CHROME_PATH`                           | Caminho do Chrome/Chromium, por exemplo `/usr/bin/google-chrome`.                                                                        |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | Provedor compatível com Chat Completions e JSON. Sem chave/modelo, há revisão manual.                                                    |

### Google Sheets

1. No Google Cloud, crie um projeto, habilite a **Google Sheets API** e crie uma conta de serviço.
2. Gere a chave JSON dessa conta e armazene-a fora do repositório, por exemplo `/var/lib/escuta/secrets/google.json`, legível apenas pelo usuário do serviço.
3. Crie uma planilha privada e compartilhe como **Editor** apenas com o e-mail `client_email` da conta de serviço e os administradores autorizados. Não publique a planilha nem ative acesso por link.
4. Copie o trecho entre `/d/` e `/edit` da URL da planilha para `GOOGLE_SHEET_ID`.
5. Defina o caminho do JSON em `GOOGLE_APPLICATION_CREDENTIALS`. O Google Auth também suporta credenciais padrão do ambiente quando disponíveis.
6. Ao iniciar em modo real, o backend prepara três abas. A aba padrão vazia pode ser removida manualmente se desejado.

As abas são:

- **Pesquisas**: uma linha por pesquisa, com colunas legíveis de nome, WhatsApp, criação/envio/encerramento, status, pergunta atual, três respostas originais, motivos classificados, revisão e um campo legado de atendimento. As colunas técnicas A (`id`) e B (`dados_json`, oculta) mantêm o controle do sistema.
- **Mensagens**: uma linha por mensagem do bot ou da pessoa, com ID da pesquisa, nome, WhatsApp, quem falou, data de registro em UTC, texto original, estado da mensagem, ID no WhatsApp e tipo. Apresentação, perguntas, respostas, recusa e encerramento permanecem registrados. Colunas técnicas A/B preservam deduplicação e retomada; B é ocultada na preparação.
- **Configuracoes**: chave/valor; guarda a abertura editável.

A preparação congela a primeira linha e destaca os cabeçalhos. Registros antigos A:B são preservados e recebem as colunas de leitura automaticamente. Abas com formato incompatível não são sobrescritas. As colunas legíveis são projeções dos registros técnicos: alterações manuais nelas não substituem as respostas originais e serão recalculadas pelo sistema.

A coluna JSON mantém o armazenamento simples e permite gravar resposta, andamento e mensagem pendente no mesmo `values.batchUpdate`. O RH opera exclusivamente pelo painel. As linhas são procuradas pelo ID a cada gravação; reordenar registros não muda sua identidade. Não edite, apague ou ordene intervalos enquanto o backend estiver gravando. Não adicione linhas vazias dentro dos dados nem altere o formato. São enviados valores `RAW`, sem interpretação de fórmulas.

Para conferir a autorização sem enviar WhatsApp nem alterar a planilha:

```bash
npm run sheets:check
```

Esse comando confirma somente acesso de leitura e não muda `APP_MODE`. Para ativar a gravação, é necessário autenticar uma conta com permissão de Editor na planilha, configurar `APP_MODE=real` e reiniciar. O backend prepara a estrutura ao iniciar e grava cada resposta/mensagem durante a conversa; não espera a conclusão da pesquisa. O link da planilha e o estado de uso aparecem em **Configurações → Armazenamento**.

A planilha indicada para este piloto está configurada em `GOOGLE_SHEET_ID` no `.env`. Enquanto a credencial não estiver disponível, `APP_MODE=local` continua gravando em arquivo, sem afirmar sincronização com o Google. Testes locais anteriores não são enviados à planilha automaticamente. O comando de verificação não cria credenciais nem concede permissões.

### WhatsApp / WPPConnect

Foi fixada a versão estável **2.3.5**. APIs conferidas na documentação e nas declarações do pacote instalado: `create(CreateOptions)`, `catchQR`, `statusFind`, `onStateChange`, `checkNumberStatus`, `sendText`, `onMessage` e `getPnLidEntry`.

Referências oficiais consultadas em 23/10/2026:

- [Releases do WPPConnect](https://github.com/wppconnect-team/wppconnect/releases)
- [Criação da sessão](https://wppconnect.io/wppconnect/functions/create.html)
- [Opções de criação](https://wppconnect.io/wppconnect/interfaces/CreateOptions.html)
- [APIs de mensagens e conexão](https://wppconnect.io/wppconnect/classes/Whatsapp.html)
- [Google Sheets values.batchUpdate](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/batchUpdate)

Instale Chrome/Chromium e suas bibliotecas de sistema no host. Se não usar `CHROME_PATH`, instale o navegador esperado pelo Puppeteer (a instalação npm sem `PUPPETEER_SKIP_DOWNLOAD` permite esse download). Execute como usuário comum com suporte ao sandbox do navegador. A aplicação não desativa o sandbox do Chrome em produção.

Entre em **Configurações → Conectar / reconectar**. Leia o QR Code com **WhatsApp → Aparelhos conectados**. O QR só é servido em rota autenticada; não aparece nos logs. O estado é atualizado a cada 15 segundos. Não ocorre disparo de pesquisas ao iniciar, conectar ou reconectar.

**WPPConnect automatiza o WhatsApp Web e não equivale à API oficial da Meta.** Backend e navegador precisam permanecer ativos. Alterações do WhatsApp Web podem exigir atualização e novo teste da biblioteca. Entrega e leitura não são afirmadas: o painel informa apenas **enviada** após `sendText` retornar um identificador. Números são verificados com `checkNumberStatus` antes de enviar. São ignorados grupos, status, notificações, mensagens próprias e formatos diferentes de texto. O mapeamento de contatos LID utiliza `getPnLidEntry`; falhas de resolução são ignoradas, sem responder a um número inferido.

Mensagens de números sem pesquisa ativa não recebem resposta. A equivalência de número brasileiro com/sem o nono dígito evita perder uma resposta de identificador legado do WhatsApp. Pesquisas anteriores são preservadas; uma nova exige a ação explícita **Nova pesquisa**, e duas pesquisas ativas para o mesmo número são bloqueadas.

### IA

O backend chama `${AI_BASE_URL}/chat/completions` usando o modelo configurado e `response_format: { type: "json_object" }`. O provedor precisa suportar esse contrato. Nunca coloque a chave no frontend ou em variáveis `VITE_*`.

Respostas de `1` a `7` são classificadas diretamente, sem IA. O texto livre é enviado como dado do usuário separado das instruções fixas, sem anexar nome, telefone ou histórico da pesquisa. Na demonstração, chamadas externas à IA ficam desativadas, mesmo com credenciais presentes. O texto da própria pessoa pode conter dados pessoais; configure um provedor aprovado pelo RH. A saída passa por esquema Zod restrito às sete categorias, com categoria anulável e indicação de ambiguidade. Categorias inválidas, respostas inválidas, erros HTTP, timeout de 12 segundos ou ausência de configuração resultam em **revisão pendente**, preservando a resposta e continuando a pesquisa. Não há perguntas geradas livremente. Ambiguidade vai para revisão, sem insistência.

Em **Ver respostas → Revisão do RH**, o RH pode corrigir a classificação a partir do texto original. As três respostas originais permanecem preservadas.

## Persistência, falhas e retomada

Use **uma única instância** do backend para cada planilha. Todas as operações são serializadas; eventos do WhatsApp também preservam a ordem, inclusive durante resolução LID. Não use cluster, múltiplos workers, escalonamento horizontal ou outro escritor da mesma planilha. Um lock no `DATA_DIR` impede duas instâncias locais e permite retomar após a morte do processo anterior.

Cada resposta é gravada antes de enviar a próxima pergunta. IDs recebidos são deduplicados. Recebimentos são primeiramente registrados em um pequeno inbox durável privado em `DATA_DIR/inbox`. Se o Sheets falhar, esse arquivo permanece até a recuperação. Esse inbox é apenas um registro temporário de transporte; o armazenamento principal continua sendo o Sheets. A contagem aparece em Configurações. Depois de corrigir a planilha, abra a pesquisa e clique em **Processar respostas pendentes desta pesquisa**. A recuperação não envia em massa nem roda automaticamente ao reiniciar ou reconectar. Eventos sincronizados com timestamp anterior à conexão são salvos sem resposta automática e aguardam a recuperação explícita da pesquisa.

O controle de saída é gravado como `sending` **antes** da chamada ao WhatsApp. Se houver queda nessa janela ou timeout de 20 segundos na chamada de envio, o resultado fica **incerto**. Uma falha anterior ao envio, como não conseguir validar o número, é registrada como falha e não confirma envio. Um retorno com ID confirma envio, sem afirmar entrega ou leitura. Estados `sending` encontrados ao reiniciar passam a `uncertain`.

Para resolver: abra **Ver respostas**, confira a conversa no WhatsApp e escolha **Conferi: já foi enviada** ou **Conferi: enviar agora**. Ambas exigem confirmação explícita. O processamento aguarda a resolução das perguntas pendentes. Não há repetição automática de envios incertos. A confirmação manual de uma abertura usa a data original do registro pendente como aproximação da data de envio; confira o período no piloto se isso for relevante.

As chamadas ao Sheets possuem timeout de 15 segundos e até três novas tentativas com espera exponencial e jitter para HTTP 429/5xx. Gravações usam os mesmos intervalos e IDs nas tentativas. Erros definitivos deixam os registros e o inbox disponíveis para o RH. Não há como garantir processamento exatamente uma vez entre WhatsApp e Sheets: em resultado incerto, a conferência humana evita um reenvio cego.

**Persistir em disco protegido**:

- `.env` e credenciais Google, fora do Git;
- `DATA_DIR/whatsapp` (tokens e perfil persistente do navegador);
- `DATA_DIR/inbox` (mensagens ainda não persistidas/processadas);
- `DATA_DIR/demo.json` e `demo-inbox`, apenas na demonstração.

O backend usa permissões restritas (`umask 077`, diretórios `700`, arquivos `600`). Mantenha backup protegido da planilha e dos diretórios persistentes. A sessão dá acesso ao WhatsApp: limite o acesso ao usuário do serviço. Não configure volumes efêmeros para esses diretórios.

## Dashboard e operação do RH

O dashboard lê o Sheets exclusivamente pelo backend e mantém cache de 15 segundos. Filtros não provocam nova consulta durante essa janela. Se houver falha e existir cache, ele é exibido com aviso e horário da última atualização; sem cache, há erro explícito. O histórico também atualiza a cada 15 segundos. Não há dados de demonstração em modo real.

A taxa de participação é **concluídas ÷ efetivamente enviadas × 100**. Numerador e denominador usam a mesma seleção pela data de envio, incluindo conclusões posteriores. Divisão por zero retorna zero. Envios incertos ficam fora da base até resolução. Falhas sem data de envio usam a data de criação no filtro e são identificadas no painel. O período usa datas ISO do armazenamento (UTC); a apresentação dos horários usa o fuso do navegador. O indicador não é taxa de turnover.

Rankings principal e adicional têm bases separadas, sem contar classificações pendentes como categorias inventadas. A evolução mensal é agrupada pelo mês de envio. Comentários mostram a resposta original da terceira pergunta; `pular` é preservado nos detalhes e omitido da lista de comentários.

“Não” na pergunta 2 significa ausência de outro motivo. “Pular” na pergunta 3 conclui normalmente. Recusas explícitas encerram a pesquisa. Pedidos de pessoa/atendente/RH encerram a automação e ficam sinalizados no histórico e nos detalhes, sem promessa de prazo. O RH deve acompanhar esses pedidos pelo painel.

## BI e exportação para apresentação

O layout segue a referência visual fornecida pelo RH: navegação escura, indicadores no topo, faixa de acompanhamento, principal insight em vermelho suave e gráficos lado a lado no desktop. O gráfico de motivos mostra categorias com respostas e seus valores/percentuais. A evolução abre em colunas mensais e pode ser alternada para linhas, mantendo os mesmos dados. Em telas menores os blocos se reorganizam verticalmente.

O menu **Exportar** reúne PowerPoint, CSV e PDF; funciona também por teclado (setas, Home/End e Esc). O botão ao lado ativa o modo apresentação. O indicador no cabeçalho consulta a rota autenticada `/api/whatsapp/status` a cada 15 segundos, sem consultar a planilha nem expor o QR Code. Mostra “Conectado” apenas quando o adaptador confirma esse estado; demonstração e desconexão são identificadas separadamente.

O dashboard tem três visões:

- **Visão executiva:** motivo principal mais frequente, participação, ranking principal/adicional, evolução mensal, funil das respostas, distribuição dos estados e pontos de atenção. Meses sem envios entre o primeiro e o último mês aparecem com zero, até 120 meses de intervalo; históricos maiores mostram os meses observados.
- **Assuntos e outros motivos:** combina principal e adicional com **uma contagem por pesquisa e categoria**, apresenta temas dos textos e aprofunda o grupo “Outro motivo”. A soma dos assuntos pode ultrapassar a base porque cada pessoa pode declarar mais de um motivo.
- **Explorar respostas:** abre as respostas originais e permite filtrar por categoria, tema, revisão e palavra no nome/texto, com paginação. Os recortes alteram a lista de relatos; indicadores e exportações mantêm o período completo, como informado na interface.

Os atalhos de 30, 90 e 180 dias selecionam datas em UTC. Com início e fim definidos, o período anterior tem a mesma quantidade de dias e termina na véspera do período atual. As diferenças de participação são expressas em **pontos percentuais**, sem atribuir causalidade. A comparação usa o estado atual das pesquisas de cada coorte, não um snapshot histórico daquele momento. Sem base anterior, a interface informa que não há comparação. O botão Atualizar força a consulta; atualizações periódicas e filtros aproveitam o cache curto. Falhas preservam o snapshot com aviso de desatualização até uma consulta bem-sucedida.

Os **temas textuais são exploratórios**: regras de palavras-chave normalizadas abrangem remuneração, liderança, carreira, jornada, ambiente, reconhecimento, processos, estrutura, deslocamento e questões pessoais. Cada pesquisa conta uma vez por tema nas três respostas e pode aparecer em vários temas. Uma palavra negada ou citada em outro contexto também pode ser contada. Essa leitura **não identifica sentimento, não confirma causa, não altera o motivo declarado e não é uma nova classificação por IA**. O RH deve ler os relatos antes de decidir. Funciona sem credenciais de IA.

“Outro motivo” permanece como categoria. Sua análise apresenta quantidade de pesquisas, temas nesse grupo, pesquisas sem temas reconhecidos e acesso direto aos textos originais. Não são acrescentadas perguntas ao WhatsApp.

As exportações usam o snapshot exibido e identificam período, ambiente (demo/local/real), bases e última atualização:

- **PowerPoint (.pptx):** sete slides em 16:9 com visão executiva, motivos principais, adicionais, evolução, temas, “Outro motivo” e método/pontos de atenção. Os gráficos são editáveis e contêm dados agregados incorporados. O slide de temas mostra até os sete mais frequentes, conforme sua legenda. Não inclui nomes, telefones ou textos originais.
- **CSV:** indicadores, motivos, assuntos, evolução e temas com suas bases; UTF-8 com BOM, ponto e vírgula e decimal brasileiro. Sem nomes, telefones ou respostas originais.
- **PDF:** abre a impressão do navegador para salvar o resumo agregado da visão atual. Oculta navegação e relatos identificados, preservando o aviso de teste/demonstração e o horário do snapshot. Se necessário, configure paisagem e impressão de fundos no navegador.

O **Modo apresentação** amplia o painel e oculta a navegação; o botão de saída ou `Esc` restaura a tela. Bibliotecas de gráficos e PowerPoint são carregadas quando necessárias. Nenhuma API externa é chamada para exportar.

Os testes verificam bases, coortes, duplicidade de assuntos, temas, “Outro”, empates, base vazia, meses sem envio, cache em falha, datas inválidas e estrutura real do PPTX (slides, gráficos e planilhas incorporadas). O navegador verifica downloads reais, filtros e desktop/celular com dados fictícios isolados. Os slides não foram inspecionados visualmente dentro do Microsoft PowerPoint/LibreOffice neste ambiente.

Referências oficiais: [Recharts](https://recharts.github.io/en-US/api/) e [PptxGenJS](https://gitbrent.github.io/PptxGenJS/docs/api-charts.html).

## Build e execução contínua

```bash
npm run check
npm test
npm run build
# Em produção: APP_ORIGIN precisa corresponder à URL HTTPS pública.
npm start
```

`npm start` serve frontend compilado e API na mesma porta. Para um teste local do build, use `NODE_ENV=development` e `APP_ORIGIN=http://localhost:3001`, abrindo essa mesma origem. Em desenvolvimento, Vite na porta 5173 encaminha `/api` ao backend em 3001.

Para operação contínua, instale um serviço de sistema ou supervisione um único processo. Exemplo de unit systemd, ajustando usuário, caminhos e binário Node:

```ini
[Unit]
Description=Escuta de Saída Magnum Tires
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=escuta
WorkingDirectory=/opt/escuta
EnvironmentFile=/opt/escuta/.env
ExecStart=/usr/bin/node /opt/escuta/dist/server/index.js
Restart=on-failure
RestartSec=10
UMask=0077
KillMode=control-group
TimeoutStopSec=45

[Install]
WantedBy=multi-user.target
```

Configure `DATA_DIR=/var/lib/escuta` e um proxy reverso com HTTPS apontando para `127.0.0.1:3001`. Restrinja a porta do backend à rede/host apropriado via firewall. O cookie é HttpOnly, SameSite Strict, Secure em produção e expira após oito horas. Mutações verificam a origem exata. Login possui limite de tentativas. A política de headers é aplicada por Helmet. Não há segredos nem respostas em localStorage.

Após reinício, entre no painel e reconecte a sessão. O perfil persistido pode dispensar novo QR. A conexão é deliberadamente uma ação do RH; nenhuma pesquisa é enviada no boot. Recuperações de mensagens são específicas por pesquisa. Para manter a operação, o RH precisa verificar conexão e pendências depois de uma reinicialização.

## Verificações

```bash
npm test               # testes de domínio, falhas, adaptadores e API; todos com mocks
npm run build          # TypeScript frontend/backend e build de produção
npm run test:e2e       # Chrome real, transporte demo, desktop e celular
```

Resultado verificado nesta entrega: **38 testes de backend/adaptadores/exportação, 8 testes de navegador e build de produção aprovados**. A gravação Sheets foi exercitada com mocks, incluindo conversa completa, retomada, colunas legíveis, dados legados e proteção de abas incompatíveis. Os testes de navegador verificam desktop/celular, o layout da referência, o menu por teclado, o estado da conexão, o BI e as exportações. A gravação na planilha real ainda depende de credencial Google autorizada; a conexão WhatsApp requer pareamento pelo QR.

O teste de navegador usa `/usr/bin/google-chrome`; substitua com `PLAYWRIGHT_CHROME_PATH=/caminho/do/navegador npm run test:e2e`. Ele cria um `DATA_DIR` exclusivo, com credenciais apenas de teste, e não usa `.env` real nem conecta WhatsApp/Sheets. Imagens são salvas em `test-results/`, ignorado no Git.

Cobertura: três perguntas; números; “não” na pergunta 2; “pular” na pergunta 3; recusa; encerramento sem atendimento; mensagens e cliques duplicados; contato desconhecido; gravação indisponível; recuperação após reinicialização; inbox durável; envio incerto sem reenvio; falha ao enviar a próxima pergunta; nono dígito brasileiro; bloqueio de disparos retroativos; interpretação contextual de pedidos; esquema e falhas da IA; atualização Sheets pelo ID após reordenação; coorte e divisão por zero dos indicadores; autenticação e bloqueio de origem; fluxo completo, dashboard e configurações em 1440 × 1000 e 390 × 844.

**Limites da verificação:** os adaptadores reais foram implementados, mas a autenticação Google, uma sessão WhatsApp real e chamadas a um provedor real de IA precisam ser validados com as credenciais do piloto. Os testes usam mocks e demonstração e não enviam mensagens reais. Leitura integral das abas e uma fila global são escolhas do piloto, adequadas a baixo volume; acompanhe latência e cotas antes de ampliar. A autenticação possui um único usuário de RH, sem gestão individual ou trilha de auditoria por pessoa. A identificação de recusa e encerramento usa regras de texto para expressões comuns; variações linguísticas não reconhecidas podem exigir intervenção manual. Áudio, botões, lembretes e filtros por unidade/setor/tempo de empresa não fazem parte desta versão.

## Organização do código

```text
client/             Interface React: envio, histórico, detalhes, dashboard, configurações
server/app.ts       Rotas, validação, cache e proteção da API
server/auth.ts      Login, cookie assinado e expiração
server/whatsapp.ts  Adaptador WPPConnect e transporte de demonstração
server/survey.ts    Máquina das três perguntas, idempotência e pendências
server/ai.ts        Regras numéricas, provedor e validação estruturada
server/storage.ts   Google Sheets, armazenamento demo e serialização
server/inbox.ts     Recebimentos temporários duráveis
server/metrics.ts   Indicadores e bases
server/domain.ts    Modelo e textos fixos
server/runtime.ts   Modos demo/local/real e seleção explícita do armazenamento
server/index.ts     Configuração, instância única e execução
scripts/            Configuração segura da demonstração
tests/              Testes com mocks e fluxo no navegador
```

### Dashboard por região e setor

O dashboard possui as abas **Visão geral**, **Regiões e setores** e **Respostas**. O menu **Mais filtros** permite mudar a referência do período entre envio e desligamento, comparar com o período anterior e abrir a análise de assuntos e “Outro motivo”. Região, unidade e setor filtram indicadores, respostas e exportações. Clicar em uma barra ou célula abre as respostas que sustentam o recorte.

No envio, expanda **Dados para análise por região, setor e tempo de empresa** para informar região, unidade, setor, admissão e desligamento. Essas informações também podem ser preenchidas nos detalhes de uma pesquisa existente, sem reenviar o convite. No Sheets, são projetadas nas colunas R:V da aba Pesquisas. Registros antigos sem esses campos são agrupados em **Não informado**; não há atribuição automática de regiões ou setores. Ao filtrar pela data de desligamento, pesquisas sem essa data ficam fora do recorte.

Os gráficos de motivos usam pesquisas **concluídas com motivo principal classificado**. A participação usa concluídas divididas pelos convites com envio confirmado no recorte. A matriz mostra o percentual sobre a base classificada de cada setor/região. O CSV contém os filtros e agregados organizacionais; o PowerPoint inclui nove slides, com região e setor. O dashboard operacional apresenta somente dados do projeto, sem uma fonte de registros fictícios. Na visão geral, o gráfico **O que as pessoas sugerem?** agrupa por palavras-chave os textos da resposta à pergunta 3 e permite abrir os relatos correspondentes. Esse agrupamento é exploratório: não substitui a leitura das respostas nem representa classificação causal ou análise de sentimento.

### Teste de opções tocáveis no WhatsApp

`WHATSAPP_INTERACTIVE=true` habilita listas de motivos nas perguntas 1 e 2 e o botão **Pular** na pergunta 3. `false` mantém o envio de texto. A alteração exige reiniciar o servidor. O teste mantém as três perguntas atuais; não altera o questionário para as quatro perguntas estratégicas propostas.

Em **Configurações**, conecte o WhatsApp pelo QR Code; em **Enviar pesquisa**, envie um convite para um número seu de teste. Escolha um motivo na lista, selecione **Nenhum outro motivo** na pergunta seguinte e escreva uma sugestão ou toque em **Pular**. Confira as respostas no histórico. Não há opção de atendimento humano. Se a pessoa digitar um pedido de atendente ou acionar um botão antigo dessa opção, a pesquisa é encerrada com agradecimento, sem abrir atendimento. Também é possível responder por número ou texto. Em modo demo, os detalhes da pesquisa oferecem botões para simular esses toques, sem WhatsApp real.

Cada opção é vinculada à pesquisa, à pergunta e à mensagem original. Toques repetidos ou em perguntas anteriores não são contados na etapa seguinte. Os nomes escolhidos ficam no histórico de mensagens; as respostas estruturadas usam os códigos das categorias para não serem confundidas com relatos livres na análise textual. IDs e opções são preservados no registro técnico e na recuperação do inbox.

A exibição de listas e botões depende da compatibilidade do WhatsApp/WPPConnect e precisa ser conferida no celular. Se o método de lista não estiver disponível, o adaptador escolhe o envio por texto antes de enviar. Quando uma chamada interativa falha sem confirmação, o envio fica incerto e não é repetido automaticamente; confira a conversa antes de usar as ações de resolução no painel. Nenhuma conexão ou mensagem de teste é iniciada automaticamente.

### Enviar outra pesquisa para o mesmo número

No histórico, **Enviar novamente** usa o contato original armazenado no servidor, sem precisar digitar o telefone. Após confirmação, cria uma pesquisa com novo ID e mantém o histórico e os dados organizacionais. Uma pesquisa ativa para o contato é encerrada antes do novo convite; pesquisas já concluídas permanecem intactas. Apenas a nova pesquisa recebe as próximas respostas. Cliques em opções da pesquisa anterior não avançam a nova.

Repetições da mesma solicitação usam uma chave de idempotência. Se houver mensagens pendentes ou com resultado incerto, confira e resolva o envio nos detalhes antes de tentar criar outra pesquisa. A nova pesquisa também exige WhatsApp conectado. Nenhuma pesquisa é reenviada automaticamente.
