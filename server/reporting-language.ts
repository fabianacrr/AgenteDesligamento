// Reporting terminology changes interpretation, never category codes or counts.
export function reportingLanguage(type?: string) {
  const company = type === "Desligamento pela empresa";
  const voluntary = type === "Pedido de demissão";
  return {
    mainTitle: company
      ? "Aspectos da experiência a melhorar"
      : voluntary
        ? "Motivos principais de saída"
        : "Temas principais dos relatos",
    mainLabel: company
      ? "Aspecto principal"
      : voluntary
        ? "Motivo principal"
        : "Tema principal",
    topLabel: company
      ? "Aspecto mais citado"
      : voluntary
        ? "Principal motivo"
        : "Tema mais citado",
    additionalTitle: company
      ? "Outros aspectos a melhorar"
      : voluntary
        ? "Motivos adicionais"
        : "Temas adicionais",
    additionalLabel: company
      ? "Aspecto adicional"
      : voluntary
        ? "Motivo adicional"
        : "Tema adicional",
    trendTitle: company
      ? "Evolução dos aspectos relatados"
      : voluntary
        ? "Evolução dos motivos"
        : "Evolução dos temas",
    sectorTitle: company
      ? "Aspectos por setor"
      : voluntary
        ? "Motivos por setor"
        : "Temas por setor",
    unitTitle: company
      ? "Aspectos por unidade"
      : voluntary
        ? "Motivos por unidade"
        : "Temas por unidade",
    contextNote: company
      ? "Desligamento pela empresa: os temas representam aspectos da experiência de trabalho que poderiam melhorar."
      : voluntary
        ? "Pedido de demissão: os temas representam motivos declarados para a decisão de sair."
        : "Pedido de demissão: motivos da decisão de sair. Desligamento pela empresa: aspectos da experiência que poderiam melhorar.",
  };
}
