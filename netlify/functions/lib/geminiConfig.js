'use strict';

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

function resolveGeminiModel(model, env = process.env) {
  return model || env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
}

function geminiGenerationConfig(model, { maxOutputTokens, temperature, topK, topP }) {
  // Starting at 3.5, Gemini no longer accepts custom sampling parameters.
  const version = /^(?:models\/)?gemini-(\d+)(?:\.(\d+))?(?:-|$)/i.exec(String(model));
  const major = Number(version && version[1]);
  const minor = Number(version && version[2] || 0);
  if (major > 3 || (major === 3 && minor >= 5)) return { maxOutputTokens };
  return { temperature, topK, topP, maxOutputTokens };
}

module.exports = { DEFAULT_GEMINI_MODEL, resolveGeminiModel, geminiGenerationConfig };
