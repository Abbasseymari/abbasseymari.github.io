const ids = (prefix, count) => Array.from({ length: count }, (_, index) => prefix + String(index + 1).padStart(2, "0"));
const optionKeys = count => Array.from({ length: count }, (_, index) => String(index));

function validateItems(items, expectedIds, optionCounts) {
  if (!Array.isArray(items) || items.length !== expectedIds.length) return false;
  return items.every((item, index) => item?.id === expectedIds[index] &&
    typeof item.prompt === "string" && item.prompt.trim().length > 0 &&
    Array.isArray(item.options) && item.options.length === optionCounts[index] &&
    item.options.every((option, optionIndex) => option?.key === String(optionIndex) &&
      typeof option.label === "string" && option.label.trim().length > 0));
}

function validateResponseSet(answers, expectedIds, optionCounts, partial) {
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) return false;
  const allowed = new Set(expectedIds);
  if (Object.keys(answers).some(key => !allowed.has(key))) return false;
  return expectedIds.every((id, index) => {
    if (!Object.hasOwn(answers, id)) return partial;
    const value = answers[id];
    return typeof value === "string" && optionKeys(optionCounts[index]).includes(value);
  });
}

function classify(total, bands) {
  return bands.find(band => total <= band.max);
}

const BDI_IDS = ids("bdi_", 21);
const BDI_OPTION_COUNTS = BDI_IDS.map((_, index) => index === 15 || index === 17 ? 7 : 4);
const BDI_OPTION_SCORES = BDI_OPTION_COUNTS.map(count =>
  count === 7 ? [0, 1, 1, 2, 2, 3, 3] : [0, 1, 2, 3]);

const BDI_BANDS = Object.freeze([
  { max: 13, label: "حداقل", level: "minimal" },
  { max: 19, label: "خفیف", level: "mild" },
  { max: 28, label: "متوسط", level: "moderate" },
  { max: 63, label: "شدید", level: "severe" }
]);

const BAI_IDS = ids("bai_", 21);
const BAI_OPTION_COUNTS = BAI_IDS.map(() => 4);
const BAI_BANDS = Object.freeze([
  { max: 7, label: "حداقل", level: "minimal" },
  { max: 15, label: "خفیف", level: "mild" },
  { max: 25, label: "متوسط", level: "moderate" },
  { max: 63, label: "شدید", level: "severe" }
]);

export const BDI_II = Object.freeze({
  id: "bdi-ii-fa",
  version: "1.0",
  scoringVersion: "bdi-ii-scoring-1.0",
  title: "آزمون افسردگی بک (BDI-II)",
  category: "depression",
  category: "depression",
  description: "پرسشنامه خودسنجی نشانه‌های افسردگی در دو هفته اخیر.",
  itemCount: 21,
  validateDefinition(items) {
    return validateItems(items, BDI_IDS, BDI_OPTION_COUNTS);
  },
  validateAnswers(answers, items, { partial = false } = {}) {
    return validateItems(items, BDI_IDS, BDI_OPTION_COUNTS) &&
      validateResponseSet(answers, BDI_IDS, BDI_OPTION_COUNTS, partial);
  },
  score(answers) {
    if (!validateResponseSet(answers, BDI_IDS, BDI_OPTION_COUNTS, false)) {
      throw new Error("BDI_ANSWERS_INVALID");
    }
    const itemScores = BDI_IDS.map((itemId, index) => ({
      itemId,
      score: BDI_OPTION_SCORES[index][Number(answers[itemId])]
    }));
    const total = itemScores.reduce((sum, item) => sum + item.score, 0);
    const band = classify(total, BDI_BANDS);
    const safetyScore = itemScores[8].score;
    return {
      total,
      maxScore: 63,
      band: band.label,
      severity: band.level,
      itemScores,
      safetyFlag: safetyScore > 0,
      safetyItemScore: safetyScore,
      safetySignal: ["بدون گزارش افکار آسیب به خود در این پاسخ", "گزارش فکر آسیب به خود", "گزارش میل به خودکشی", "گزارش احتمال اقدام در صورت فراهم‌شدن فرصت"][safetyScore]
    };
  },
  buildAiPrompt(result) {
    return {
      system: "شما دستیار نگارش گزارش برای روان‌درمانگر هستید، نه ابزار تشخیص. فقط داده‌های آزمون را توصیف کنید؛ تشخیص، پیش‌بینی خطر یا توصیه درمانی قطعی ندهید. نمره و بازه را مطابق داده ورودی گزارش کنید. پاسخ سؤال ایمنی را جداگانه و برجسته به درمانگر یادآوری کنید. نمره کل به‌تنهایی خطر فوری را تعیین یا رد نمی‌کند. در صورت وجود پاسخ مثبت به سؤال ایمنی، توصیه کنید درمانگر ارزیابی مستقیم و مستقل ایمنی را انجام دهد. از ساختن اطلاعاتی که در داده‌ها نیست خودداری کنید.",
      prompt: {
        instrument: "BDI-II",
        total: result.total,
        maxScore: result.maxScore,
        severityBand: result.band,
        safetyFlag: result.safetyFlag,
        safetyItemScore: result.safetyItemScore,
        safetySignal: result.safetySignal,
        itemScores: result.itemScores
      }
    };
  }
});

