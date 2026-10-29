import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { z } from "zod";
import { auth } from "./auth.js";
import { mask, categories, active } from "./domain.js";
import { metrics } from "./metrics.js";
import type { SurveyService } from "./survey.js";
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
) {
  const app = express();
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
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers.origin !== config.origin
    ) {
      res.status(403).json({ error: "Origem não autorizada." });
      return;
    }
    next();
  });
  const session = auth(
    config.secret,
    config.user,
    config.password,
    config.production,
  );
  app.post(
    "/api/login",
    rateLimit({
      windowMs: 15 * 60000,
      limit: 15,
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
  app.post("/api/logout", (_req, res) => {
    res.clearCookie("session", { path: "/" });
    res.json({ ok: true });
  });
  app.get("/api/session", (_req, res) =>
    res.json({
      demo: config.demo,
      local: !!config.local,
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
      region: z.string().trim().max(80).optional(),
      unit: z.string().trim().max(100).optional(),
      sector: z.string().trim().max(100).optional(),
      hiredAt: contextDate,
      exitDate: contextDate,
    })
    .refine(
      (v) => !v.hiredAt || !v.exitDate || v.hiredAt <= v.exitDate,
      "A admissão deve ser anterior ao desligamento.",
    );
  app.post(
    "/api/surveys/:id/context",
    route(async (req, res) => {
      const context = contextSchema.parse(req.body);
      await service.db.run(async (s, save) => {
        const survey = s.surveys.find((x) => x.id === req.params.id);
        if (!survey) throw Error("Pesquisa não encontrada.");
        Object.assign(survey, context);
        await save();
      });
      cache = undefined;
      res.json({ ok: true });
    }),
  );
  app.post(
    "/api/surveys",
    route(async (req, res) => {
      const data = z
        .object({
          name: z.string().trim().min(2).max(100),
          phone: z.string().max(30),
          key: z.string().uuid(),
          again: z.boolean().optional(),
          context: contextSchema.optional(),
        })
        .parse(req.body);
      const survey = await service.create(
        data.name,
        data.phone,
        data.key,
        data.again,
        data.context,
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
      res.json(detail);
    }),
  );
  app.post(
    "/api/surveys/:id/restart",
    route(async (req, res) => {
      const { key } = z.object({ key: z.string().uuid() }).parse(req.body);
      const survey = await service.restart(String(req.params.id), key);
      cache = undefined;
      res.json({ ...survey, phone: mask(survey.phone) });
    }),
  );
  app.post(
    "/api/surveys/:id/review",
    route(async (req, res) => {
      const d = z
        .object({
          main: z.enum(categories),
          additional: z.enum(categories).nullable(),
        })
        .parse(req.body);
      await service.db.run(async (s, save) => {
        const survey = s.surveys.find((x) => x.id === req.params.id);
        if (!survey) throw Error("Pesquisa não encontrada.");
        Object.assign(survey, d, { review: false });
        await save();
      });
      cache = undefined;
      res.json({ ok: true });
    }),
  );
  app.post(
    "/api/messages/:id/resolve",
    route(async (req, res) => {
      const d = z
        .object({
          action: z.enum(["confirm", "retry"]),
          confirmedUncertain: z.boolean().default(false),
        })
        .parse(req.body);
      await service.resolve(
        String(req.params.id),
        d.action,
        d.confirmedUncertain,
      );
      res.json({ ok: true });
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
      res.json({
        ...metrics(cache!.surveys, dates.from, dates.to, dates),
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
        opening: await service.db.run(async (s) => s.opening),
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
  app.put(
    "/api/settings",
    route(async (req, res) => {
      const d = z
        .object({ opening: z.string().trim().min(20).max(2000) })
        .parse(req.body);
      await service.db.run(async (s, save) => {
        s.opening = d.opening;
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
      res.status(err instanceof z.ZodError ? 400 : 503).json({
        error:
          err instanceof z.ZodError
            ? "Verifique os campos informados."
            : err instanceof Error &&
                /pesquisa|número|WhatsApp|Envio|Confira|Período|Google Sheets/.test(
                  err.message,
                )
              ? err.message
              : "Operação indisponível. Os dados salvos foram preservados; consulte o histórico antes de tentar novamente.",
      });
    },
  );
  return app;
}
