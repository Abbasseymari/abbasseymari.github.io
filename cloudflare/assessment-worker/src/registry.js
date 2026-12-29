import { bdiII } from "./tests/bdi-ii-fa.js";
import { mbtiFa } from "./tests/mbti-87-fa.js";
import { scl90Fa } from "./tests/scl-90-r-fa.js";
import { baiFa } from "./tests/bai-21-fa.js";
import { perfectionism59Fa } from "./tests/perfectionism-59-fa.js";
import { characterFa } from "./tests/character-psyche-fa.js";
import { raas18Fa } from "./tests/raas-18-fa.js";
import { values25Fa } from "./tests/values-25-fa.js";

// برای افزودن آزمون جدید، ماژول آن را import و با شناسه یکتایش ثبت کنید.
export const ASSESSMENTS = Object.freeze({
  [bdiII.id]: bdiII,
  [mbtiFa.id]: mbtiFa,
  [scl90Fa.id]: scl90Fa,
  [baiFa.id]: baiFa,
  [perfectionism59Fa.id]: perfectionism59Fa,
  [characterFa.id]: characterFa,
  [raas18Fa.id]: raas18Fa,
  [values25Fa.id]: values25Fa
});