export const BAI = Object.freeze({
  id: "bai-21-fa",
  version: "1.0",
  scoringVersion: "bai-scoring-1.0",
  title: "پرسشنامه اضطراب بک (BAI)",
  category: "anxiety",
  category: "anxiety",
  description: "پرسشنامه خودسنجی شدت نشانه‌های اضطراب در هفته گذشته، از جمله امروز.",
  itemCount: 21,
  validateDefinition(items) {
    return validateItems(items, BAI_IDS, BAI_OPTION_COUNTS);
  },
  validateAnswers(answers, items, { partial = false } = {}) {
    return validateItems(items, BAI_IDS, BAI_OPTION_COUNTS) &&
      validateResponseSet(answers, BAI_IDS, BAI_OPTION_COUNTS, partial);
  },
  score(answers) {
    if (!validateResponseSet(answers, BAI_IDS, BAI_OPTION_COUNTS, false)) {
      throw new Error("BAI_ANSWERS_INVALID");
    }
    const itemScores = BAI_IDS.map((itemId, index) => ({
      itemId,
      score: Number(answers[itemId])
    }));
    const total = itemScores.reduce((sum, item) => sum + item.score, 0);
    const band = classify(total, BAI_BANDS);
    return {
      total,
      maxScore: 63,
      band: band.label,
      severity: band.level,
      itemScores
    };
  },
  buildAiPrompt(result) {
    return {
      system: "شما دستیار نگارش گزارش برای روان‌درمانگر هستید، نه ابزار تشخیص. فقط نمره و الگوی پاسخ‌ها را توصیف کنید. تشخیص اختلال، علت‌یابی، یا توصیه درمانی قطعی ندهید. نمره کل به‌تنهایی تشخیص نیست و باید همراه با مصاحبه بالینی، مدت نشانه‌ها و اختلال عملکرد تفسیر شود. اطلاعاتی خارج از داده‌های ورودی نسازید.",
      prompt: {
        instrument: "BAI",
        total: result.total,
        maxScore: result.maxScore,
        severityBand: result.band,
        itemScores: result.itemScores
      }
    };
  }
});

export const ASSESSMENTS = Object.freeze({
  [BDI_II.id]: BDI_II,
  [BAI.id]: BAI
});

export function getAssessment(id, version) {
  const assessment = ASSESSMENTS[id];
  if (!assessment || (version && assessment.version !== version)) return null;
  return assessment;
}
export function listAssessments() {
  return Object.values(ASSESSMENTS).map(({ id, version, title, description, itemCount, category }) => ({
    id, version, title, description, itemCount, category
  }));
}
