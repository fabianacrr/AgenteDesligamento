# Escuta de Saída

Portal de RH para conduzir pesquisas de saída pelo WhatsApp e transformar as respostas em informações para a gestão de pessoas. Reúne envio de convites, acompanhamento das conversas e análise dos resultados em uma única plataforma.

## Funcionalidades

- **Pesquisa pelo WhatsApp:** três perguntas com opções interativas e espaço para sugestões, com roteiros para pedido de demissão e desligamento pela empresa.
- **Validação de convites:** importação da folha, conferência do contato e confirmação de que a pessoa já foi comunicada sobre o desligamento.
- **Acompanhamento:** histórico de pesquisas, situação dos envios, lembretes manuais e consulta das respostas originais.
- **Dashboard:** participação, motivos de saída e distribuição dos desligamentos, com filtros por período, unidade e setor.
- **Resumo com IA:** destaques dos relatos e sugestões, vinculados às respostas que sustentam a análise.
- **Configuração da pesquisa:** edição das apresentações, perguntas e opções dos menus.
- **Gestão de acessos:** contas individuais, perfis de administrador e analista, redefinição de senha e registro da autoria dos envios.
- **Exportação:** resultados agregados em PowerPoint, CSV e PDF.

## Tecnologias

| Camada      | Tecnologias                        |
| ----------- | ---------------------------------- |
| Frontend    | React, TypeScript, Vite e Recharts |
| Backend     | Node.js, TypeScript e Express      |
| Integrações | Baileys, Google Sheets e OpenAI    |
| Testes      | Node.js Test Runner e Playwright   |

## Fluxo da aplicação

```mermaid
flowchart LR
    A[Dados da folha] --> B[Validação pelo RH]
    B --> C[Convite no WhatsApp]
    C --> D[Pesquisa de três perguntas]
    D --> E[Respostas e dashboard]
```

Os gráficos gerais de tipos de desligamento consideram toda a base importada da folha. A análise por setor usa somente os setores validados pelo analista, que podem ser salvos antes do envio do convite. Motivos, sugestões e participação usam as pesquisas e suas respostas. A importação não dispara mensagens automaticamente.

## Executar localmente

**Requisitos:** Node.js 20.19+ e npm.

```bash
npm ci
npm run setup:demo
npm run dev
```

A demonstração permite simular as respostas sem enviar mensagens reais. O comando de configuração cria o `.env` apenas quando ele ainda não existe. As variáveis disponíveis estão em [.env.example](.env.example).

| Modo    | Funcionamento                              |
| ------- | ------------------------------------------ |
| `demo`  | WhatsApp simulado e armazenamento local    |
| `local` | WhatsApp real e armazenamento local        |
| `real`  | WhatsApp real e respostas no Google Sheets |

O modo é definido por `APP_MODE` no `.env`. Nos modos com WhatsApp real, o pareamento é feito por QR Code em **Configurações**. A integração com Google exige credenciais e permissões na planilha.

## Verificações

```bash
npm run check       # Verificação de tipos
npm test            # Testes do backend, APIs e cálculos
npm run build       # Build do frontend e backend
npm run test:e2e    # Testes de interface com Playwright
```

Os testes usam dados fictícios e transporte simulado. Os testes de interface exigem Chrome; o executável pode ser definido por `PLAYWRIGHT_CHROME_PATH`.

## Estado do projeto

A fonte atual dos desligamentos é uma planilha Google Sheets. A integração direta com BigQuery está prevista e ainda não foi implementada.

Credenciais, sessões do WhatsApp e dados de colaboradores devem permanecer fora do Git. A aplicação mantém as respostas originais e exige confirmação do RH antes dos envios.
