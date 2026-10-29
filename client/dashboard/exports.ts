import type { DashboardSnapshot } from "../../server/metrics";
export type ReportContext = {
  from: string;
  to: string;
  mode: "demo" | "local" | "real";
};
export const periodLabel = (c: ReportContext) =>
  c.from || c.to
    ? `${c.from || "Início"} a ${c.to || "Hoje"} (UTC)`
    : "Todo o histórico";
export function csvReport(d: DashboardSnapshot, c: ReportContext) {
  const rows: (string | number)[][] = [
    ["Escuta de Saída — Magnum Tires"],
    ["Período", periodLabel(c)],
    ["Ambiente", c.mode],
    [
      "Referência do período",
      d.filters.dateField === "exitDate"
        ? "Data do desligamento"
        : "Data do envio",
    ],
    ["Região", d.filters.region || "Todas"],
    ["Unidade", d.filters.unit || "Todas"],
    ["Setor", d.filters.sector || "Todos"],
    ["Última atualização", d.updatedAt],
    ["Dados desatualizados", d.stale ? "Sim" : "Não"],
    [],
    ["Indicador", "Valor", "Base"],
    ["Pesquisas enviadas", d.sent, d.sent],
    ["Concluídas", d.completed, d.sent],
    ["Participação (%)", d.participation, d.sent],
    ["Em andamento", d.ongoing, d.sent],
    ["Aguardando", d.waiting, d.sent],
    ["Recusadas", d.refused, d.sent],
    ["Falhas de envio (data de criação)", d.failed, ""],
    ["Revisão pendente", d.review, d.sent],
    ...(d.previous
      ? [
          ["Período anterior", `${d.previous.from} a ${d.previous.to}`],
          ["Enviadas (período anterior)", d.previous.sent],
          ["Participação anterior (%)", d.previous.participation],
        ]
      : []),

    [],
    ["Motivo principal", "Quantidade", "Base classificada"],
    ...d.main.map((r) => [r.label, r.count, d.mainBase]),
    [],
    ["Região", "Enviadas", "Concluídas", "Participação (%)"],
    ...d.organization.regions.map((r) => [
      r.label,
      r.sent,
      r.completed,
      r.participation,
    ]),
    [],
    [
      "Setor",
      "Concluídas",
      "Base classificada",
      "Principal motivo",
      "Quantidade",
    ],
    ...d.organization.sectors.map((r) => [
      r.label,
      r.completed,
      r.base,
      r.top?.label || "",
      r.top?.count || 0,
    ]),
    [],
    ["Motivo adicional", "Quantidade", "Base classificada"],
    ...d.additional.map((r) => [r.label, r.count, d.additionalBase]),
    [],
    [
      "Assunto declarado (pessoa única por pesquisa)",
      "Quantidade",
      "Base com alguma categoria",
    ],
    ...d.mentions.map((r) => [r.label, r.count, d.classifiedBase]),
    [],
    ["Mês da referência selecionada", "Enviadas", "Concluídas"],
    ...d.months.map((r) => [r.month, r.sent, r.completed]),
    [],
    [
      "Tema textual exploratório",
      "Pesquisas com menção",
      "Base com texto livre",
    ],
    ...d.themes.map((r) => [r.label, r.count, d.textualBase]),
    [],
    [
      "Ideias de melhoria (resposta à pergunta 3)",
      "Pesquisas com menção",
      "Base com sugestão em texto",
    ],
    ...d.suggestions.map((r) => [r.label, r.count, d.suggestionBase]),
    [],
    ["Outro motivo", "Pesquisas", "Base com alguma categoria"],
    ["Total", d.other.count, d.classifiedBase],
    ...d.other.themes.map((r) => [r.label, r.count, d.other.count]),
    [],
    [
      "Método",
      "Temas por palavras-chave; uma pesquisa pode mencionar vários temas. Não indicam causalidade nem sentimento.",
    ],
    [
      "Confidencialidade",
      "Exportação agregada sem nomes, telefones ou respostas originais.",
    ],
  ];
  return (
    "\ufeff" +
    rows
      .map((row) =>
        row
          .map((cell) => {
            let v =
              typeof cell === "number"
                ? cell.toLocaleString("pt-BR", {
                    useGrouping: false,
                    maximumFractionDigits: 2,
                  })
                : String(cell);
            if (/^[=+@-]/.test(v)) v = "'" + v;
            return '"' + v.replaceAll('"', '""') + '"';
          })
          .join(";"),
      )
      .join("\r\n")
  );
}
export function downloadCsv(d: DashboardSnapshot, c: ReportContext) {
  const blob = new Blob([csvReport(d, c)], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "escuta-magnum-resultados.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function createPresentation(
  d: DashboardSnapshot,
  c: ReportContext,
) {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const p = new PptxGenJS();
  p.layout = "LAYOUT_WIDE";
  p.author = "RH — Magnum Tires";
  p.subject = "Escuta de Saída — resultados agregados";
  p.title = "Escuta de Saída — Magnum Tires";
  p.company = "Magnum Tires";
  p.theme = { headFontFace: "Aptos Display", bodyFontFace: "Aptos" };
  const mode =
    c.mode === "demo"
      ? "DEMONSTRAÇÃO · DADOS SIMULADOS"
      : c.mode === "local"
        ? "TESTE LOCAL · DADOS DE TESTE"
        : "PILOTO · DADOS REAIS";
  let slideNumber = 0;
  const add = (title: string, base: string) => {
    const slide = p.addSlide();
    slide.background = { color: "F6F7F9" };
    slide.addShape(p.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 13.333,
      h: 0.1,
      fill: { color: "E30613" },
      line: { color: "E30613" },
    });
    slide.addText("MAGNUM TIRES  /  ESCUTA DE SAÍDA", {
      x: 0.55,
      y: 0.35,
      w: 12,
      h: 0.25,
      fontSize: 10,
      bold: true,
      color: "E30613",
    });
    slide.addText(title, {
      x: 0.55,
      y: 0.85,
      w: 12.2,
      h: 0.6,
      fontSize: 28,
      bold: true,
      color: "20252D",
      breakLine: false,
    });
    slide.addText(base, {
      x: 0.55,
      y: 1.52,
      w: 12.2,
      h: 0.5,
      fontSize: 11,
      color: "6B7280",
    });
    slide.addText(
      `${mode}  •  ${periodLabel(c)}  •  Atualização: ${d.updatedAt}${d.stale ? " • CACHE DESATUALIZADO" : ""}`,
      { x: 0.55, y: 7.02, w: 11.7, h: 0.25, fontSize: 8, color: "687180" },
    );
    slide.addText(String(++slideNumber), {
      x: 12.3,
      y: 7.02,
      w: 0.4,
      h: 0.25,
      fontSize: 9,
      color: "687180",
    });
    return slide;
  };
  const first = add(
    "O que a escuta está mostrando",
    `Base: ${d.sent} pesquisas enviadas • ${d.mainBase} motivos principais classificados • Confidencial — RH autorizado`,
  );
  [
    ["Enviadas", String(d.sent)],
    ["Concluídas", String(d.completed)],
    ["Participação", d.participation.toFixed(1) + "%"],
    ["Revisão pendente", String(d.review)],
  ].forEach(([label, value], i) => {
    first.addShape(p.ShapeType.roundRect, {
      x: 0.55 + i * 3.1,
      y: 2.2,
      w: 2.9,
      h: 1.3,
      rectRadius: 0.1,
      fill: { color: "FFFFFF" },
      line: { color: "E6E8EC" },
    });
    first.addText(label, {
      x: 0.75 + i * 3.1,
      y: 2.4,
      w: 2.5,
      h: 0.25,
      fontSize: 12,
      color: "687180",
    });
    first.addText(value, {
      x: 0.75 + i * 3.1,
      y: 2.8,
      w: 2.5,
      h: 0.45,
      fontSize: 28,
      bold: true,
      color: i === 2 ? "E30613" : "20252D",
    });
  });
  first.addText(
    d.insights
      .slice(0, 3)
      .map((i) => `${i.title}\n${i.body}`)
      .join("\n\n"),
    {
      x: 0.65,
      y: 3.95,
      w: 12,
      h: 2.3,
      fontSize: 15,
      color: "343B46",
      breakLine: false,
      paraSpaceAfter: 12,
    },
  );
  const chartOptions = {
    x: 0.7,
    y: 2.2,
    w: 11.8,
    h: 4.3,
    showLegend: false,
    showValue: true,
    showTitle: false,
    chartColors: ["E30613"],
    catAxisLabelFontSize: 12,
    valAxisLabelFontSize: 10,
    showCatName: false,
    showBorder: false,
    showMarker: false,
  };
  for (const [title, rank, base] of [
    ["Motivos principais", d.main, d.mainBase],
    ["Motivos adicionais", d.additional, d.additionalBase],
  ] as const) {
    const slide = add(
      title,
      `Base: ${base} respostas classificadas • ${d.sent} pesquisas enviadas • Quantidades por categoria`,
    );
    if (base)
      slide.addChart(
        p.ChartType.bar,
        [
          {
            name: "Pesquisas",
            labels: rank.map((r) => r.label),
            values: rank.map((r) => r.count),
          },
        ],
        {
          ...chartOptions,
          barDir: "bar",
          catAxisLabelFontSize: 11,
          catAxisLabelPos: "low",
        },
      );
    else
      slide.addText("Ainda não há respostas classificadas nesta base.", {
        x: 0.7,
        y: 3,
        w: 11.5,
        h: 1,
        fontSize: 22,
        color: "687180",
      });
  }
  const trend = add(
    "Evolução das pesquisas",
    `Base: ${d.sent} pesquisas, agrupadas pelo mês de ${d.filters.dateField === "exitDate" ? "desligamento" : "envio"} • Conclusões atribuídas à mesma coorte`,
  );
  if (d.months.length)
    trend.addChart(
      p.ChartType.bar,
      [
        {
          name: "Enviadas",
          labels: d.months.map((r) => r.month),
          values: d.months.map((r) => r.sent),
        },
        {
          name: "Concluídas",
          labels: d.months.map((r) => r.month),
          values: d.months.map((r) => r.completed),
        },
      ],
      {
        ...chartOptions,
        barDir: "col",
        barGrouping: "clustered",
        chartColors: ["D8DDE5", "E30613"],
        showLegend: true,
        legendPos: "b",
      },
    );
  else
    trend.addText("Sem envios no período selecionado.", {
      x: 0.7,
      y: 3,
      w: 11,
      h: 1,
      fontSize: 22,
      color: "687180",
    });
  const themes = add(
    "Temas que aparecem nos relatos",
    `Base: ${d.textualBase} pesquisas com texto livre • Menções por palavras-chave, uma contagem por pesquisa • Até 7 temas mais frequentes`,
  );
  if (d.themes.length)
    themes.addChart(
      p.ChartType.bar,
      [
        {
          name: "Pesquisas com menção",
          labels: d.themes.slice(0, 7).map((r) => r.label),
          values: d.themes.slice(0, 7).map((r) => r.count),
        },
      ],
      { ...chartOptions, barDir: "bar", chartColors: ["343C4B"] },
    );
  else
    themes.addText(
      "Nenhum tema textual identificado pelas regras neste período.",
      { x: 0.7, y: 3, w: 11.5, h: 1, fontSize: 20, color: "687180" },
    );
  themes.addNotes(
    "Uma pesquisa pode mencionar vários temas. Palavras negadas ou citadas em outro contexto também podem ser contadas. Esta leitura não identifica causa nem sentimento e não altera os motivos declarados.",
  );
  const other = add(
    "Um olhar para “Outro motivo”",
    `Base: ${d.other.count} pesquisas com motivo principal ou adicional “Outro motivo”`,
  );
  other.addText(
    `${d.other.count} pesquisas em “Outro motivo”\n${d.other.unmapped} sem temas identificados pelas regras`,
    {
      x: 0.7,
      y: 2.2,
      w: 11.7,
      h: 1,
      fontSize: 23,
      bold: true,
      color: "20252D",
    },
  );
  other.addText(
    d.other.themes.length
      ? d.other.themes
          .map((t) => `${t.label}: ${t.count} pesquisas com menção`)
          .join("\n")
      : "Leia os relatos originais no painel para investigar os motivos ainda não detalhados.",
    { x: 0.7, y: 3.5, w: 11.6, h: 2.5, fontSize: 16, color: "4B5563" },
  );
  const method = add(
    "Pontos de atenção e método de leitura",
    `Snapshot do período • ${d.sent} enviadas • ${d.completed} concluídas`,
  );
  method.addText(
    [
      ...d.insights.map((i) => `${i.title}: ${i.action}`),
      "Participação = concluídas ÷ efetivamente enviadas × 100. Não é taxa de turnover.",
      "Mesma coorte filtrada pela referência de data selecionada (UTC). Bases pequenas requerem cautela.",
      "Temas são menções exploratórias por regras de texto; múltiplos temas por pesquisa. Não são sentimento ou motivo inferido.",
      "Exportação agregada. Nomes, telefones e respostas originais não foram incluídos.",
    ].join("\n\n"),
    {
      x: 0.7,
      y: 2.15,
      w: 11.7,
      h: 4.4,
      fontSize: 14,
      color: "3D4552",
      paraSpaceAfter: 8,
    },
  );
  for (const [title, groups] of [
    ["Participação por região", d.organization.regions],
    ["Pesquisas concluídas por setor", d.organization.sectors],
  ] as const) {
    const slide = add(
      title,
      `Base: ${d.completed} concluídas · Região: ${d.filters.region || "Todas"} · Unidade: ${d.filters.unit || "Todas"} · Setor: ${d.filters.sector || "Todos"}`,
    );
    if (groups.length)
      slide.addChart(
        p.ChartType.bar,
        [
          {
            name: "Concluídas",
            labels: groups.map((r) => r.label),
            values: groups.map((r) => r.completed),
          },
        ],
        { ...chartOptions, barDir: "bar", chartColors: ["1E61B1"] },
      );
    else
      slide.addText("Sem dados para este recorte.", {
        x: 0.7,
        y: 3,
        w: 11,
        h: 1,
        fontSize: 20,
        color: "687180",
      });
  }
  return p;
}
export async function downloadPresentation(
  d: DashboardSnapshot,
  c: ReportContext,
) {
  const p = await createPresentation(d, c);
  await p.writeFile({
    fileName: "Escuta-de-Saida-Magnum-Tires.pptx",
    compression: true,
  });
}
