import { companyQuestionPrompts, surveyOpening } from "../server/questionnaire";

// The page can retain a draft during a live update from an older server version.
// Fill absent fields, while preserving explicit edits (including an empty draft).
export function settingsWithDefaults<
  T extends {
    opening: string;
    companyOpening?: string;
    companyQuestionPrompts?: string[];
  },
>(value: T) {
  return {
    ...value,
    companyOpening:
      value.companyOpening ??
      surveyOpening(value.opening, "Desligamento pela empresa"),
    companyQuestionPrompts: value.companyQuestionPrompts ?? [
      ...companyQuestionPrompts,
    ],
  };
}
