// SPDX-License-Identifier: Apache-2.0

const sources = new Set(['imported', 'exact', 'alias']);

/** Retain the provenance of saved recommendations, including earlier workbench formats. */
export function isMappingRecommendation(value) {
  return sources.has(value);
}
