# Escuta de Saída — Magnum Tires

Aplicação funcional para o RH enviar e acompanhar uma pesquisa de saída de três perguntas pelo WhatsApp. Backend Node.js/TypeScript, frontend React/TypeScript, integração direta com Baileys 7.0.0-rc14 e Google Sheets privado. Sem banco adicional e sem agendamento automático de lembretes.

No histórico, **Enviar lembrete** fica abaixo de **Enviar novamente**, disponível
para pesquisas enviadas que estejam aguardando resposta ou em andamento. O envio
é manual, lembra que a participação é opcional e repete a pergunta atual com suas
opções. Mantém a mesma pesquisa, respostas, datas e contagens do dashboard. Cada
lembrete é registrado no histórico de mensagens e no Sheets com o tipo Lembrete.
Solicitações repetidas com a mesma chave não reenviam a mensagem; resultados
incertos precisam ser conferidos nos detalhes antes de outro lembrete.

## Iniciar a demonstração

Requisitos: Node.js 20.19+ e npm. Instale as dependências e configure um ambiente de demonstração:

```bash
npm ci
npm run setup:demo
npm run dev
```

Abra **http://localhost:5173**. Usuário `rh`; a senha gerada está em `RH_PASSWORD` no arquivo `.env`. O script não sobrescreve um `.env` existente. A demonstração também exige autenticação.

1. Informe um nome fictício e um telefone brasileiro de formato válido.
2. Clique em **Enviar convite**. Em demonstração, o transporte simula o envio e nenhuma mensagem sai para o WhatsApp.
3. No histórico, abra **Ver respostas**. Use as opções de demonstração para responder às três perguntas, uma por vez.
4. Consulte o dashboard e a apresentação em Configurações.

O cabeçalho identifica a conexão como **WhatsApp demonstração**. Os dados começam vazios e são persistidos em `DATA_DIR/demo.json`. Não há indicadores pré-fabricados. Respostas simuladas nunca são gravadas na planilha real. As rotas de simulação existem somente em `APP_MODE=demo`.

## Testar WhatsApp real sem o JSON do Google

Use este modo temporário para gerar o QR Code e testar a pesquisa pelo WhatsApp, sem configurar o Google Sheets:

```env
APP_MODE=local
```

Mantenha `RH_PASSWORD`, `SESSION_SECRET` e `APP_ORIGIN` configurados. Reinicie com `npm run dev`, entre em **http://localhost:5173** e abra **Configurações → Conectar / reconectar**. Leia o QR Code em WhatsApp → Aparelhos conectados. Nenhuma mensagem é enviada apenas por conectar; para testar a pesquisa, cadastre seu próprio número no formulário.

**Neste modo o WhatsApp é real e os envios são reais.** As pesquisas e o dashboard usam `DATA_DIR/local-tests.json`, com gravação protegida em disco e retomada após reinício. As pendências recebidas usam `DATA_DIR/local-inbox`. Os dados ficam separados da demonstração e da planilha. As rotas de simular respostas permanecem desabilitadas; responda pelo WhatsApp.

O JSON Google e o ID da planilha são ignorados nesse modo. A IA é opcional; sem configuração, números são classificados e texto livre fica sinalizado para análise do RH. Não há migração automática dos testes para o Sheets. Para o piloto com planilha, configure as credenciais e altere para `APP_MODE=real`; uma falha do Google nesse modo continua sendo reportada e nunca provoca troca silenciosa para armazenamento local.

## Configurar o piloto real

Copie `.env.example` para `.env` se ainda não existir. Mantenha esse arquivo fora do Git e com permissão `600`. Configure:

| Variável                                | Uso                                                                                                                                      |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_MODE=real`                         | Ativa Google Sheets e Baileys reais.                                                                                                     |
| `RH_USER`                               | Usuário reservado de recuperação; padrão `rh`.                                                                                           |
| `RH_PASSWORD`                           | Senha do acesso de recuperação (12+ caracteres); lida do ambiente ao iniciar o backend.                                                  |
| `RH_EMAIL_DOMAIN`                       | Domínio exato permitido para contas pessoais; padrão `magnumtires.com.br`.                                                               |
| `PAYROLL_SHEET_ID`, `PAYROLL_SHEET_TAB` | Planilha e aba da origem da folha; independentes da planilha de respostas.                                                               |
| `SESSION_SECRET`                        | Segredo aleatório com pelo menos 32 caracteres; `openssl rand -hex 32`.                                                                  |
| `APP_ORIGIN`                            | Origem exata da interface, sem barra final, por exemplo `https://escuta.suaempresa.com.br`. Em desenvolvimento, `http://localhost:5173`. |
| `PORT`                                  | Porta do backend, padrão `3001`.                                                                                                         |
| `NODE_ENV`                              | `production` na implantação com HTTPS; ativa cookie Secure.                                                                              |
| `DATA_DIR`                              | Diretório absoluto persistente e privado na produção.                                                                                    |
| `GOOGLE_APPLICATION_CREDENTIALS`        | Caminho absoluto do JSON da conta de serviço.                                                                                            |
| `GOOGLE_SHEET_ID`                       | ID da planilha privada.                                                                                                                  |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | Provedor compatível com Chat Completions e JSON. Sem chave/modelo, textos não classificados ficam sinalizados.                           |

### Google Sheets

1. No Google Cloud, crie um projeto, habilite a **Google Sheets API** e crie uma conta de serviço.
2. Gere a chave JSON dessa conta e armazene-a fora do repositório, por exemplo `/var/lib/escuta/secrets/google.json`, legível apenas pelo usuário do serviço.
3. Crie uma planilha privada e compartilhe como **Editor** apenas com o e-mail `client_email` da conta de serviço e os administradores autorizados. Não publique a planilha nem ative acesso por link.
4. Copie o trecho entre `/d/` e `/edit` da URL da planilha para `GOOGLE_SHEET_ID`.
5. Defina o caminho do JSON em `GOOGLE_APPLICATION_CREDENTIALS`. O Google Auth também suporta credenciais padrão do ambiente quando disponíveis.
6. Ao iniciar em modo real, o backend prepara três abas. A aba padrão vazia pode ser removida manualmente se desejado.

As abas são:

- **Pesquisas**: uma linha por pesquisa, com colunas legíveis de nome, WhatsApp, criação/envio/encerramento, status, pergunta atual, três respostas originais, motivos classificados, sinalização de classificação e uma coluna legada desativada. As colunas técnicas A (`id`) e B (`dados_json`, oculta) mantêm o controle do sistema.
- **Mensagens**: uma linha por mensagem do bot ou da pessoa, com ID da pesquisa, nome, WhatsApp, quem falou, data de registro em UTC, texto original, estado da mensagem, ID no WhatsApp e tipo. Apresentação, perguntas, respostas, recusa e encerramento permanecem registrados. Colunas técnicas A/B preservam deduplicação e retomada; B é ocultada na preparação.
- **Configuracoes**: chave/valor; guarda as apresentações, enunciados e opções editáveis da pesquisa.

