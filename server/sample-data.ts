import type { Survey } from "./domain.js";
import { categories } from "./domain.js";
// Explicit, read-only sample dataset. Never persisted or sent to WhatsApp.
const regions = ["Nordeste", "Sudeste", "Sul", "Centro-Oeste", "Norte"];
const units = ["Recife", "São Paulo", "Curitiba", "Goiânia", "Manaus"];
const sectors = ["Comercial", "Operações", "Logística", "Administrativo", "TI"];
const reasonByMonth = [
  [5, 3, 4, 3, 3, 2],
  [6, 4, 5, 3, 3, 3],
  [8, 5, 5, 4, 3, 3],
  [10, 6, 5, 4, 3, 2],
  [13, 7, 5, 4, 3, 2],
  [21, 11, 3, 4, 3, 2],
];
const regionByMonth = [
  [8, 5, 3, 2, 2],
  [10, 6, 4, 3, 1],
  [11, 7, 4, 4, 2],
  [12, 8, 4, 4, 2],
  [13, 9, 5, 4, 3],
  [18, 10, 7, 5, 4],
];
const sectorByReason = [
  [24, 15, 9, 9, 6],
  [12, 10, 6, 4, 4],
  [12, 5, 3, 5, 2],
  [6, 10, 4, 2, 0],
  [3, 6, 5, 3, 1],
  [3, 4, 3, 2, 2],
];
const expand = (counts: number[]) =>
  counts.flatMap((n, i) => Array(n).fill(i) as number[]);
function shuffled<T>(input: T[], seed: number) {
  const values = [...input];
  for (let i = values.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
const completed = reasonByMonth.flatMap((counts, month) => {
  const reasonPool = shuffled(expand(counts), month + 101),
    regionPool = expand(regionByMonth[month]);
  return reasonPool.map((reason, i) => ({
    month,
    reason,
    region: regionPool[i],
    sector: 0,
  }));
});
sectorByReason.forEach((counts, reason) => {
  const pool = shuffled(expand(counts), reason + 17);
  let cursor = 0;
  for (const item of completed)
    if (item.reason === reason) item.sector = pool[cursor++];
});
const tenurePool = shuffled(expand([24, 48, 60, 48]), 43);
const pendingRegions = expand([24, 15, 9, 6, 6]);
export const sampleSurveys: Survey[] = Array.from({ length: 240 }, (_, i) => {
  const done = i < 180,
    item = completed[i];
  const month = done ? item.month : i % 6,
    region = done ? item.region : pendingRegions[i - 180];
  const exitDate = `2026-0${month + 1}-09`;
  const hired = new Date(exitDate + "T12:00:00Z");
  hired.setUTCMonth(hired.getUTCMonth() - [2, 8, 24, 48][tenurePool[i] || 0]);
  return {
    id: `reference-${i}`,
    name: `Pessoa demonstrativa ${i}`,
    phone: "5581999998888",
    createdAt: `2026-0${month + 1}-10T12:00:00Z`,
    sentAt: `2026-0${month + 1}-10T12:00:00Z`,
    exitDate,
    hiredAt: hired.toISOString().slice(0, 10),
    region: regions[region],
    unit: units[region],
    sector: sectors[done ? item.sector : i % 5],
    sendStatus: "enviada",
    status: done ? "concluída" : "aguardando",
    question: done ? 3 : 0,
    answers: done
      ? [
          String(item.reason + 1),
          "não",
          "Melhorar os processos e a comunicação.",
        ]
      : [],
    main: done ? categories[item.reason] : null,
    additional: null,
    review: false,
    human: false,
    requestKey: `fixture-${i}`,
  };
});
