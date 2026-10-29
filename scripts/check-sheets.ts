import "dotenv/config";
import { existsSync } from "node:fs";
import { SheetsStorage } from "../server/storage.js";
// Read-only. Does not copy local/demo data, switch mode, or send WhatsApp messages.
async function main() {
  const id = process.env.GOOGLE_SHEET_ID;
  if (!id) throw new Error("Preencha GOOGLE_SHEET_ID no .env.");
  const file = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (file && !existsSync(file))
    throw new Error(
      "O arquivo indicado em GOOGLE_APPLICATION_CREDENTIALS não existe. Configure uma credencial Google válida; o ID da planilha sozinho não permite gravar.",
    );
  const sheets = new SheetsStorage(id);
  const info = await sheets.connectionInfo();
  console.log(
    `Acesso de leitura confirmado à planilha: ${info.title || info.spreadsheetId}. A escrita ainda precisa ser confirmada por uma operação autorizada.`,
  );
  console.log(
    "Para usar essa base no bot, configure APP_MODE=real e reinicie. O backend criará as abas e gravará cada mensagem/resposta durante a conversa.",
  );
}
main().catch((e) => {
  console.error(
    e instanceof Error
      ? e.message
      : "Não foi possível verificar o acesso ao Google Sheets.",
  );
  process.exitCode = 1;
});
