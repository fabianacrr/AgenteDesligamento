import { test } from "node:test";
import assert from "node:assert/strict";
import { SheetsStorage, Database } from "../server/storage.js";
import { SurveyService, type Transport } from "../server/survey.js";
import { AI } from "../server/ai.js";
import { emptyState, type State } from "../server/domain.js";
import {
  surveyHeaders,
  messageHeaders,
  surveyCells,
  messageCells,
} from "../server/sheet-columns.js";
class FakeSheets {
  grid: Record<string, string[][]> = {
    Pesquisas: [],
    Mensagens: [],
    Configuracoes: [],
  };
  calls: any[] = [];
  storage() {
    const storage = new SheetsStorage("test-sheet");
    (storage as any).auth = {
      getClient: async () => ({
        request: async (options: any) => {
          this.calls.push(options);
          if (options.method === "GET") {
            if (options.url.includes("/values:batchGet"))
              return {
                data: {
                  valueRanges: ["Pesquisas", "Mensagens", "Configuracoes"].map(
                    (tab) => ({ values: structuredClone(this.grid[tab]) }),
                  ),
                },
              };
            return {
              data: {
                spreadsheetId: "test-sheet",
                properties: { title: "Base de teste" },
                sheets: Object.keys(this.grid).map((title, i) => ({
                  properties: { title, sheetId: i },
                })),
              },
            };
          }
          if (options.url.endsWith("/values:batchUpdate")) {
            assert.equal(options.data.valueInputOption, "RAW");
            for (const entry of options.data.data) {
              const [tab, range] = entry.range.split("!");
              const row = Number(range.match(/^A(\d+)/)[1]) - 1;
              while (this.grid[tab].length <= row) this.grid[tab].push([]);
              this.grid[tab][row] = entry.values[0];
            }
          }
          return { data: {} };
        },
      }),
    };
    return storage;
  }
}
test("Sheets grava conversa completa por mensagem e pesquisa por resposta, retomando em outra instância", async () => {
  const api = new FakeSheets(),
    storage = api.storage();
  await storage.init();
  assert.deepEqual(api.grid.Pesquisas[0], surveyHeaders);
  assert.deepEqual(api.grid.Mensagens[0], messageHeaders);
  const sent: string[] = [];
  const wa: Transport = {
    ready: () => true,
    send: async (_p, text) => {
      sent.push(text);
      return "wa-" + sent.length;
    },
  };
  let service = new SurveyService(new Database(storage), wa, new AI(false));
  const survey = await service.create(
    "Pessoa Fictícia",
    "81999998888",
    crypto.randomUUID(),
  );
  assert.equal(api.grid.Pesquisas.length, 2);
  assert.equal(api.grid.Mensagens.length, 2);
  assert.equal(api.grid.Mensagens[1][5], "Bot");
  assert.match(api.grid.Mensagens[1][7], /Olá, Pessoa Fictícia/);
  assert.match(api.grid.Mensagens[1][7], /1\. Qual/);
  await service.receive("in-1", "5581999998888", "7");
  let state = await storage.read();
  assert.deepEqual(state.surveys[0].answers, ["7"]);
  assert.equal(api.grid.Pesquisas[1][10], "7");
  assert.equal(api.grid.Mensagens[2][5], "Pessoa");
  assert.equal(api.grid.Mensagens[2][7], "7");
  assert.equal(api.grid.Mensagens[3][5], "Bot");
  assert.match(api.grid.Mensagens[3][7], /2\. Algum/);
  service = new SurveyService(new Database(api.storage()), wa, new AI(false));
  await service.recover();
  assert.equal(sent.length, 2);
  await service.receive("in-2", "5581999998888", "não");
  await service.receive("in-3", "5581999998888", "=Teste de resposta original");
  await service.receive("in-3", "5581999998888", "=Teste de resposta original");
  state = await storage.read();
  assert.equal(state.surveys[0].status, "concluída");
  assert.equal(state.messages.length, 7);
  assert.equal(api.grid.Mensagens.length, 8);
  assert.equal(api.grid.Pesquisas[1][12], "=Teste de resposta original");
  assert.equal(api.grid.Pesquisas[1][9], "Encerrada");
  assert.equal(api.grid.Pesquisas[1][13], "Outro motivo");
  assert.equal(state.surveys[0].id, survey.id);
  assert.match(api.grid.Mensagens[7][7], /Obrigado por compartilhar/);
  assert.equal(state.messages.filter((m) => m.id === "in-3").length, 1);
});
test("projeções migram registros A:B sem apagar IDs, histórico ou respostas originais", async () => {
  const api = new FakeSheets();
  const state = emptyState();
  state.surveys.push({
    id: "legacy",
    name: "Exemplo",
    phone: "5581999998888",
    createdAt: "2026-10-26T12:00:00Z",
    sendStatus: "enviada",
    status: "recusada",
    question: 0,
    answers: [],
    main: null,
    additional: null,
    review: false,
    human: false,
    requestKey: "legacy-key",
  });
  api.grid.Pesquisas = [
    ["id", "dados_json"],
    ["legacy", JSON.stringify(state.surveys[0])],
  ];
  const storage = api.storage();
  await storage.init();
  assert.equal(api.grid.Pesquisas[1][0], "legacy");
  assert.equal(api.grid.Pesquisas[1][2], "Exemplo");
  assert.equal(api.grid.Pesquisas[1][9], "Encerrada");
  assert.deepEqual((await storage.read()).surveys, state.surveys);
});
test("abas incompatíveis não são sobrescritas e erro de credencial não expõe segredos", async () => {
  const api = new FakeSheets();
  api.grid.Pesquisas = [
    ["Nome", "Telefone"],
    ["Registro existente", "123"],
  ];
  const storage = api.storage();
  await assert.rejects(storage.init(), /Formato incompatível/);
  assert.deepEqual(api.grid.Pesquisas, [
    ["Nome", "Telefone"],
    ["Registro existente", "123"],
  ]);
  assert.equal(
    api.calls.some((c) => c.url.endsWith("/values:batchUpdate")),
    false,
  );
  const unauthorized = new SheetsStorage("test-sheet");
  (unauthorized as any).auth = {
    getClient: async () => {
      throw Error("segredo-que-nao-deve-sair");
    },
  };
  await assert.rejects(
    unauthorized.connectionInfo(),
    (e) =>
      e instanceof Error &&
      e.message.includes("Acesso Google não configurado") &&
      !e.message.includes("segredo-que-nao-deve-sair"),
  );
});
