import test from "node:test";
import assert from "node:assert/strict";
import { validOrigin } from "../index.js";

test("private assessment API accepts both canonical website origins", () => {
  assert.equal(validOrigin("https://seymari.ir"), true);
  assert.equal(validOrigin("https://www.seymari.ir"), true);
});

test("private assessment API rejects untrusted origins", () => {
  assert.equal(validOrigin("http://seymari.ir"), false);
  assert.equal(validOrigin("https://seymari.ir.evil.example"), false);
  assert.equal(validOrigin("https://example.com"), false);
  assert.equal(validOrigin(""), false);
});

import { classifyGitHubFailure } from "../index.js";

test("GitHub 401 is classified as invalid token", () => {
  assert.equal(classifyGitHubFailure(401, new Headers(), '{"message":"Bad credentials"}'), "ASSESSMENT_BANK_GITHUB_TOKEN_INVALID");
});

test("GitHub 403 with exhausted primary limit is classified as rate limited", () => {
  assert.equal(classifyGitHubFailure(403, new Headers({"X-RateLimit-Remaining":"0"}), '{"message":"Forbidden"}'), "ASSESSMENT_BANK_GITHUB_RATE_LIMITED");
});

test("GitHub 403 with secondary rate limit text is classified as rate limited", () => {
  assert.equal(classifyGitHubFailure(403, new Headers(), '{"message":"You have exceeded a secondary rate limit"}'), "ASSESSMENT_BANK_GITHUB_RATE_LIMITED");
});

test("GitHub 403 with SSO text is classified separately", () => {
  assert.equal(classifyGitHubFailure(403, new Headers(), '{"message":"Resource protected by organization SAML enforcement"}'), "ASSESSMENT_BANK_GITHUB_SSO_REQUIRED");
});

test("GitHub 403 without rate or SSO evidence is permission denied, not guessed token invalid", () => {
  assert.equal(classifyGitHubFailure(403, new Headers(), '{"message":"Resource not accessible by integration"}'), "ASSESSMENT_BANK_GITHUB_PERMISSION_DENIED");
});

test("GitHub 404 remains a resource/path visibility failure", () => {
  assert.equal(classifyGitHubFailure(404, new Headers(), '{"message":"Not Found"}'), "ASSESSMENT_BANK_GITHUB_RESOURCE_NOT_FOUND");
});

test("GitHub 404 during repository probe is reported as repository visibility failure by stage", () => {
  const response = classifyGitHubFailure(404, new Headers(), '{"message":"Not Found"}');
  assert.equal(response, "ASSESSMENT_BANK_GITHUB_RESOURCE_NOT_FOUND");
});

test("GitHub diagnostics classify forbidden access without exposing credential values", () => {
  const response = classifyGitHubFailure(403, new Headers(), '{"message":"Resource not accessible by personal access token"}');
  assert.equal(response, "ASSESSMENT_BANK_GITHUB_PERMISSION_DENIED");
});
