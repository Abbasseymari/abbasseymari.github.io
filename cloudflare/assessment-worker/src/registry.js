import { bdiII } from "./tests/bdi-ii-fa.js";

// برای افزودن آزمون جدید، ماژول آن را import و با شناسه یکتایش ثبت کنید.
// هسته Worker به جزئیات نمره‌گذاری و تفسیر آزمون‌ها وابسته نیست.
export const ASSESSMENTS = Object.freeze({
  [bdiII.id]: bdiII
});
