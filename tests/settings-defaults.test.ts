import { test } from "node:test";
import assert from "node:assert/strict";
import { settingsWithDefaults } from "../client/settings-defaults.js";
import { opening, companyQuestionPrompts } from "../server/questionnaire.js";

test("editor completa configurações antigas com o roteiro padrão da empresa", () => {
  const old = { opening };
  const result = settingsWithDefaults(old);
  assert.match(result.companyOpening, /sua experiência de trabalho/);
  assert.deepEqual(result.companyQuestionPrompts, companyQuestionPrompts);
  assert.notEqual(result.companyQuestionPrompts, companyQuestionPrompts);
  assert.deepEqual(old, { opening });
});

test("editor preserva textos personalizados e um rascunho explicitamente vazio", () => {
  const custom = {
    opening,
    companyOpening: "Apresentação personalizada",
    companyQuestionPrompts: ["Primeira", "Segunda", "Terceira"],
  };
  assert.deepEqual(settingsWithDefaults(custom), custom);
  assert.equal(
    settingsWithDefaults({ ...custom, companyOpening: "" }).companyOpening,
    "",
  );
});
