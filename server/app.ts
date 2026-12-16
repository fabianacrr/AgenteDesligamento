import { surveyContent, contentReasons } from "./survey-content.js";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { z } from "zod";
import { auth } from "./auth.js";
import {
  whatsappOfflineMessage,
  requireCommunication,
  InvitationConfirmationError,
} from "./invitation-guards.js";
import { UserError, type Users } from "./users.js";
import {
  mask,
  active,
  defaultQuestionPrompts,
  companyQuestionPrompts,
  surveyOpening,
  surveyQuestions,
  phone as normalizePhone,
} from "./domain.js";
import { canonicalOrganizationLabel } from "./sector-options.js";
import { metrics } from "./metrics.js";
import { separationTypes, separationGroups } from "./separation-options.js";
import { MissingSeparationTypeError, type SurveyService } from "./survey.js";
import type { DashboardSummarizer } from "./dashboard-summary.js";
import type { PayrollQueue } from "./payroll.js";
import type { AuditTrail } from "./audit.js";
import type { AuditEvent } from "./audit-types.js";
export function createApp(
  service: SurveyService,
  wa: { status: string; qr: string | null; connect(): Promise<void> },
  config: {
    demo: boolean;
    local?: boolean;
    secret: string;
    user: string;
    password: string;
    origin: string;
    production: boolean;
  },
  inbox?: { count(): Promise<number>; retry(phone: string): Promise<void> },
  summarizer?: DashboardSummarizer,
  payroll?: PayrollQueue,
  audit?: AuditTrail,
  users?: Users,
) {
  const app = express();
  const localDevelopment = !!config.local && !config.production;
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "img-src": ["'self'", "data:"],
          "upgrade-insecure-requests": config.production ? [] : null,
        },
      },
    }),
  );
  app.use(express.json({ limit: "24kb" }));
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use("/api", (req, res, next) => {
    let sameLocalOrigin = false;
    if (localDevelopment) {
      if (!req.headers.origin) sameLocalOrigin = true;
      else
        try {
          const source = new URL(req.headers.origin);
          const target = new URL(`${req.protocol}://${req.get("host")}`);
          const loopback = (host: string) =>
            ["localhost", "127.0.0.1", "[::1]"].includes(host);
          sameLocalOrigin =
            source.protocol === target.protocol &&
            source.port === target.port &&
            (source.hostname === target.hostname ||
              (loopback(source.hostname) && loopback(target.hostname)));
          // The Vite proxy may forward the backend Host instead of the browser Host.
          const configured = new URL(config.origin);
          sameLocalOrigin ||=
            source.protocol === configured.protocol &&
            source.port === configured.port &&
            loopback(source.hostname) &&
            loopback(configured.hostname);
        } catch {
          /* Malformed origins are not accepted. */
        }
    }
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers.origin !== config.origin &&
      !sameLocalOrigin
    ) {
      res.status(403).json({ error: "Origem não autorizada." });
      return;
    }
    next();
  });
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  const session = auth(
    config.secret,
    config.user,
    config.password,
    config.production,
    users,
  );
  app.post(
    "/api/login",
    rateLimit({
      windowMs: 15 * 60000,
      limit: 15,
      skipSuccessfulRequests: true,
      // Local testing keeps authentication without a temporary attempt lockout.
      skip: () => localDevelopment,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: { error: "Muitas tentativas. Aguarde 15 minutos." },
    }),
    session.login,
  );
  app.use("/api", session.check);
  const route =
    (fn: express.RequestHandler): express.RequestHandler =>
    (req, res, next) =>
      Promise.resolve(fn(req, res, next)).catch(next);
  const audited = async <
    T extends { id?: string; sendStatus?: string; status?: string },
  >(
    account: string,
    action: AuditEvent["action"],
    target: Pick<AuditEvent, "surveyId" | "requestKey">,
    work: () => Promise<T>,
    details?: AuditEvent["details"],
  ) => {
    await audit?.record({
      account,
      action,
      phase: "requested",
      ...target,
      details,
    });
    try {
      const result = await work();
      await audit?.record({
        account,
        action,
        phase: "completed",
        ...target,
        surveyId:
          action === "invitation" || action === "resend"
            ? (result.id ?? target.surveyId)
            : target.surveyId,
        relatedSurveyId:
          action === "resend" && result.id && target.surveyId !== result.id
            ? target.surveyId
            : undefined,
        details: {
          ...details,
          ...(result.sendStatus ? { sendStatus: result.sendStatus } : {}),
        },
      });
      return result;
    } catch (error) {
      await audit?.record({ account, action, phase: "failed", ...target });
      throw error;
    }
  };
  app.post("/api/logout", (_req, res) => {
    res.clearCookie("session", { path: "/" });
    res.json({ ok: true });
  });
  app.get("/api/session", (_req, res) =>
    res.json({
      demo: config.demo,
      local: !!config.local,
      passwordless: false,
      user: res.locals.user,
    }),
  );
  const accountRoute =
    (
      work: (req: express.Request, res: express.Response) => Promise<void>,
    ): express.RequestHandler =>
    (req, res, next) => {
      void work(req, res).catch((error) => {
        if (error instanceof UserError)
          res.status(400).json({ error: error.message });
        else next(error);
      });
    };
  const master: express.RequestHandler = (_req, res, next) => {
    if (res.locals.user.role !== "master") {
      res
        .status(403)
        .json({ error: "Somente o administrador pode gerenciar usuários." });
      return;
    }
    next();
  };
  const accountAttemptLimit = rateLimit({
    windowMs: 15 * 60000,
    limit: 10,
    keyGenerator: (_req, res) => res.locals.user.id,
    skipSuccessfulRequests: true,
    message: {
      error: "Muitas tentativas de confirmação de senha. Aguarde 15 minutos.",
    },
  });
  app.get("/api/users", master, (_req, res) => res.json(session.users.list()));
  app.post(
    "/api/users",
    master,
    accountRoute(async (req, res) => {
      const user = await session.users.create(
        req.body ?? {},
        res.locals.user.id,
      );
      await audit?.record({
        account: res.locals.account,
        action: "userCreated",
        phase: "completed",
        details: { username: user.username },
      });
      res.status(201).json(user);
    }),
  );
  app.post(
    "/api/users/:id/reset-password",
    master,
    accountRoute(async (req, res) => {
      const result = await session.users.resetPassword(
        res.locals.user.id,
        String(req.params.id),
      );
      await audit?.record({
        account: res.locals.account,
        action: "passwordReset",
        phase: "completed",
        details: { email: result.user.email },
      });
      res.set("Cache-Control", "no-store");
      res.json(result);
    }),
  );
  app.get("/api/users/policy", (_req, res) =>
    res.json({ emailDomain: session.users.emailDomain || null }),
  );
  app.post(
    "/api/users/:id/access",
    master,
    accountRoute(async (req, res) => {
      if (typeof req.body?.active !== "boolean")
        throw new UserError("Informe a situação do acesso.");
      const user = await session.users.setActive(
        res.locals.user.id,
        String(req.params.id),
        req.body.active,
      );
      await audit?.record({
        account: res.locals.account,
        action: "accessChanged",
        phase: "completed",
        details: { email: user.email, active: user.active },
      });
      res.json(user);
    }),
  );
  app.post(
    "/api/users/:id/role",
    master,
    accountRoute(async (req, res) => {
      const role = req.body?.role;
      if (role !== "master" && role !== "user")
        throw new UserError("Informe um perfil válido.");
      const user = await session.users.setRole(
        res.locals.user.id,
        String(req.params.id),
        role,
      );
      await audit?.record({
        account: res.locals.account,
        action: "roleChanged",
        phase: "completed",
        details: { email: user.email, role: user.role },
      });
      res.json(user);
    }),
  );
  app.post(
    "/api/account/password",
    accountAttemptLimit,
    accountRoute(async (req, res) => {
      const user = await session.users.changePassword(
        res.locals.user.id,
        req.body?.currentPassword,
        req.body?.newPassword,
      );
      await audit?.record({
        account: res.locals.account,
        action: "passwordChanged",
        phase: "completed",
      });
      session.issue(res, user);
      res.json({ ok: true });
    }),
  );
  app.get("/api/whatsapp/status", (_req, res) =>
    res.json({
      status: wa.status,
      connected: wa.status === "conectado",
      demo: config.demo,
    }),
  );
  app.get(
    "/api/payroll",
    route(async (_req, res) => {
      res.json(
        payroll ? await payroll.list() : { people: [], total: 0, excluded: 0 },
      );
    }),
  );
  app.post(
    "/api/payroll/sync",
    route(async (_req, res) => {
      if (!payroll)
        throw Error("Planilha da folha indisponível neste ambiente.");
      await payroll.sync();
      res.json(await payroll.list());
    }),
  );
  const requireWhatsApp: express.RequestHandler = (_req, res, next) => {
    if (!config.demo && wa.status !== "conectado") {
      res.status(503).json({ error: whatsappOfflineMessage });
      return;
    }
    next();
  };
  for (const action of ["draft", "send"] as const)
    app.post(
      `/api/payroll/:id/${action}`,
      ...(action === "send" ? [requireWhatsApp] : []),
      route(async (req, res) => {
        if (!payroll)
          throw Error("Planilha da folha indisponível neste ambiente.");
        const input = z
          .object({
            phone: z.string().max(30),
            communicated: z.boolean(),
            validatedSector: z.string().trim().max(120).optional(),
          })
          .strict()
          .parse(req.body);
        const result = await payroll.review(
          String(req.params.id),
          input,
          action === "send",
          res.locals.account,
        );
        cache = undefined;
        res.json(result);
      }),
    );
  app.get(
    "/api/surveys",
    route(async (_req, res) => {
      res.json(
        await service.db.run(async (s) =>
          s.surveys
            .map((x) => ({ ...x, phone: mask(x.phone), answers: undefined }))
            .reverse(),
        ),
      );
    }),
  );
  const contextDate = z
    .string()
    .refine(
      (v) =>
        !v ||
        (/^\d{4}-\d{2}-\d{2}$/.test(v) &&
          Number.isFinite(Date.parse(v)) &&
          new Date(v).toISOString().slice(0, 10) === v),
      "Data inválida",
    )
    .optional();
  const contextSchema = z
    .object({
      region: z
        .string()
        .trim()
        .max(80)
        .transform(canonicalOrganizationLabel)
        .optional(),
      unit: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .transform(canonicalOrganizationLabel)
        .optional(),
      sector: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .transform(canonicalOrganizationLabel)
        .optional(),
      hiredAt: contextDate,
      exitDate: contextDate,
      separationType: z.enum(separationTypes).optional(),
    })
    .refine(
      (v) => !v.hiredAt || !v.exitDate || v.hiredAt <= v.exitDate,
      "A admissão deve ser anterior ao desligamento.",
    );
  app.post(
    "/api/surveys/:id/context",
    route(async (req, res) => {
      const context = contextSchema.parse(req.body);
      await audited(
        res.locals.account,
        "organization",
        { surveyId: String(req.params.id) },
        async () => {
          await service.db.run(async (s, save) => {
            const survey = s.surveys.find((x) => x.id === req.params.id);
            if (!survey) throw Error("Pesquisa não encontrada.");
            if (!context.separationType && !survey.separationType)
              throw new MissingSeparationTypeError();
            // Validate a partial edit against the existing dates before saving.
            contextSchema.parse({ ...survey, ...context });
            Object.assign(survey, context);
            await save();
          });
          return {};
        },
        context,
      );
      cache = undefined;
      res.json({ ok: true });
    }),
  );
  app.post(
    "/api/surveys",
    requireWhatsApp,
    route(async (req, res) => {
      const data = z
        .object({
          name: z.string().trim().min(2).max(100),
          phone: z.string().max(30),
          key: z.string().uuid(),
          again: z.boolean().optional(),
          communicated: z.boolean().optional(),
          context: contextSchema.refine(
            (context) =>
              !!context.separationType && !!context.unit && !!context.sector,
            "Informe unidade, setor e tipo de desligamento.",
          ),
        })
        .parse(req.body);
      requireCommunication(data.context.separationType, data.communicated);
      const survey = await audited(
        res.locals.account,
        "invitation",
        { requestKey: data.key },
        () =>
          service.create(
            data.name,
            data.phone,
            data.key,
            data.again,
            data.context,
            res.locals.account,
          ),
        {
          phone: mask(normalizePhone(data.phone)),
          ...data.context,
          communicated: data.communicated,
        },
      );
      cache = undefined;
      res.json({ ...survey, phone: mask(survey.phone) });
    }),
  );
  app.get(
    "/api/surveys/:id",
    route(async (req, res) => {
      const detail = await service.db.run(async (s) => {
        const survey = s.surveys.find((x) => x.id === req.params.id);
        if (!survey) return null;
        return {
          ...survey,
          phone: mask(survey.phone),
          messages: s.messages.filter((m) => m.surveyId === survey.id),
        };
      });
      if (!detail) {
        res.status(404).json({ error: "Pesquisa não encontrada." });
        return;
      }
      res.json({
        ...detail,
        audit: (await audit?.list({ surveyId: detail.id })) ?? [],
      });
    }),
  );
  app.post(
    "/api/surveys/:id/restart",
    requireWhatsApp,
    route(async (req, res) => {
      const { key, communicated } = z
        .object({
          key: z.string().uuid(),
          communicated: z.boolean().optional(),
        })
        .parse(req.body);
      const type = await service.db.run(
        async (s) =>
          s.surveys.find((item) => item.id === req.params.id)?.separationType,
      );
      requireCommunication(type, communicated);
      const survey = await audited(
        res.locals.account,
        "resend",
        { surveyId: String(req.params.id), requestKey: key },
        () => service.restart(String(req.params.id), key, res.locals.account),
        { communicated },
      );
      cache = undefined;
      res.json({ ...survey, phone: mask(survey.phone) });
    }),
  );
  app.post(
    "/api/surveys/:id/reminder",
    route(async (req, res) => {
      const { key } = z.object({ key: z.string().uuid() }).parse(req.body);
      const event = await audited(
        res.locals.account,
        "reminder",
        { surveyId: String(req.params.id), requestKey: key },
        () => service.remind(String(req.params.id), key),
      );
      res.json({
        id: event.id,
        status: event.status,
        failureReason: event.failureReason,
      });
    }),
  );
  // Reject legacy clients too: classifications cannot be overwritten by the RH.
  app.post("/api/surveys/:id/review", (_req, res) => {
    res.status(403).json({
      error:
        "As respostas e os motivos do colaborador são somente leitura para o RH.",
    });
  });
  app.post(
    "/api/messages/:id/resolve",
    route(async (req, res) => {
      const d = z
        .object({
          action: z.enum(["confirm", "retry"]),
          confirmedUncertain: z.boolean().default(false),
        })
        .parse(req.body);
      const event = await service.resolve(
        String(req.params.id),
        d.action,
        d.confirmedUncertain,
      );
      res.json({
        ok: event.status === "sent",
        id: event.id,
        status: event.status,
        failureReason: event.failureReason,
      });
    }),
  );
  let cache:
    | {
        surveys: Parameters<typeof metrics>[0];
        updatedAt: string;
        expires: number;
        stale: boolean;
      }
    | undefined;
  app.get(
    "/api/dashboard",
    route(async (req, res) => {
      const dates = z
        .object({
          from: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .refine(
              (v) =>
                Number.isFinite(Date.parse(v + "T00:00:00Z")) &&
                new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v,
            )
            .optional(),
          to: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .refine(
              (v) =>
                Number.isFinite(Date.parse(v + "T00:00:00Z")) &&
                new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v,
            )
            .optional(),
          fresh: z.literal("1").optional(),
          region: z.string().max(80).optional(),
          unit: z.string().max(100).optional(),
          sector: z.string().max(100).optional(),
          separationType: z.enum(separationGroups).optional(),
          dateField: z.enum(["sentAt", "exitDate"]).optional(),
        })
        .parse(req.query);
      if (dates.from && dates.to && dates.from > dates.to)
        throw Error("Período inválido.");
      if (!cache || cache.expires < Date.now() || dates.fresh === "1")
        try {
          cache = {
            surveys: await service.db.run(async (s) => s.surveys),
            updatedAt: new Date().toISOString(),
            expires: Date.now() + 15000,
            stale: false,
          };
        } catch (e) {
          if (!cache) throw e;
          cache.stale = true;
          cache.expires = Date.now() + 5000;
        }
      const data = metrics(
        cache!.surveys,
        dates.from,
        dates.to,
        dates,
        payroll ? await payroll.analyticsRecords() : undefined,
      );
      const executiveSummary = summarizer
        ? await summarizer.snapshot(data, cache!.surveys, !cache!.stale)
        : undefined;
      res.json({
        ...data,
        ...(executiveSummary ? { executiveSummary } : {}),
        source: "project",
        updatedAt: cache!.updatedAt,
        stale: cache!.stale,
      });
    }),
  );
  app.post(
    "/api/surveys/:id/retry-inbox",
    route(async (req, res) => {
      const p = await service.db.run(
        async (s) => s.surveys.find((x) => x.id === req.params.id)?.phone,
      );
      if (!p) throw Error("Pesquisa não encontrada.");
      await inbox?.retry(p);
      await service.retryInbox(String(req.params.id));
      res.json({ ok: true });
    }),
  );
  app.get(
    "/api/settings",
    route(async (_req, res) =>
      res.json({
        pendingInbox: (await inbox?.count()) || 0,
        ...(await service.db.run(async (s) => ({
          opening: s.opening,
          companyOpening: surveyOpening(
            s.opening,
            "Desligamento pela empresa",
            s.companyOpening,
          ),
          companyQuestionPrompts:
            s.companyQuestionPrompts ?? companyQuestionPrompts,
          surveyContent: surveyContent(s.surveyContent),
          questionPrompts: s.questionPrompts ?? defaultQuestionPrompts,
        }))),
        whatsapp: wa.status,
        whatsappInteractive: process.env.WHATSAPP_INTERACTIVE === "true",
        qr: wa.qr,
        demo: config.demo,
        local: !!config.local,
        googleSheet: {
          id: process.env.GOOGLE_SHEET_ID || null,
          active: !config.demo && !config.local,
        },
        aiConfigured:
          !config.demo && !!(process.env.AI_API_KEY && process.env.AI_MODEL),
      }),
    ),
  );
  const contentSchema = z
    .object({
      closing: z.string().trim().min(10).max(1000),
      otherDetail: z.string().trim().min(10).max(600),
      suggestionDetail: z.string().trim().min(10).max(600),
      cancelled: z.string().trim().min(10).max(600),
      humanClosing: z.string().trim().min(10).max(600),
      reminder: z.string().trim().min(10).max(1000),
      repeatedReason: z.string().trim().min(10).max(600),
      reasonOptions: z
        .tuple([
          z.array(z.string().trim().min(3).max(80)).min(1).max(8),
          z.array(z.string().trim().min(3).max(80)).min(1).max(8),
        ])
        .refine(
          (groups) =>
            groups.every(
              (options) =>
                new Set(options.map((v) => v.toLocaleLowerCase("pt-BR")))
                  .size === options.length &&
                options.every(
                  (v) =>
                    !/^(não|nao|nenhum|nenhum outro motivo|pular|responder|cancelar|parar|sair|rh|humano|atendente)$/i.test(
                      v,
                    ),
                ),
            ),
          "Os motivos devem ser diferentes e não podem usar comandos de resposta.",
        )
        .optional(),
      improvementOptions: z
        .array(z.string().trim().min(3).max(80))
        .min(1)
        .max(9)
        .refine(
          (options) =>
            new Set(
              options.map((v) =>
                v
                  .normalize("NFD")
                  .replace(/[\u0300-\u036f]/g, "")
                  .toLowerCase(),
              ),
            ).size === options.length,
          "As sugestões devem ser diferentes.",
        )
        .refine(
          (options) =>
            options.every(
              (v) =>
                !/^(pular|responder|parar|pare|sair|cancelar|recuso|não|nao|rh|humano|atendente)$/i.test(
                  v,
                ),
            ),
          "Use sugestões de melhoria; Pular é incluído automaticamente.",
        ),
    })
    .strict();
  const promptsSchema = z.tuple([
    z.string().trim().min(10).max(600),
    z.string().trim().min(10).max(600),
    z.string().trim().min(10).max(600),
  ]);
  const settingsSchema = z.object({
    opening: z.string().trim().min(20).max(2000),
    surveyContent: contentSchema.optional(),
    questionPrompts: promptsSchema.optional(),
    companyOpening: z.string().trim().min(20).max(2000).optional(),
    companyQuestionPrompts: promptsSchema.optional(),
  });
  app.post(
    "/api/settings/preview",
    route(async (req, res) => {
      const draft = settingsSchema
        .extend({ separationType: z.enum(separationTypes).optional() })
        .parse(req.body);
      const messages = await service.db.run(async (state) =>
        service.preview(
          draft.separationType === "Desligamento pela empresa"
            ? surveyOpening(
                draft.opening,
                draft.separationType,
                draft.companyOpening ?? state.companyOpening,
              )
            : draft.opening,
          draft.separationType === "Desligamento pela empresa"
            ? (draft.companyQuestionPrompts ??
                state.companyQuestionPrompts ??
                companyQuestionPrompts)
            : (draft.questionPrompts ?? state.questionPrompts),
          surveyContent(draft.surveyContent ?? state.surveyContent),
        ),
      );
      res.json({ messages });
    }),
  );
  app.put(
    "/api/settings",
    route(async (req, res) => {
      const d = settingsSchema.parse(req.body);
      await service.db.run(async (s, save) => {
        s.opening = d.opening;
        if (d.companyOpening !== undefined) s.companyOpening = d.companyOpening;
        if (d.surveyContent) {
          for (const survey of s.surveys) {
            const reasons = [0, 1].map((q) => [
              ...contentReasons(
                survey.surveyContent,
                q,
                survey.questionnaireVersion,
              ),
            ]) as [string[], string[]];
            survey.surveyContent = {
              ...surveyContent(survey.surveyContent),
              reasonOptions: reasons,
            };
          }
          s.surveyContent = {
            ...surveyContent(s.surveyContent),
            ...d.surveyContent,
          };
        }
        if (d.questionPrompts || d.companyQuestionPrompts) {
          for (const survey of s.surveys)
            if (!survey.questionTexts)
              survey.questionTexts = [...surveyQuestions(survey)] as [
                string,
                string,
                string,
              ];
          if (d.questionPrompts) s.questionPrompts = d.questionPrompts;
          if (d.companyQuestionPrompts)
            s.companyQuestionPrompts = d.companyQuestionPrompts;
        }
        await save();
      });
      res.json({ ok: true });
    }),
  );
  app.post("/api/whatsapp/connect", (_req, res) => {
    void wa.connect();
    res.json({ ok: true });
  });
  if (config.demo)
    app.post(
      "/api/demo/:id/reply",
      route(async (req, res) => {
        const d = z
          .object({ text: z.string().trim().min(1).max(4000) })
          .parse(req.body);
        const p = await service.db.run(
          async (s) =>
            s.surveys.find((x) => x.id === req.params.id && active(x))?.phone,
        );
        if (!p) throw Error("Pesquisa não está ativa.");
        await service.receive(crypto.randomUUID(), p, d.text);
        res.json({ ok: true });
      }),
    );
  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "Rota não encontrada." }),
  );
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      res
        .status(
          err instanceof z.ZodError ||
            err instanceof MissingSeparationTypeError ||
            err instanceof InvitationConfirmationError
            ? 400
            : 503,
        )
        .json({
          error:
            err instanceof MissingSeparationTypeError ||
            err instanceof InvitationConfirmationError
              ? err.message
              : err instanceof z.ZodError
                ? "Verifique os campos informados."
                : err instanceof Error &&
                    /pesquisa|número|WhatsApp|Envio|Confira|Período|Google Sheets|Planilha|Convite|Confirme/.test(
                      err.message,
                    )
                  ? err.message
                  : "Operação indisponível. Os dados salvos foram preservados; consulte o histórico antes de tentar novamente.",
        });
    },
  );
  return app;
}
