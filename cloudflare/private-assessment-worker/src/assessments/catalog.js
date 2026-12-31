// آزمون‌ها تا زمان بررسی نسخه فارسی، مجوز استفاده و الگوریتم نمره‌گذاری فعال نمی‌شوند.
export const ASSESSMENTS = Object.freeze({});

export function getAssessment(id, version) {
  const assessment = ASSESSMENTS[id];
  if (!assessment || (version && assessment.version !== version)) return null;
  return assessment;
}
export function listAssessments() {
  return Object.values(ASSESSMENTS).map(({ id, version, title, description, itemCount }) => ({
    id, version, title, description, itemCount
  }));
}
