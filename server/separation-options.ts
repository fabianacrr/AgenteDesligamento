export const separationTypes = [
  "Pedido de demissão",
  "Desligamento pela empresa",
] as const;
export type SeparationType = (typeof separationTypes)[number];
export const separationGroups = [...separationTypes, "Não informado"] as const;
export const separationGroup = (value?: string) =>
  separationTypes.find((type) => type === value) || "Não informado";
