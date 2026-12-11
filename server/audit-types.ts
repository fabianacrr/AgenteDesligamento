export const auditLabels = {
  roleChanged: "Alteração de perfil de acesso",
  adminTransferred: "Transferência de administração",
  accessChanged: "Alteração de acesso",
  adminEmail: "Cadastro do e-mail do administrador",
  adminRecovered: "Recuperação administrativa pela TI",
  userCreated: "Criação de usuário",
  passwordReset: "Redefinição de senha pelo administrador",
  passwordChanged: "Alteração da própria senha",
  validation: "Validação dos dados e da comunicação",
  invitation: "Envio de convite",
  resend: "Reenvio de convite",
  reminder: "Envio de lembrete",
  organization: "Alteração dos dados organizacionais",
} as const;
export type AuditEvent = {
  id: string;
  at: string;
  account: string;
  action: keyof typeof auditLabels;
  phase: "requested" | "completed" | "failed";
  payrollId?: string;
  surveyId?: string;
  relatedSurveyId?: string;
  requestKey?: string;
  details?: Record<string, string | boolean | undefined>;
};