A preparação congela a primeira linha e destaca os cabeçalhos. Registros antigos A:B são preservados e recebem as colunas de leitura automaticamente. Abas com formato incompatível não são sobrescritas. As colunas legíveis são projeções dos registros técnicos: alterações manuais nelas não substituem as respostas originais e serão recalculadas pelo sistema.

A coluna JSON mantém o armazenamento simples e permite gravar resposta, andamento e mensagem pendente no mesmo `values.batchUpdate`. O RH opera exclusivamente pelo painel. As linhas são procuradas pelo ID a cada gravação; reordenar registros não muda sua identidade. Não edite, apague ou ordene intervalos enquanto o backend estiver gravando. Não adicione linhas vazias dentro dos dados nem altere o formato. São enviados valores `RAW`, sem interpretação de fórmulas.

Para conferir a autorização sem enviar WhatsApp nem alterar a planilha:

```bash
npm run sheets:check
```

Esse comando confirma somente acesso de leitura e não muda `APP_MODE`. Para ativar a gravação, é necessário autenticar uma conta com permissão de Editor na planilha, configurar `APP_MODE=real` e reiniciar. O backend prepara a estrutura ao iniciar e grava cada resposta/mensagem durante a conversa; não espera a conclusão da pesquisa. O link da planilha e o estado de uso aparecem em **Configurações → Armazenamento**.

A planilha indicada para este piloto está configurada em `GOOGLE_SHEET_ID` no `.env`. Enquanto a credencial não estiver disponível, `APP_MODE=local` continua gravando em arquivo, sem afirmar sincronização com o Google. Testes locais anteriores não são enviados à planilha automaticamente. O comando de verificação não cria credenciais nem concede permissões.

### WhatsApp / Baileys

Versão **7.0.0-rc14**, selecionada para os testes de compatibilidade do chatbot e fixada sem intervalo em `package.json` e no lockfile. O pacote `baileys` é mantido pelo projeto [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys). A conexão usa WebSocket; Chrome, Puppeteer e `CHROME_PATH` não são necessários para o bot. Chrome continua sendo usado somente nos testes de interface.

A versão npm é independente da revisão do protocolo WhatsApp Web. A revisão incluída na rc14 foi recusada com código 405 na reconexão. O adaptador usa `2,3000,1056491763`, conferida nos Defaults oficiais em 03/12/2026; `WHATSAPP_WEB_VERSION` permite atualizar essa revisão sem trocar o pacote. O log registra o código de desconexão, sem imprimir credenciais.

Entre em **Configurações → Conectar / reconectar** e leia o QR em **WhatsApp → Aparelhos conectados**. O QR só é servido em rota autenticada e não aparece nos logs. Conectar não dispara pesquisas nem reenvios.

**Migração do WPPConnect:** o perfil anterior em `DATA_DIR/whatsapp` é preservado e não é convertido. Faça um primeiro pareamento manual para o Baileys. As credenciais e chaves Signal ficam em `DATA_DIR/whatsapp-baileys`, com diretório restrito ao usuário do processo (0700) e credenciais 0600. O backend tem um único escritor; mantenha esse diretório em volume persistente e protegido. A implementação usa `useMultiFileAuthState`; para múltiplas instâncias ou maior escala, será necessário um armazenamento de autenticação próprio com coordenação de escrita. Ao encerrar, fecha o socket com `end`, sem `logout`, preservando a sessão.

Baileys usa o protocolo do WhatsApp Web e não é a API oficial da Meta. O status **enviada** exige o ACK positivo do servidor WhatsApp, associado ao mesmo ID registrado antes de `relayMessage`; o retorno do socket sozinho não confirma envio, entrega ou leitura. Recusas exibem um código seguro no painel e ficam como falha; ausência de ACK fica incerta, sem reenvio automático. O destinatário é consultado com `onWhatsApp` antes do envio. São ignorados grupos, status, newsletters, mensagens próprias e mídia. Respostas de listas, botões e native-flow usam IDs persistidos; texto livre continua disponível. Contatos LID são resolvidos por `remoteJidAlt` ou pelo mapeamento PN do Baileys, sem inferir o número a partir do LID.

