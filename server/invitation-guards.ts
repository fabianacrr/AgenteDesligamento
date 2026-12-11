export const whatsappOfflineMessage =
  "O envio não foi possível. Conecte-se ao WhatsApp e tente novamente.";
export const communicationConfirmationMessage =
  "Confirme que essa pessoa já foi comunicada sobre o desligamento pela empresa.";
export class InvitationConfirmationError extends Error {
  constructor() {
    super(communicationConfirmationMessage);
  }
}
export function requireCommunication(
  separationType: unknown,
  communicated: unknown,
) {
  if (separationType === "Desligamento pela empresa" && communicated !== true)
    throw new InvitationConfirmationError();
}
