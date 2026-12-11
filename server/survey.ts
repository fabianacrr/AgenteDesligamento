import { whatsappOfflineMessage } from "./invitation-guards.js";
import { surveyContent, contentReasons } from "./survey-content.js";
import {
  questionInteraction,
  isChoiceId,
  type Interaction,
} from "./interactive.js";
import { Database } from "./storage.js";
import {
  buildQuestions,
  defaultQuestionPrompts,
  active,
  contactKey,
  now,
  uid,
  phone,
  surveyQuestions,
  surveyOpening,
  type State,
  type Survey,
  type Event,
} from "./domain.js";
import { type Interpreter } from "./ai.js";
import { separationTypes } from "./separation-options.js";
export class NotSentError extends Error {}
export class MissingSeparationTypeError extends Error {
  constructor() {
    super(
      "Informe o tipo de desligamento nos detalhes da pesquisa antes de continuar.",
    );
  }
}
export interface Transport {
  formatText?(text: string, interaction?: Interaction): string;
  send(to: string, text: string, interaction?: Interaction): Promise<string>;
  ready(): boolean;
}
export class SurveyService {
  constructor(
    public db: Database,
    private transport: Transport,
    private ai: Interpreter,
  ) {}
  preview(
    opening: string,
    prompts = defaultQuestionPrompts,
    content = surveyContent(),
  ) {
    const questions = buildQuestions(prompts).map((question, index) => {
      const interaction = questionInteraction(
        uid(),
        index,
        undefined,
        2,
        content.improvementOptions,
        contentReasons(content, index, 2),
      );
      const text =
        index === 0
          ? `${opening.replaceAll("[Nome]", "Pessoa de exemplo")}\n\n${question}`
          : question;
      return {
        text: this.transport.formatText?.(text, interaction) ?? text,
        choices: interaction.choices.map(({ label }) => label),
      };
    });
    const auxiliary = [
      ["Encerramento", content.closing],
      ["Detalhamento de outro motivo", content.otherDetail],
      ["Orientação para escrever sugestão", content.suggestionDetail],
      ["Desistência", content.cancelled],
      ["Pedido de atendimento humano", content.humanClosing],
      ["Introdução do lembrete manual", content.reminder],
      ["Motivo repetido", content.repeatedReason],
    ].map(([title, template], index) => {
      const text = template.replaceAll("[Nome]", "Pessoa de exemplo");
      const interaction =
        index === 1 || index === 2 ? questionInteraction(uid(), 2) : undefined;
      if (interaction) {
        interaction.choices = interaction.choices.filter(
          (c) => c.value === "pular",
        );
        interaction.buttonText = "Pular";
      }
      return {
        title,
        text: this.transport.formatText?.(text, interaction) ?? text,
        choices: interaction?.choices.map((c) => c.label) ?? [],
      };
    });
    return [...questions, ...auxiliary];
  }
  private out(
    s: State,
    survey: Survey,
    text: string,
    kind: Event["kind"],
    skipOnly = false,
  ) {
    const e: Event = {
      id: uid(),
      surveyId: survey.id,
      direction: "out",
      text: text.replaceAll("[Nome]", survey.name),
      status: "pending",
      createdAt: now(),
      kind,
    };
    if (kind === "opening" || kind === "question" || kind === "reminder")
      e.interaction = questionInteraction(
        e.id,
        survey.question,
        survey.main,
        survey.questionnaireVersion ?? 1,
        surveyContent(survey.surveyContent).improvementOptions,
        contentReasons(
          survey.surveyContent,
          survey.question,
          survey.questionnaireVersion,
        ),
      );
    if (
      survey.pendingOther !== undefined &&
      (kind === "question" || kind === "reminder")
    )
      e.interaction = {
        kind: "buttons",
        question: survey.question,
        title: "Detalhe do outro motivo",
        buttonText: "Pular",
        choices: [
          { id: `escuta:${e.id}:skip`, label: "Pular", value: "pular" },
        ],
      };
    if (skipOnly && e.interaction) {
      e.interaction.choices = e.interaction.choices.filter(
        (c) => c.value === "pular",
      );
      e.interaction.buttonText = "Pular";
    }
    e.text = this.transport.formatText?.(e.text, e.interaction) ?? e.text;
    s.messages.push(e);
    return e;
  }
  private async dispatch(s: State, e: Event, save: () => Promise<void>) {
    const survey = s.surveys.find((x) => x.id === e.surveyId)!;
    // Older persisted questions predate interactive payloads. Recover their
    // choices before a manual retry, retaining the event ID used by replies.
    if (
      !e.interaction &&
      e.kind &&
      ["opening", "question", "reminder"].includes(e.kind)
    ) {
      e.interaction = questionInteraction(
        e.id,
        survey.question,
        survey.main,
        survey.questionnaireVersion ?? 1,
        surveyContent(survey.surveyContent).improvementOptions,
        contentReasons(
          survey.surveyContent,
          survey.question,
          survey.questionnaireVersion,
        ),
      );
      if (survey.pendingOther !== undefined) {
        e.interaction.kind = "buttons";
        e.interaction.choices = [
          { id: `escuta:${e.id}:skip`, label: "Pular", value: "pular" },
        ];
      }
    }
    if (!this.transport.ready()) {
      e.status = "failed";
      e.failureReason = whatsappOfflineMessage;
      if (e.kind === "opening") {
        survey.sendStatus = "falha";
        survey.sendError = e.failureReason;
      }
      await save();
      return;
    }
    // Reformat old pending messages too when interactive mode is enabled.
    e.text = this.transport.formatText?.(e.text, e.interaction) ?? e.text;
    // Persist the uncertain boundary BEFORE calling WhatsApp. Never blindly replay it.
    e.status = "sending";
    delete e.deliveryStatus;
    delete e.deliveryUpdatedAt;
    await save();
    try {
      e.waId = await this.transport.send(survey.phone, e.text, e.interaction);
      e.status = "sent";
      delete e.failureReason;
      if (e.kind === "opening") {
        delete survey.sendError;
        survey.sendStatus = "enviada";
        survey.sentAt = now();
      }
      await save();
    } catch (error) {
      e.status = error instanceof NotSentError ? "failed" : "uncertain";
      e.failureReason =
        error instanceof NotSentError
          ? error.message
          : "O WhatsApp não confirmou o envio. Confira a conversa antes de reenviar.";
      if (e.kind === "opening") {
        survey.sendStatus = error instanceof NotSentError ? "falha" : "incerto";
        survey.sendError = e.failureReason;
      }
      await save();
    }
  }
  async create(
    name: string,
    input: string,
    key: string,
    again = false,
    context: import("./organization.js").Organization = {},
    invitedBy?: string,
  ) {
    return this.createOrRestart(
      name,
      input,
      key,
      again,
      context,
      undefined,
      invitedBy,
    );
  }
  async restart(id: string, key: string, invitedBy?: string) {
    return this.createOrRestart("", "", key, true, {}, id, invitedBy);
  }
  async remind(id: string, key: string) {
    return this.db.run(async (s, save) => {
      const existing = s.messages.find(
        (e) => e.kind === "reminder" && e.requestKey === key,
      );
      if (existing) {
        if (existing.surveyId !== id)
          throw Error("Identificador de lembrete já utilizado.");
        return existing;
      }
      const survey = s.surveys.find((item) => item.id === id);
      if (!survey) throw Error("Pesquisa não encontrada.");
      if (!active(survey) || survey.sendStatus !== "enviada")
        throw Error(
          "O lembrete está disponível apenas para pesquisas enviadas que aguardam resposta ou estão em andamento.",
        );
      if (
        s.messages.some(
          (e) =>
            e.surveyId === id && e.direction === "out" && e.status !== "sent",
        )
      )
        throw Error(
          "Há um envio pendente ou sem confirmação. Confira os detalhes antes de enviar um lembrete.",
        );
      if (!this.transport.ready()) throw Error(whatsappOfflineMessage);
      const question =
        survey.pendingOther !== undefined
          ? surveyContent(survey.surveyContent).otherDetail
          : surveyQuestions(survey)[survey.question];
      const event = this.out(
        s,
        survey,
        `${surveyContent(survey.surveyContent).reminder}\n\n${question}`,
        "reminder",
      );
      event.requestKey = key;
      await save();
      await this.dispatch(s, event, save);
      return event;
    });
  }
  private async createOrRestart(
    name: string,
    input: string,
    key: string,
    again = false,
    context: import("./organization.js").Organization = {},
    restartId?: string,
    invitedBy?: string,
  ) {
    let p = restartId ? "" : phone(input);
    return this.db.run(async (s, save) => {
      const existing = s.surveys.find((x) => x.requestKey === key);
      if (existing) return existing;
      if (restartId) {
        const source = s.surveys.find((x) => x.id === restartId);
        if (!source) throw Error("Pesquisa não encontrada.");
        if (!separationTypes.some((type) => type === source.separationType))
          throw new MissingSeparationTypeError();
        name = source.name;
        p = source.phone;
        context = {
          region: source.region,
          unit: source.unit,
          sector: source.sector,
          hiredAt: source.hiredAt,
          exitDate: source.exitDate,
          separationType: source.separationType,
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
              ["pending", "sending", "uncertain"].includes(e.status),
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
      if (!this.transport.ready()) throw Error(whatsappOfflineMessage);
      if (restartId)
        for (const previous of s.surveys.filter(
          (x) => contactKey(x.phone) === contactKey(p) && active(x),
        )) {
          previous.status = "encerrada";
          previous.completedAt = now();
        }
      const survey: Survey = {
        ...context,
        ...(invitedBy ? { invitedBy } : {}),
        questionnaireVersion: 2,
        surveyContent: surveyContent(s.surveyContent),
        questionTexts: buildQuestions(
          s.questionPrompts ?? defaultQuestionPrompts,
          context.separationType,
          s.companyQuestionPrompts,
        ),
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
        requestKey: key,
      };
      s.surveys.push(survey);
      const e = this.out(
        s,
        survey,
        `${surveyOpening(s.opening, survey.separationType, s.companyOpening).replaceAll("[Nome]", name)}\n\n${surveyQuestions(survey)[0]}`,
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
        (!selected ||
          source!.interaction!.question !== survey.question ||
          (survey.pendingOther !== undefined && selected.value !== "pular"))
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
      if (survey.question === 2 && normalized === "responder") {
        outgoing = this.out(
          s,
          survey,
          surveyContent(survey.surveyContent).suggestionDetail,
          "question",
          true,
        );
        e.status = "processed";
        await save();
        await this.dispatch(s, outgoing, save);
        continue;
      }
      // A persisted improvement selection is survey data, even if its label
      // resembles a typed command. Only free text controls cancellation.
      const control = selected && survey.question === 2 ? "" : normalized;
      if (
        /^(humano|atendente|rh)$/.test(control) ||
        /^(?:(?:eu )?(?:quero|gostaria de|preciso|desejo) )?(atendimento humano|falar com (o |um |uma )?(rh|atendente|humano|pessoa)|conversar com (o |um |uma )?(rh|atendente|humano|pessoa))(?:[, ]+por favor)?$/.test(
          control,
        )
      ) {
        survey.status = "encerrada";
        survey.completedAt = now();
        outgoing = this.out(
          s,
          survey,
          surveyContent(survey.surveyContent).humanClosing,
          "closing",
        );
      } else if (
        /^(parar|pare|sair|cancelar|recuso|nao quero|nao desejo|nao tenho interesse|nao aceito)$/.test(
          control,
        ) ||
        /^(por favor[, ]+)?(nao quero|nao desejo|nao vou|prefiro nao) (participar|responder|continuar)\b/.test(
          control,
        ) ||
        /^(por favor[, ]+)?(pare de|parar de|cancelar pesquisa|encerre a pesquisa)\b/.test(
          control,
        ) ||
        (control === "nao" &&
          survey.question === 0 &&
          survey.pendingOther === undefined)
      ) {
        survey.status = "recusada";
        survey.completedAt = now();
        outgoing = this.out(
          s,
          survey,
          surveyContent(survey.surveyContent).cancelled,
          "closing",
        );
      } else {
        const q = survey.question;
        const detailing = survey.pendingOther !== undefined;
        if (detailing) {
          if (normalized !== "pular")
            survey.otherDetails = {
              ...survey.otherDetails,
              [q === 0 ? "main" : "additional"]: answer,
            };
          delete survey.pendingOther;
        }
        if (!detailing && q < 2) {
          if (
            q === 1 &&
            ["nao", "nenhum", "nenhum outro", "nao houve"].includes(normalized)
          )
            survey.additional = null;
          else {
            let c;
            try {
              const allowed = contentReasons(
                survey.surveyContent,
                q,
                survey.questionnaireVersion,
              );
              if (/^[1-8]$/.test(answer.trim())) {
                const category = allowed[Number(answer.trim()) - 1] || null;
                c = { category, review: category === null };
              } else c = await this.ai.classify(answer, allowed);
            } catch {
              c = { category: null, review: true };
            }
            if (q === 1 && c.category && c.category === survey.main) {
              outgoing = this.out(
                s,
                survey,
                surveyContent(survey.surveyContent).repeatedReason +
                  "\n\n" +
                  surveyQuestions(survey)[1],
                "question",
              );
              e.status = "processed";
              await save();
              await this.dispatch(s, outgoing, save);
              continue;
            }
            if (q === 0) survey.main = c.category;
            else survey.additional = c.category;
            survey.review ||= c.review;
          }
        }
        if (!detailing) survey.answers[q] = answer;
        if (
          !detailing &&
          q < 2 &&
          /^[1-8]$/.test(answer.trim()) &&
          (q === 0 ? survey.main : survey.additional) === "Outro motivo"
        ) {
          survey.pendingOther = q as 0 | 1;
          survey.status = "em andamento";
          outgoing = this.out(
            s,
            survey,
            surveyContent(survey.surveyContent).otherDetail,
            "question",
          );
          e.status = "processed";
          await save();
          await this.dispatch(s, outgoing, save);
          continue;
        }
        survey.question++;
        survey.status = survey.question === 3 ? "concluída" : "em andamento";
        if (survey.question === 3) survey.completedAt = now();
        outgoing = this.out(
          s,
          survey,
          survey.question === 3
            ? surveyContent(survey.surveyContent).closing
            : surveyQuestions(survey)[survey.question],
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
  async delivery(waId: string, status: "delivered" | "read" | "error") {
    return this.db.run(async (s, save) => {
      const event = s.messages.find(
        (m) => m.direction === "out" && m.waId === waId,
      );
      if (
        !event ||
        event.deliveryStatus === "read" ||
        (event.deliveryStatus === "delivered" && status !== "read")
      )
        return;
      event.deliveryStatus = status;
      event.deliveryUpdatedAt = now();
      await save();
    });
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
        delete e.failureReason;
        const survey = s.surveys.find((x) => x.id === e.surveyId)!;
        if (e.kind === "opening") {
          survey.sentAt = e.createdAt;
          survey.sendStatus = "enviada";
          delete survey.sendError;
        }
        await save();
      } else await this.dispatch(s, e, save);
      await this.drain(s, save, e.surveyId);
      return e;
    });
  }
}