Referências: [exemplo oficial de sessão e eventos](https://github.com/WhiskeySockets/Baileys/blob/master/Example/example.ts), [tipos oficiais de mensagem e relay](https://github.com/WhiskeySockets/Baileys/blob/master/src/Types/Message.ts).

Mensagens de números sem pesquisa ativa não recebem resposta. A equivalência de número brasileiro com/sem o nono dígito evita perder uma resposta de identificador legado do WhatsApp. Pesquisas anteriores são preservadas; uma nova exige a ação explícita **Enviar novamente**, e duas pesquisas ativas para o mesmo número são bloqueadas.

### IA

O backend chama `${AI_BASE_URL}/chat/completions` usando o modelo configurado e `response_format: { type: "json_object" }`. O provedor precisa suportar esse contrato. Nunca coloque a chave no frontend ou em variáveis `VITE_*`.

Respostas de `1` a `8` são classificadas diretamente, sem IA. O texto livre é enviado como dado do usuário separado das instruções fixas, sem anexar nome, telefone ou histórico da pesquisa. Na demonstração, chamadas externas à IA ficam desativadas, mesmo com credenciais presentes. O texto da própria pessoa pode conter dados pessoais; configure um provedor aprovado pelo RH. A saída passa por esquema Zod restrito às opções da pergunta daquela pesquisa (o padrão contém oito categorias), com categoria anulável e indicação de ambiguidade. Categorias inválidas, respostas inválidas, erros HTTP, timeout de 12 segundos ou ausência de configuração resultam em **revisão pendente**, preservando a resposta e continuando a pesquisa. Não há perguntas geradas livremente. Ambiguidade vai para revisão, sem insistência.

Em **Ver respostas**, o RH consulta a resposta original e a sinalização de classificação. As respostas e classificações são somente leitura: a interface e a API bloqueiam a edição manual. Os dados organizacionais podem ser corrigidos separadamente.

## Persistência, falhas e retomada

Use **uma única instância** do backend para cada planilha. Todas as operações são serializadas; eventos do WhatsApp também preservam a ordem, inclusive durante resolução LID. Não use cluster, múltiplos workers, escalonamento horizontal ou outro escritor da mesma planilha. Um lock no `DATA_DIR` impede duas instâncias locais e permite retomar após a morte do processo anterior.

Cada resposta é gravada antes de enviar a próxima pergunta. IDs recebidos são deduplicados. Recebimentos são primeiramente registrados em um pequeno inbox durável privado em `DATA_DIR/inbox`. Se o Sheets falhar, esse arquivo permanece até a recuperação. Esse inbox é apenas um registro temporário de transporte; o armazenamento principal continua sendo o Sheets. A contagem aparece em Configurações. Depois de corrigir a planilha, abra a pesquisa e clique em **Processar respostas pendentes desta pesquisa**. A recuperação não envia em massa nem roda automaticamente ao reiniciar ou reconectar. Eventos sincronizados com timestamp anterior à conexão são salvos sem resposta automática e aguardam a recuperação explícita da pesquisa.

O controle de saída é gravado como `sending` **antes** da chamada ao WhatsApp. Se houver queda nessa janela ou timeout de 20 segundos na chamada de envio, o resultado fica **incerto**. Uma falha anterior ao envio, como não conseguir validar o número, é registrada como falha e não confirma envio. Um retorno do socket com ID, sozinho, não confirma envio. O adaptador exige ACK positivo do servidor WhatsApp, sem afirmar entrega ou leitura. Estados `sending` encontrados ao reiniciar passam a `uncertain`.

Para resolver: abra **Ver respostas**, confira a conversa no WhatsApp e escolha **Conferi: já foi enviada** ou **Conferi: enviar agora**. Ambas exigem confirmação explícita. O processamento aguarda a resolução das perguntas pendentes. Não há repetição automática de envios incertos. A confirmação manual de uma abertura usa a data original do registro pendente como aproximação da data de envio; confira o período no piloto se isso for relevante.

As chamadas ao Sheets possuem timeout de 15 segundos e até três novas tentativas com espera exponencial e jitter para HTTP 429/5xx. Gravações usam os mesmos intervalos e IDs nas tentativas. Erros definitivos deixam os registros e o inbox disponíveis para o RH. Não há como garantir processamento exatamente uma vez entre WhatsApp e Sheets: em resultado incerto, a conferência humana evita um reenvio cego.

**Persistir em disco protegido**:

- `.env` e credenciais Google, fora do Git;
- `DATA_DIR/whatsapp-baileys` (credenciais e chaves da sessão Baileys; obrigatório persistir);
- `DATA_DIR/whatsapp` (perfil anterior WPPConnect preservado, se existente);
- `DATA_DIR/inbox` (mensagens ainda não persistidas/processadas);
- `DATA_DIR/demo.json` e `demo-inbox`, apenas na demonstração.

O backend usa permissões restritas (`umask 077`, diretórios `700`, arquivos `600`). Mantenha backup protegido da planilha e dos diretórios persistentes. A sessão dá acesso ao WhatsApp: limite o acesso ao usuário do serviço. Não configure volumes efêmeros para esses diretórios.

## Dashboard e operação do RH

Os indicadores de pesquisas leem o armazenamento do modo ativo exclusivamente pelo backend (Google Sheets no modo real; arquivo local nos modos local/demo), com cache de 15 segundos. Os gráficos de tipos de desligamento usam a cópia importada da folha, conforme descrito abaixo. Filtros não provocam nova consulta durante essa janela. Se houver falha e existir cache, ele é exibido com aviso e horário da última atualização; sem cache, há erro explícito. O histórico também atualiza a cada 15 segundos. Não há dados de demonstração em modo real.

A taxa de participação é **concluídas ÷ efetivamente enviadas × 100**. Numerador e denominador usam a mesma seleção pela data de envio, incluindo conclusões posteriores. Divisão por zero retorna zero. Envios incertos ficam fora da base até resolução. Falhas sem data de envio usam a data de criação no filtro e são identificadas no painel. O período usa datas ISO do armazenamento (UTC); a apresentação dos horários usa o fuso do navegador. O indicador não é taxa de turnover.

Rankings principal e adicional têm bases separadas, sem contar classificações pendentes como categorias inventadas. A evolução mensal usa a referência de data selecionada no dashboard (envio por padrão; desligamento quando selecionado). Comentários mostram a resposta original da terceira pergunta; `pular` é preservado nos detalhes e omitido da lista de comentários.

“Não” na pergunta 2 significa ausência de outro motivo. “Pular” na pergunta 3 conclui normalmente. Recusas explícitas encerram a pesquisa. Pedidos de pessoa/atendente/RH encerram a automação e ficam sinalizados no histórico e nos detalhes, sem promessa de prazo. O RH deve acompanhar esses pedidos pelo painel.

## BI e exportação para apresentação

A visão geral segue a referência People Analytics fornecida pelo RH: fundo claro, cartões arredondados, participação em destaque vermelho com anel proporcional, motivos principais em rosca, evolução em áreas, motivos adicionais em barras e participação por unidade. Os quatro gráficos aparecem antes da análise por tipo de desligamento. A legenda dos motivos principais mostra sempre todas as categorias, inclusive as zeradas, em uma área de altura fixa com rolagem interna. O quadro mantém o tamanho com ou sem respostas; a rosca representa somente os motivos com ocorrências reais. Menus dos gráficos abrem os relatos, e legendas permitem filtrar ou selecionar séries. No celular os blocos se reorganizam verticalmente. O mesmo padrão de cartões, tipografia e paleta vermelha/grafite se aplica às sugestões, tipos de desligamento, indicadores por unidade, rankings, evolução por unidade, assuntos e textos livres. Matrizes usam intensidade em rosa/vermelho e cinza neutro para zero; tabelas preservam cabeçalhos no celular e rolagem nas análises extensas.

O menu **Exportar** reúne PowerPoint, CSV e PDF; funciona também por teclado (setas, Home/End e Esc). O botão ao lado ativa o modo apresentação. O indicador no cabeçalho consulta a rota autenticada `/api/whatsapp/status` a cada 15 segundos, sem consultar a planilha nem expor o QR Code. Mostra “Conectado” apenas quando o adaptador confirma esse estado; demonstração e desconexão são identificadas separadamente.

O dashboard tem três visões:

- **Visão executiva:** motivo principal mais frequente, participação, ranking principal/adicional, evolução mensal, funil das respostas, distribuição dos estados e pontos de atenção. Meses sem envios entre o primeiro e o último mês aparecem com zero, até 120 meses de intervalo; históricos maiores mostram os meses observados.
- **Assuntos e outros motivos:** combina principal e adicional com **uma contagem por pesquisa e categoria**, apresenta temas dos textos e aprofunda o grupo “Outro motivo”. A soma dos assuntos pode ultrapassar a base porque cada pessoa pode declarar mais de um motivo.
- **Explorar respostas:** abre as respostas originais e permite filtrar por categoria, tema, revisão e palavra no nome/texto, com paginação. Os recortes alteram a lista de relatos; indicadores e exportações mantêm o período completo, como informado na interface.

Os atalhos de 30, 90 e 180 dias selecionam datas em UTC. Com início e fim definidos, o período anterior tem a mesma quantidade de dias e termina na véspera do período atual. As diferenças de participação são expressas em **pontos percentuais**, sem atribuir causalidade. A comparação usa o estado atual das pesquisas de cada coorte, não um snapshot histórico daquele momento. Sem base anterior, a interface informa que não há comparação. O botão Atualizar força a consulta; atualizações periódicas e filtros aproveitam o cache curto. Falhas preservam o snapshot com aviso de desatualização até uma consulta bem-sucedida.

Os **temas textuais são exploratórios**: regras de palavras-chave normalizadas abrangem remuneração, liderança, carreira, jornada, ambiente, reconhecimento, processos, estrutura, deslocamento e questões pessoais. Cada pesquisa conta uma vez por tema nas três respostas e pode aparecer em vários temas. Uma palavra negada ou citada em outro contexto também pode ser contada. Essa leitura **não identifica sentimento, não confirma causa, não altera o motivo declarado e não é uma nova classificação por IA**. O RH deve ler os relatos antes de decidir. Funciona sem credenciais de IA.

“Outro motivo” permanece como categoria. Sua análise apresenta quantidade de pesquisas, temas nesse grupo, pesquisas sem temas reconhecidos e acesso direto aos textos originais. Não são acrescentadas perguntas ao WhatsApp.

As exportações usam o snapshot exibido e identificam período, ambiente (demo/local/real), bases e última atualização:

- **PowerPoint (.pptx):** onze slides em 16:9 com visão executiva, motivos principais, adicionais, evolução, temas, “Outro motivo”, método/pontos de atenção, unidades, setores e tipos de desligamento. Os gráficos são editáveis e contêm dados agregados incorporados. O slide de temas mostra até os sete mais frequentes, conforme sua legenda. Não inclui nomes, telefones ou textos originais.
- **CSV:** indicadores, motivos, assuntos, evolução e temas com suas bases; UTF-8 com BOM, ponto e vírgula e decimal brasileiro. Sem nomes, telefones ou respostas originais.
- **PDF:** abre a impressão do navegador para salvar o resumo agregado da visão atual. Oculta navegação e relatos identificados, preservando o horário do snapshot. Se necessário, configure paisagem e impressão de fundos no navegador.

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

Os testes do servidor cobrem domínio, API, persistência, opções editáveis, autenticação,
redefinição de senha, auditoria e cálculos dos dashboards. As verificações de navegador
cobrem os fluxos em desktop e celular, incluindo configurações, recuperação de acesso,
travas de envio, filtros e exportações. Execute os comandos acima para obter o resultado
da versão que será publicada; a validação de uma seleção de testes não significa que
toda a suíte de navegador foi executada.

O teste de navegador usa `/usr/bin/google-chrome`; substitua com `PLAYWRIGHT_CHROME_PATH=/caminho/do/navegador npm run test:e2e`. Ele cria um `DATA_DIR` exclusivo, com credenciais apenas de teste, e não usa `.env` real nem conecta WhatsApp/Sheets. Imagens são salvas em `test-results/`, ignorado no Git.

Cobertura: três perguntas; números; “não” na pergunta 2; “pular” na pergunta 3; recusa; encerramento sem atendimento; mensagens e cliques duplicados; contato desconhecido; gravação indisponível; recuperação após reinicialização; inbox durável; envio incerto sem reenvio; falha ao enviar a próxima pergunta; nono dígito brasileiro; bloqueio de disparos retroativos; interpretação contextual de pedidos; esquema e falhas da IA; atualização Sheets pelo ID após reordenação; coorte e divisão por zero dos indicadores; autenticação e bloqueio de origem; fluxo completo, dashboard e configurações em 1440 × 1000 e 390 × 844.

**Limites da verificação:** os adaptadores reais foram implementados, mas a autenticação Google, uma sessão WhatsApp real e chamadas a um provedor real de IA precisam ser validados com as credenciais do piloto. Os testes usam mocks e demonstração e não enviam mensagens reais. Leitura integral das abas e uma fila global são escolhas do piloto, adequadas a baixo volume; acompanhe latência e cotas antes de ampliar. Há contas individuais do RH, gestão restrita aos administradores e auditoria das ações; a autenticação não usa Google nem diretório corporativo. A identificação de recusa e encerramento usa regras de texto para expressões comuns; variações linguísticas não reconhecidas podem exigir intervenção manual. Áudio e agendamento automático de lembretes não fazem parte desta versão. Listas, botões, filtros organizacionais e lembretes manuais estão disponíveis.

## Organização do código

```text
client/             Interface React: envio, histórico, detalhes, dashboard, configurações
server/app.ts       Rotas, validação, cache e proteção da API
server/auth.ts      Login, cookie assinado, expiração e troca obrigatória de senha
server/users.ts     Contas, perfis, desativação e redefinição de senha
server/audit.ts     Registro das ações com autoria autenticada
server/whatsapp.ts  Adaptador Baileys e transporte de demonstração
server/baileys-messages.ts  Construção e interpretação de mensagens interativas
server/survey.ts    Máquina das três perguntas, idempotência e pendências
server/ai.ts        Regras numéricas, provedor e validação estruturada
server/storage.ts   Google Sheets, armazenamento demo e serialização
server/inbox.ts     Recebimentos temporários duráveis
server/metrics.ts   Indicadores e bases das pesquisas
server/payroll.ts   Importação e validação dos desligamentos da folha
server/payroll-metrics.ts  Comparação dos tipos de desligamento da folha
server/sector-options.ts  Catálogo e agrupamento de setores
server/survey-content.ts  Opções e mensagens editáveis da pesquisa
server/domain.ts    Modelo e estados da pesquisa
server/questionnaire.ts  Enunciados padrão dos dois roteiros
server/runtime.ts   Modos demo/local/real e seleção explícita do armazenamento
server/index.ts     Configuração, instância única e execução
scripts/            Configuração segura da demonstração
tests/              Testes com mocks e fluxo no navegador
```

### Dashboard por unidade e setor

O dashboard possui as abas **Visão geral**, **Unidades e setores** e **Respostas**. O menu **Mais filtros** permite mudar a referência do período entre envio e desligamento, comparar com o período anterior e abrir a análise de assuntos e “Outro motivo”. Unidade e setor filtram indicadores, respostas e exportações. Clicar em uma barra ou célula abre as respostas que sustentam o recorte.

No envio, selecione **Unidade**, **Setor** e **Tipo de desligamento**. As 57 unidades estão cadastradas em `server/unit-options.ts`, com os nomes fornecidos pelo RH. Esses dados também podem ser corrigidos nos detalhes de uma pesquisa, sem alterar as respostas originais nem reenviar o convite. No Sheets, a unidade continua na coluna S e o setor na T da aba Pesquisas. A coluna R de região permanece preservada para compatibilidade histórica, mas não é usada nos gráficos ou filtros visíveis. Registros antigos sem unidade aparecem como **Não informado** até serem preenchidos; regiões antigas não são convertidas automaticamente em unidades. Ao filtrar pela data de desligamento, pesquisas sem essa data ficam fora do recorte.

Os gráficos de motivos usam pesquisas **concluídas com motivo principal classificado**. A participação usa concluídas divididas pelos convites com envio confirmado no recorte. A matriz mostra o percentual sobre a base classificada de cada setor/unidade. O CSV contém os filtros e agregados organizacionais; o PowerPoint inclui onze slides, com unidade, setor e tipo de desligamento. O dashboard operacional apresenta somente dados do projeto, sem uma fonte de registros fictícios. Na visão geral, o gráfico **O que as pessoas sugerem?** agrupa por palavras-chave os textos da resposta à pergunta 3 e permite abrir os relatos correspondentes. Esse agrupamento é exploratório: não substitui a leitura das respostas nem representa classificação causal ou análise de sentimento.

### Teste de opções tocáveis no WhatsApp

Há dois modos de envio. Com `WHATSAPP_INTERACTIVE=true` e `WHATSAPP_MENU_FORMAT=list`, cada pergunta envia um menu `ListMessage`: Selecionar motivo nas perguntas 1 e 2, e Escolher melhoria na pergunta 3. As opções não são enumeradas no texto. Com `WHATSAPP_INTERACTIVE=false`, o envio usa `sendMessage` com as opções numeradas. A configuração local está no menu de lista. `WHATSAPP_MENU_FORMAT=native` mantém o Native Flow experimental para diagnóstico, sem garantia de exibição; ele já falhou nesta conta. Nenhum fallback em texto nem reenvio automático é disparado após uma tentativa aceita. Alterações no ambiente exigem reiniciar o servidor. O pacote continua sendo Baileys 7.0.0-rc14.

Ao reenviar uma pergunta antiga sem payload interativo salvo, o servidor reconstrói as opções usando o ID da mensagem e a versão do questionário. A ação de resolver/repetir um envio retorna o estado real (`sent`, `failed` ou `uncertain`) e o motivo da falha. O painel só informa sucesso após confirmação e abre os detalhes quando um novo envio ou lembrete falha, permitindo resolver a pendência.

O ACK confirma aceitação pelo servidor, sem comprovar entrega ao destinatário. O backend acompanha `messages.update` do Baileys e grava `deliveryStatus` e `deliveryUpdatedAt` na mensagem quando recebe entrega, leitura ou erro. Os detalhes da pesquisa exibem esses estados, com a ação **Atualizar entrega**. Mensagens antigas sem recibo permanecem sem confirmação de entrega; a ausência de recibo não provoca reenvio automático. O payload interativo mantém `messageContextInfo` no nível raiz, usado pelo Baileys para contexto dos dispositivos vinculados.

Em **Configurações**, conecte o WhatsApp pelo QR Code; em **Enviar pesquisa**, envie um convite para um número seu de teste. Escolha um motivo na lista, selecione **Nenhum outro motivo** na pergunta seguinte e escreva uma sugestão ou toque em **Pular**. Confira as respostas no histórico. Não há opção de atendimento humano. Se a pessoa digitar um pedido de atendente ou acionar um botão antigo dessa opção, a pesquisa é encerrada com agradecimento, sem abrir atendimento. Também é possível responder por número ou texto. Em modo demo, os detalhes da pesquisa oferecem botões para simular esses toques, sem WhatsApp real.

Cada opção é vinculada à pesquisa, à pergunta e à mensagem original. Toques repetidos ou em perguntas anteriores não são contados na etapa seguinte. Os nomes escolhidos ficam no histórico de mensagens; as respostas estruturadas usam os códigos das categorias para não serem confundidas com relatos livres na análise textual. IDs e opções são preservados no registro técnico e na recuperação do inbox.

O menu de lista usa `listMessage` com `listType=SINGLE_SELECT` e o metadado `biz > list` com `type=product_list`, correspondendo ao payload após o patch de compatibilidade da [Evolution API 2.3.7](https://github.com/EvolutionAPI/evolution-api/blob/2.3.7/src/api/integrations/channel/whatsapp/whatsapp.baileys.service.ts). Os títulos das linhas respeitam 24 caracteres e rótulos maiores permanecem completos na descrição da opção. As seleções retornam o ID original da pergunta e percorrem o mesmo processamento das respostas. Não há mudança em `node_modules` nem instalação de forks. Os testes locais validam o protocolo e o fluxo de respostas, mas a exibição e a entrega reais dependem de teste no aparelho destinatário. O adaptador mantém até 200 payloads recentes em memória para recuperação criptográfica; esse cache não sobrevive ao reinício e não dispara novas pesquisas.

### Enviar outra pesquisa para o mesmo número

No histórico, **Enviar novamente** usa o contato original armazenado no servidor, sem precisar digitar o telefone. Após confirmação, cria uma pesquisa com novo ID e mantém o histórico e os dados organizacionais. Uma pesquisa ativa para o contato é encerrada antes do novo convite; pesquisas já concluídas permanecem intactas. Apenas a nova pesquisa recebe as próximas respostas. Cliques em opções da pesquisa anterior não avançam a nova.

Repetições da mesma solicitação usam uma chave de idempotência. Se houver mensagens pendentes ou com resultado incerto, confira e resolva o envio nos detalhes antes de tentar criar outra pesquisa. A nova pesquisa também exige WhatsApp conectado. Nenhuma pesquisa é reenviada automaticamente.

### Disponibilidade local e reconexão

`npm run build` prepara o backend e o frontend. Em Linux com systemd de usuário,
`npm run services:prepare` gera unidades em `.data/services` para revisão.
`npm run services:install` instala e habilita os serviços do usuário. As unidades
não copiam senhas: o backend lê o `.env` no diretório do projeto.
Encerre instâncias antigas antes de `npm run services:start`, para não disputar
as portas ou a sessão. Use `services:status`, `services:stop` e, após um novo
build, `services:restart`. Os logs ficam em
`journalctl --user -u escuta-backend.service -u escuta-frontend.service`.
Os processos reiniciam após falha, com intervalo de cinco segundos e limite de
cinco inicializações por minuto. O frontend local usa o Vite na porta de
`APP_ORIGIN`; isto mantém o ambiente de desenvolvimento atual. A inicialização
ocorre na sessão do usuário; para iniciar também após boot sem login, é preciso
habilitar o linger desse usuário no sistema. `/api/health` informa apenas a
vivacidade do backend, sem expor credenciais nem acessar a planilha.

Na inicialização, o WhatsApp tenta restaurar uma sessão já salva em
`DATA_DIR/whatsapp-baileys`, reutilizando as credenciais e chaves Signal. Sem sessão salva,
o primeiro pareamento continua sendo manual. A restauração não exibe QR Code:
se a sessão tiver sido revogada, o painel pede um novo pareamento manual.
Falhas transitórias na restauração ou após a conexão permitem até cinco tentativas,
com intervalos de 5, 10, 20, 40 e 60 segundos. Uma conexão estável por um minuto
restabelece esse limite. Despareamento, novo QR, conflito de sessão e bloqueios
interrompem as tentativas e deixam a orientação no painel. Essa recuperação
restaura apenas o transporte: não repete mensagens, não confirma envios incertos
e não processa respostas históricas automaticamente. Encerrar o backend cancela
as tentativas e fecha o socket.

Motivos principais/adicionais, menções, temas e sugestões usam pesquisas
concluídas. Convites, participação, pendências e o funil continuam incluindo todas
as pesquisas enviadas no período. Dashboard, CSV e PowerPoint compartilham as
mesmas bases. A evolução mensal oferece as oito categorias e permite selecionar
quais linhas visualizar, preservando as cores de cada motivo.

Todos os modos exigem usuário e senha. Configure RH_USER, RH_PASSWORD (12+
caracteres) e SESSION_SECRET (32+ caracteres). No modo local de desenvolvimento,
a própria origem e os aliases localhost/127.0.0.1 na mesma porta são aceitos.
Sites externos continuam bloqueados para operações de escrita. O bloqueio de
tentativas permanece desativado no teste local; nos demais modos, logins
bem-sucedidos não consomem o limite. Falhas de conexão mostram a tela de
reconexão com novas consultas automáticas; apenas uma sessão recusada com 401
leva ao login. As tentativas automáticas consultam a sessão, sem reenviar
formulários. Preserve SESSION_SECRET para manter sessões válidas entre reinícios.

### Salário e benefícios separados

Novas pesquisas oferecem Salário e Benefícios como motivos distintos, nas duas perguntas de motivos. Pesquisas iniciadas no questionário antigo mantêm sua numeração e suas opções até o fim, inclusive em lembretes. Registros anteriores de Salário e benefícios continuam classificados assim e aparecem no dashboard como histórico; não são divididos nem reinterpretados automaticamente. O dashboard e as exportações mantêm esses registros na base dos percentuais.

### Leitura dos relatos

A aba Respostas apresenta um resumo dos resultados dos filtros, atalhos por andamento e cartões individuais com unidade, setor, status e as três respostas originais. A busca aceita nomes, motivos, setores, unidades e trechos, com ou sem acentos. Filtros dos relatos não alteram o recorte das exportações. Ao mudar o filtro, a paginação volta à primeira página; os detalhes continuam permitindo apenas consulta das respostas e edição dos dados organizacionais já autorizados.

### Tipo de desligamento

O tipo é obrigatório no formulário e na API para novos envios: Pedido de demissão ou Desligamento pela empresa. Ao salvar os dados de uma pesquisa antiga sem esse campo, o RH deve preenchê-lo. O reenvio é bloqueado enquanto o tipo estiver pendente. O campo é preservado nos reenvios e continua na coluna Y da aba Pesquisas, sem alterar A:X nem as respostas originais.

Os painéis **Tipos de desligamento** e **Tipos de desligamento por setor** usam
todos os desligamentos elegíveis da cópia importada da folha, inclusive pessoas
sem convite ou resposta. A importação deduplica os registros; enviar ou reenviar
uma pesquisa não aumenta essa população. O período desses dois gráficos usa
sempre a **data do desligamento**, respeitando unidade e setor selecionados.
O filtro de tipo aplicado às pesquisas não elimina a outra categoria desse
comparativo: ambos os tipos permanecem visíveis. Clicar novamente no cartão de
tipo selecionado remove esse filtro das pesquisas.

A rosca e os cartões usam a base da folha com tipo preenchido. Na tabela, o
percentual de cada tipo usa a base do próprio setor; a participação do setor usa
a base total do recorte. CSV, PDF e os slides desses gráficos no PowerPoint usam
os mesmos agregados. Quando a folha está vazia, os gráficos ficam zerados; não
usam convites como substituição. Em ambientes sem o adaptador da folha, permanece
a análise legada de pesquisas enviadas. Os demais indicadores continuam usando
convites e respostas, com suas bases habituais.

Os setores são agrupados independentemente da unidade. Por exemplo,
**Financeiro - DIST PE** e **Financeiro - DIST DF** são somados em **Financeiro**;
a unidade continua disponível como filtro separado. A normalização retira
complementos reconhecidos de unidade e padroniza a grafia de setores conhecidos.
Nomes preenchidos que não podem ser identificados são preservados, sem atribuir
um setor por suposição ou convertê-los em campo vazio. Somente campos vazios
aparecem como **Não informado**. Os registros originais da folha e das pesquisas
não são regravados por esse agrupamento.

### Apresentações, perguntas e opções editáveis

Em **Configurações → Apresentação e perguntas da pesquisa**, selecione o roteiro
**Pedido de demissão** ou **Desligamento pela empresa**. Cada roteiro tem sua
própria apresentação e seus três enunciados. As opções das perguntas 1 e 2 e as
sugestões da pergunta 3 são compartilhadas pelos dois roteiros. Use `[Nome]`
para personalizar os textos. **Outras mensagens do WhatsApp** reúne encerramento,
lembrete e mensagens auxiliares. As instruções de seleção e pulo são mantidas
pelo sistema.

Digite uma opção por linha e clique em **Salvar apresentação e perguntas**.
As duas primeiras perguntas aceitam de 1 a 8 opções, cada uma de 3 a 80
caracteres; a terceira aceita de 1 a 9 sugestões. **Nenhum outro motivo** e
**Pular** são incluídos pelo sistema, sem precisar cadastrá-los. Na pergunta 2,
o motivo principal já escolhido fica oculto. Com interativos ativos, as opções
aparecem no menu do WhatsApp e não são repetidas no texto da mensagem.

**Visualizar mensagens completas** mostra o rascunho sem salvar nem enviar
WhatsApp. Após salvar, apresentações, enunciados e opções atualizados são usados
em novas pesquisas e em **Enviar novamente**. Pesquisas já iniciadas preservam
seus enunciados e suas opções, inclusive ao continuar ou receber um lembrete.
As opções escolhidas alimentam as respostas estruturadas e os indicadores com
seus próprios nomes; o texto livre continua disponível.

### Segurança no envio dos convites

Se o WhatsApp estiver desconectado, o envio é bloqueado na interface e no
servidor, com a orientação **O envio não foi possível. Conecte-se ao WhatsApp e
tente novamente.** O modo de demonstração usa transporte simulado.

No cadastro manual de **Desligamento pela empresa**, é obrigatório confirmar
que a pessoa já foi comunicada sobre o desligamento. **Enviar novamente** também
exige essa declaração para esse tipo. Na fila da folha, a confirmação é
obrigatória para todos os convites. Salvar uma pendência continua disponível
sem conexão WhatsApp e sem enviar a pesquisa.

### Resumo inteligente dos relatos

A visão geral inclui **O que os relatos mostram**, uma análise em português das pesquisas concluídas do período e dos filtros atuais. Os destaques separam relatos de sugestões e abrem as respostas que sustentam a interpretação. As contagens de apoio são calculadas pelo backend a partir das referências verificadas; não representam a frequência total de um tema em toda a empresa. Os motivos e percentuais dos gráficos continuam calculados sem IA, e as respostas originais não são alteradas.

Configure somente no backend:

```env
OPENAI_API_KEY=
OPENAI_SUMMARY_MODEL=gpt-4o-mini
DASHBOARD_AI_ENABLED=true
```

Insira a chave em `OPENAI_API_KEY` no `.env` ou no gerenciador de segredos do servidor e reinicie o backend. Sem chave, a tela indica que a integração ainda precisa ser configurada. Para desativar, use `DASHBOARD_AI_ENABLED=false`. A configuração é independente de `AI_API_KEY`, `AI_MODEL` e `AI_BASE_URL`, usados na classificação existente. O modo demo nunca ativa chamadas externas de resumo.

O backend usa a Responses API da OpenAI com saída estruturada e `store:false`. Envia apenas campos das pesquisas concluídas, com referências temporárias, sem os IDs internos, os campos de nome ou telefone ou os demais dados cadastrais. Nomes cadastrados, primeiros nomes conhecidos, e-mails, links e sequências de contato reconhecidas no texto são mascarados antes do envio. Esse mascaramento por regras não garante identificar todo dado pessoal escrito livremente, especialmente nomes de terceiros; o RH deve tratar os relatos como informação confidencial.

A geração ocorre em segundo plano quando o dashboard é consultado e os textos analisáveis mudaram. A atualização periódica da tela busca o resultado sem bloquear os gráficos. O cache protegido em `DATA_DIR/<modo>-dashboard-summary.json` reutiliza o resumo após reinícios; cada conjunto de respostas e modelo tem sua própria assinatura. No máximo quatro análises aguardam processamento e as chamadas são serializadas. Falhas ou evidências inválidas não substituem os indicadores; uma nova tentativa é liberada após 60 segundos. Por análise, são enviados até 100 pesquisas recentes e 60.000 caracteres no total, com até 4.000 por campo. A tela informa quando houve limitação da amostra ou dos textos.

Cada evidência precisa citar um trecho literal do campo indicado e uma referência existente. Uma sugestão só pode usar o campo da terceira pergunta. Resumos incompletos, recusas do provedor e referências inventadas são rejeitados. A interpretação ainda pode exigir avaliação humana; evidência válida não garante que toda conclusão do modelo esteja correta.

Quando pronto, o resumo também acompanha CSV, PowerPoint e impressão/PDF, respeitando o recorte geral do dashboard. Os relatos e seus IDs não são incluídos nas exportações agregadas.

Implementação baseada na [documentação oficial da OpenAI sobre Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses) e na [configuração de armazenamento da Responses API](https://developers.openai.com/api/docs/guides/migrate-to-responses).

Sessões revogadas/inválidas recebem um marcador local e não são restauradas automaticamente. Ao clicar em Conectar, esse diretório é arquivado com sufixo `-archived-<timestamp>` antes de um novo pareamento; os dados não são apagados. Remova backups de sessão apenas conforme a política de retenção e mantenha-os protegidos.

No histórico, uma falha definitiva libera uma nova solicitação em Enviar novamente. Solicitações com resultado incerto mantêm a chave de idempotência e exigem verificação da conversa, evitando duplicidade. O motivo seguro da falha fica no registro da mensagem e nos detalhes da pesquisa.

`npm run whatsapp:check` verifica localmente as três perguntas, o protobuf e os metadados binários. Não cria socket, não consulta contatos e não envia mensagens reais. Um resultado aprovado nesse comando não comprova a exibição no WhatsApp do destinatário. A exibição exige teste real autorizado e verificação no cliente. Não desative os interativos nem volte a enumerar os motivos como correção automática.

### Fila de validação da folha

A página **Pesquisas de saída** tem as abas **Desligamentos da folha** e **Cadastro manual**. A fonte de pessoas é independente da planilha que armazena respostas: configure `PAYROLL_SHEET_ID` e `PAYROLL_SHEET_TAB`. A leitura usa a credencial Google do servidor com escopo somente de leitura. Não altere `GOOGLE_SHEET_ID` para apontar para a folha.

O importador aceita cabeçalhos em colunas ou CSV em uma única coluna. Usa `matricula`, `nome`, `grupo_desligamento`, `data_admissao`, `data_desligamento`, `nome_fantasia_ref` (com alternativa em `filial`/`estabelecimento`), `departamento` (alternativa em `centro_custo`) e `telefones`. `Voluntário` vira **Pedido de demissão**; `Involuntário` vira **Desligamento pela empresa**. Os demais grupos não geram convites. A chave da importação considera matrícula, data e estabelecimento/empresa; reimportar não duplica as pessoas nem apaga validações.

A cópia de teste obtida da fonte conectada fica em `DATA_DIR/payroll-source.json`; a fila e suas pendências ficam em `DATA_DIR/payroll-queue.json`, ambos privados e fora do Git. **Atualizar planilha** requer credencial Google válida no servidor; se falhar, os dados já importados são preservados. O limite desta integração é de 20 mil linhas. Ainda não há consulta ao BigQuery.

Importar e salvar pendências nunca enviam WhatsApp nem aumentam os indicadores de pesquisas. A importação alimenta somente a população dos gráficos de tipos de desligamento; participação, motivos e relatos continuam dependendo dos convites e respostas. O RH revisa os dados da origem, informa ou confirma o telefone e marca que a pessoa já foi comunicada sobre o desligamento antes de clicar em **Enviar convite**. Os dados da folha são somente leitura; correções devem ser feitas na origem. Apenas o envio explícito cria a pesquisa e escolhe seu roteiro pelo tipo de desligamento. Repetições da mesma ação reutilizam a pesquisa; envios incertos/falhos devem ser acompanhados no histórico, sem reenvio automático.

### Filtros da folha, rastreabilidade e interpretação dos relatos

A fila pode ser filtrada pela data de desligamento (início/fim inclusivos), unidade, setor e tipo de desligamento. Os filtros são combinados com a busca e a paginação. Alterar um filtro limpa a seleção anterior de convites, mantendo os rascunhos preenchidos. Filtrar não importa novos dados, não cria pesquisas e não envia mensagens.

As ações de validação da folha, confirmação da comunicação, envio, reenvio, lembrete e edição dos dados organizacionais passam a registrar conta autenticada, horário, solicitação e resultado. O histórico aparece no convite e nos detalhes da pesquisa. Os eventos são acrescentados em `DATA_DIR/audit.jsonl` (`demo-audit.jsonl` na demonstração), com permissões restritas e telefone mascarado; não há API para editar os registros. A autoria vem da autenticação do backend, não de campos enviados pelo navegador. A implantação não atribui retroativamente ações antigas. Ações realizadas com o antigo login compartilhado continuam identificadas por aquela conta. Novas ações identificam a conta individual autenticada.

No dashboard e nas exportações, o filtro **Pedido de demissão** apresenta motivos da decisão de sair; **Desligamento pela empresa** apresenta aspectos da experiência que poderiam melhorar. A visão conjunta usa temas dos relatos e explicita as duas interpretações. Categorias, códigos e cálculos continuam compartilhados. O resumo com IA recebe o tipo de cada fonte, identifica o público dos destaques e rejeita um destaque de relato que misture evidências de tipos diferentes; sugestões podem reunir públicos, com identificação de tipos combinados. O cache derivado foi versionado para regenerar interpretações anteriores.

### Contas pessoais e acesso de recuperação

O acesso reservado usa `RH_USER` (padrão `rh`) e a senha atual `RH_PASSWORD`
do `.env`. Ele é independente das contas pessoais, permanece administrador e
não pode ser desativado, rebaixado ou ter a senha alterada pela interface. Para
trocar essa senha, edite o `.env` e reinicie o backend. A mudança invalida as
sessões desse acesso, preservando as contas e sessões pessoais. A senha de
recuperação não é copiada para o cadastro de usuários.

Em **Usuários**, os administradores cadastram nome, e-mail corporativo e senha
inicial. Somente e-mails do domínio exato `RH_EMAIL_DOMAIN` (padrão
`magnumtires.com.br`) são aceitos. Ter esse domínio não cria acesso: a pessoa
precisa estar cadastrada e ativa. A pessoa altera sua senha em **Minha conta**.
Sem integração com o diretório da empresa, as saídas precisam ser refletidas
manualmente no portal, desativando as contas.

A lista permite **Desativar acesso**, **Reativar acesso**, **Tornar administrador**,
**Tornar analista** e **Redefinir senha**. Promover alguém mantém o administrador atual e o acesso
de recuperação. Alterações de perfil ou situação encerram as sessões antigas
da pessoa afetada. Administradores pessoais também podem ser desativados por
outro administrador; o próprio acesso não pode ser desativado pela sessão
ativa. Não existe transferência de administração. Se alguém perder o acesso ou
sair da empresa, o responsável pelo servidor entra com o usuário reservado
e a senha do `.env` para gerenciar as contas.

Em **Redefinir senha**, um administrador gera uma senha temporária para outra
conta ativa, inclusive outro administrador pessoal. A senha é exibida somente na
resposta da redefinição e na tela atual; não pode ser consultada depois. Entregue-a
por um canal privado. A operação encerra as sessões anteriores e exige que a pessoa
escolha uma senha diferente no próximo acesso. Até essa troca, a API libera apenas
consulta da sessão, troca da própria senha e saída. O cadastro persiste apenas o
hash da senha e a pendência de troca. A auditoria registra autor e conta afetada,
sem a senha. Redefinições posteriores substituem a senha temporária anterior.
O usuário reservado continua gerenciado exclusivamente pelo `.env`.

O menu e a gestão de usuários são exclusivos dos administradores; a API também
verifica as permissões. Todas as alterações de perfil e situação são registradas
no histórico. Os cadastros pessoais ficam em `DATA_DIR/users.json`
(`demo-users.json` na demonstração), com hashes scrypt, salt individual e
permissão 600. Preserve esse arquivo e o histórico nos backups.

### Autoria dos envios

Nos novos convites, o backend guarda automaticamente o e-mail autenticado em
`invitedBy`, antes do envio. A autoria aparece em **Histórico de pesquisas →
Envio / analista** e nos detalhes. Convites manuais, da folha e reenvios registram
seu próprio autor; editar ou consultar uma pesquisa não muda a autoria. Registros
antigos sem autor continuam sem atribuição retroativa. O JSON da pesquisa
preserva a autoria também no Google Sheets. Envios feitos pelo acesso de
recuperação ficam identificados pelo usuário reservado, por isso contas pessoais
são indicadas para o uso diário. O WhatsApp remetente continua sendo o número
conectado ao portal.

## Antes de commitar no GitHub

O repositório deve conter código, testes, documentação, `.env.example` e
`package-lock.json`. Instale com `npm ci` e gere `dist/` com `npm run build` no
ambiente de destino. Novos arquivos de `client/`, `server/`, `scripts/` e `tests/`
também precisam entrar no commit, pois fazem parte da implementação.

Não versione `.env`, arquivos de credenciais Google, sessões WhatsApp, usuários,
auditoria, relatos, cópias da folha nem backups de dados. `.gitignore` exclui
`.data/`, `secrets/`, `tokens/`, `dist/`, `node_modules/` e os relatórios dos
testes. Credenciais mantidas em outro caminho também precisam ficar fora do Git.
Use somente valores de exemplo em `.env.example`.

Confira os arquivos antes de criar o commit:

```bash
git status --short
git diff --check
git diff -- README.md .gitignore .env.example
```

O GitHub recebe o código; as configurações e os dados privados devem ser
provisionados separadamente no servidor. A integração com BigQuery ainda não
está implementada.
