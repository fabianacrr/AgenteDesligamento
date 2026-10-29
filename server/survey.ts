import {
  questionInteraction,
  isChoiceId,
  type Interaction,
} from "./interactive.js";
import { Database } from "./storage.js";
import {
  active,
  contactKey,
  now,
  uid,
  phone,
  questions,
  type State,
  type Survey,
  type Event,
} from "./domain.js";
import { type Interpreter } from "./ai.js";
export class NotSentError extends Error {}
export interface Transport {
  send(to: string, text: string, interaction?: Interaction): Promise<string>;
  ready(): boolean;
}
export class SurveyService {
  constructor(
    public db: Database,
    private transport: Transport,
    private ai: Interpreter,
  ) {}
  private out(s: State, survey: Survey, text: string, kind: Event["kind"]) {
    const e: Event = {
      id: uid(),
      surveyId: survey.id,
      direction: "out",
      text,
      status: "pending",
      createdAt: now(),
      kind,
    };
    if (kind === "opening" || kind === "question")
      e.interaction = questionInteraction(e.id, survey.question);
    s.messages.push(e);
    return e;
  }
  private async dispatch(s: State, e: Event, save: () => Promise<void>) {
    const survey = s.surveys.find((x) => x.id === e.surveyId)!;
    if (!this.transport.ready()) {
      e.status = "failed";
      if (e.kind === "opening") survey.sendStatus = "falha";
      await save();
      return;
    }
    // Persist the uncertain boundary BEFORE calling WhatsApp. Never blindly replay it.
    e.status = "sending";
    await save();
    try {
      e.waId = await this.transport.send(survey.phone, e.text, e.interaction);
      e.status = "sent";
      if (e.kind === "opening") {
        survey.sendStatus = "enviada";
        survey.sentAt = now();
      }
      await save();
    } catch (error) {
      e.status = error instanceof NotSentError ? "failed" : "uncertain";
      if (e.kind === "opening")
        survey.sendStatus = error instanceof NotSentError ? "falha" : "incerto";
      await save();
    }
  }
  async create(
    name: string,
    input: string,
    key: string,
    again = false,
    context: import("./organization.js").Organization = {},
  ) {
    return this.createOrRestart(name, input, key, again, context);
  }
  async restart(id: string, key: string) {
    return this.createOrRestart("", "", key, true, {}, id);
  }
  private async createOrRestart(
    name: string,
    input: string,
    key: string,
    again = false,
    context: import("./organization.js").Organization = {},
    restartId?: string,
  ) {
    let p = restartId ? "" : phone(input);
    return this.db.run(async (s, save) => {
      const existing = s.surveys.find((x) => x.requestKey === key);
      if (existing) return existing;
      if (restartId) {
        const source = s.surveys.find((x) => x.id === restartId);
        if (!source) throw Error("Pesquisa não encontrada.");
        name = source.name;
        p = source.phone;
        context = {
          region: source.region,
          unit: source.unit,
          sector: source.sector,
          hiredAt: source.hiredAt,
          exitDate: source.exitDate,
        };
        const contacts = new Set(
          s.surveys
            .filter((x) => contactKey(x.phone) === contactKey(p))
            .map((x) => x.id),
        );
        if (
          s.messages.some(
            (e) =>
              contacts.has(e.surveyId) &&
              e.direction === "out" &&
              e.kind !== "closing" &&
              e.status !== "sent",
          )
        )
          throw Error(
            "Há um envio pendente ou sem confirmação para este número. Confira e resolva o envio nos detalhes antes de enviar novamente.",
          );
      }
      if (
        !restartId &&
        s.surveys.some(
          (x) => contactKey(x.phone) === contactKey(p) && active(x),
        )
      )
        throw Error("Já existe uma pesquisa ativa para esse número.");
      if (
        !again &&
        s.surveys.some((x) => contactKey(x.phone) === contactKey(p))
      )
        throw Error(
          "Número já pesquisado. Use a ação “Enviar novamente” no histórico.",
        );
      if (!this.transport.ready())
        throw Error(
          "WhatsApp desconectado. Conecte a sessão em Configurações.",
        );
      if (restartId)
        for (const previous of s.surveys.filter(
          (x) => contactKey(x.phone) === contactKey(p) && active(x),
        )) {
          previous.status = "encerrada";
          previous.completedAt = now();
        }
      const survey: Survey = {
        ...context,
        id: uid(),
        name,
        phone: p,
        createdAt: now(),
        sendStatus: "pendente",
        status: "aguardando",
        question: 0,
        answers: [],
        main: null,
        additional: null,
        review: false,
        human: false,
        requestKey: key,
      };
      s.surveys.push(survey);
      const e = this.out(
        s,
        survey,
        `${s.opening.replaceAll("[Nome]", name)}\n\n${questions[0]}`,
        "opening",
      );
      await save();
      await this.dispatch(s, e, save);
      return survey;
    });
  }
  async receive(id: string, p: string, text: string, defer = false) {
    if (!text.trim()) return;
    return this.db.run(async (s, save) => {
      const duplicate = s.messages.find(
        (e) => e.direction === "in" && e.id === id,
      );
      if (duplicate) {
        if (duplicate.status === "pending" && !defer)
          await this.drain(s, save, duplicate.surveyId);
        return;
      }
      const survey = s.surveys.find(
        (x) => contactKey(x.phone) === contactKey(p) && active(x),
      );
      if (!survey) return;
      const selectionId = isChoiceId(text) ? text : undefined;
      const selection = selectionId
        ? s.messages
            .filter((e) => e.direction === "out" && e.surveyId === survey.id)
            .flatMap((e) => e.interaction?.choices || [])
            .find((c) => c.id === selectionId)
        : undefined;
      if (selectionId && !selection) return;
      s.messages.push({
        id,
        surveyId: survey.id,
        direction: "in",
        text: selection?.label || text,
        ...(selectionId ? { selectionId } : {}),
        status: "pending",
        createdAt: now(),
      });
      await save();
      if (!defer) await this.drain(s, save, survey.id);
    });
  }
  private async drain(s: State, save: () => Promise<void>, surveyId: string) {
    for (const e of s.messages.filter(
      (x) =>
        x.direction === "in" &&
        x.status === "pending" &&
        x.surveyId === surveyId,
    )) {
      const survey = s.surveys.find((x) => x.id === e.surveyId)!;
      if (!active(survey)) {
        e.status = "processed";
        await save();
        continue;
      }
      const source = e.selectionId
        ? s.messages.find(
            (out) =>
              out.direction === "out" &&
              out.surveyId === survey.id &&
              out.interaction?.choices.some((c) => c.id === e.selectionId),
          )
        : undefined;
      const selected = source?.interaction?.choices.find(
        (c) => c.id === e.selectionId,
      );
      if (
        e.selectionId &&
        (!selected || source!.interaction!.question !== survey.question)
      ) {
        e.status = "processed";
        e.ignoredReason = "Opção de pergunta anterior ou inválida";
        await save();
        continue;
      }
      const answer = selected?.value || e.text;
      // Wait for an operator to resolve an unconfirmed question before consuming replies.
      if (
        s.messages.some(
          (x) =>
            x.surveyId === survey.id &&
            x.direction === "out" &&
            x.kind !== "closing" &&
            x.status !== "sent",
        )
      )
        continue;
      const normalized = answer
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[.!?]+$/, "");
      let outgoing: Event;
      if (
        /^(humano|atendente|rh)$/.test(normalized) ||
        /\b(atendimento humano|falar com (o |um |uma )?(rh|atendente|humano|pessoa)|conversar com (o |um |uma )?(rh|atendente|humano|pessoa))\b/.test(
          normalized,
        )
      ) {
        survey.human = false;
        survey.status = "encerrada";
        survey.completedAt = now();
        outgoing = this.out(
          s,
          survey,
          "A pesquisa foi encerrada. Obrigado pelo seu tempo e pela participação.",
          "closing",
        );
      } else if (
        /^(parar|pare|sair|cancelar|recuso|nao quero|nao desejo|nao tenho interesse|nao aceito)$/.test(
          normalized,
        ) ||
        /^(por favor[, ]+)?(nao quero|nao desejo|nao vou|prefiro nao) (participar|responder|continuar)\b/.test(
          normalized,
        ) ||
        /^(por favor[, ]+)?(pare de|parar de|cancelar pesquisa|encerre a pesquisa)\b/.test(
          normalized,
        ) ||
        (normalized === "nao" && survey.question !== 1)
      ) {
        survey.status = "recusada";
        survey.completedAt = now();
        outgoing = this.out(
          s,
          survey,
          "Tudo bem, obrigado pelo seu tempo. A pesquisa foi encerrada.",
          "closing",
        );
      } else {
        const q = survey.question;
        survey.answers[q] = answer;
        if (q < 2) {
          if (
            q === 1 &&
            ["nao", "nenhum", "nenhum outro", "nao houve"].includes(normalized)
          )
            survey.additional = null;
          else {
            let c;
            try {
              c = await this.ai.classify(answer);
            } catch {
              c = { category: null, review: true };
            }
            if (q === 0) survey.main = c.category;
            else survey.additional = c.category;
            survey.review ||= c.review;
          }
        }
        survey.question++;
        survey.status = survey.question === 3 ? "concluída" : "em andamento";
        if (survey.question === 3) survey.completedAt = now();
        outgoing = this.out(
          s,
          survey,
          survey.question === 3
            ? `Obrigado por compartilhar sua experiência, ${survey.name}. Suas respostas ajudarão o RH a identificar oportunidades de melhoria.`
            : questions[survey.question],
          survey.question === 3 ? "closing" : "question",
        );
      }
      e.status = "processed";
      await save();
      await this.dispatch(s, outgoing, save);
    }
  }
  async recover() {
    return this.db.run(async (s, save) => {
      let changed = false;
      for (const e of s.messages.filter((x) => x.status === "sending")) {
        e.status = "uncertain";
        const survey = s.surveys.find((x) => x.id === e.surveyId)!;
        if (e.kind === "opening") survey.sendStatus = "incerto";
        changed = true;
      }
      if (changed) await save();
    });
  }
  async retryInbox(surveyId: string) {
    return this.db.run(async (s, save) => this.drain(s, save, surveyId));
  }
  async resolve(
    eventId: string,
    action: "retry" | "confirm",
    confirmedUncertain = false,
  ) {
    return this.db.run(async (s, save) => {
      const e = s.messages.find(
        (x) => x.id === eventId && x.direction === "out",
      );
      if (!e || ["sent", "sending"].includes(e.status))
        throw Error("Envio indisponível para esta ação.");
      if (e.status === "uncertain" && !confirmedUncertain)
        throw Error(
          "Confira a conversa no WhatsApp e confirme explicitamente o resultado incerto.",
        );
      if (action === "confirm") {
        e.status = "sent";
        const survey = s.surveys.find((x) => x.id === e.surveyId)!;
        if (e.kind === "opening") {
          survey.sentAt = e.createdAt;
          survey.sendStatus = "enviada";
        }
        await save();
      } else await this.dispatch(s, e, save);
      await this.drain(s, save, e.surveyId);
    });
  }
}
