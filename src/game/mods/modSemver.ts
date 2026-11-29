import {
  MOD_API_VERSION,
  MOD_API_VERSION as SHARED_MOD_API_VERSION,
  RUNTIME_CAPABILITIES,
  RUNTIME_CAPABILITY_SET,
  SUPPORTED_MOD_SCHEMA_VERSIONS,
  buildDynamicRuntimeCapabilities,
  compareSemver as compareSemverStrings,
  evaluateModCapabilities,
  isBareSemverVersion,
  isModCompatible,
  isValidSemverRangeSyntax as sharedIsValidSemverRangeSyntax,
  normalizeBareSemverString,
  normalizeCapabilityName,
  normalizeManifestCompatibilityMetadata,
  parseSemver as sharedParseSemver,
  satisfiesSemverRange as sharedSatisfiesSemverRange,
  type DynamicRuntimeCapabilitiesInput,
  type ModCapabilityEvaluationResult,
  type ModCompatibilityCheckOptions,
  type ModCompatibilityLevel,
  type ModCompatibilityMetadataInput,
  type ModCompatibilityReasonCode,
  type ModCompatibilityResult,
  type NormalizedManifestCompatibilityMetadata,
  type RuntimeCapability,
} from '../../../shared/modCompatibility';

export interface SemverVersion {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
}

export function parseSemver(input: string): SemverVersion | null {
  const parsed = sharedParseSemver(input);
  if (!parsed) return null;
  return {
    major: parsed.major,
    minor: parsed.minor,
    patch: parsed.patch,
    prerelease: parsed.preRelease,
  };
}

export function compareSemver(a: SemverVersion | string, b: SemverVersion | string): number {
  const toStr = (v: SemverVersion | string): string => {
    if (typeof v === 'string') return v;
    return `${v.major}.${v.minor}.${v.patch}${v.prerelease ? `-${v.prerelease}` : ''}`;
  };
  return compareSemverStrings(toStr(a), toStr(b));
}

export function satisfiesSemverRange(versionStr: string, rangeExpr: string): boolean {
  return sharedSatisfiesSemverRange(versionStr, rangeExpr);
}

export function isValidSemverRangeSyntax(rangeExpr: string): boolean {
  return sharedIsValidSemverRangeSyntax(rangeExpr);
}

export {
  MOD_API_VERSION,
  SHARED_MOD_API_VERSION,
  RUNTIME_CAPABILITIES,
  RUNTIME_CAPABILITY_SET,
  SUPPORTED_MOD_SCHEMA_VERSIONS,
  buildDynamicRuntimeCapabilities,
  compareSemverStrings,
  evaluateModCapabilities,
  isBareSemverVersion,
  isModCompatible,
  normalizeBareSemverString,
  normalizeCapabilityName,
  normalizeManifestCompatibilityMetadata,
  type DynamicRuntimeCapabilitiesInput,
  type ModCapabilityEvaluationResult,
  type ModCompatibilityCheckOptions,
  type ModCompatibilityLevel,
  type ModCompatibilityMetadataInput,
  type ModCompatibilityReasonCode,
  type ModCompatibilityResult,
  type NormalizedManifestCompatibilityMetadata,
  type RuntimeCapability,
};
