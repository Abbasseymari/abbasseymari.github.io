import { bdiII } from "./tests/bdi-ii-fa.js";
import { mbtiFa } from "./tests/mbti-87-fa.js";

// برای افزودن آزمون جدید، ماژول آن را import و با شناسه یکتایش ثبت کنید.
export const ASSESSMENTS = Object.freeze({
  [bdiII.id]: bdiII,
  [mbtiFa.id]: mbtiFa
});
