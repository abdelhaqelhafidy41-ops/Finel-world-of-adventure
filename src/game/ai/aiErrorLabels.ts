import type { UiStrings } from '../i18n/translations';
import type { AIErrorCode } from './aiTypes';

export function getLocalizedAIErrorLabel(
  code: AIErrorCode | undefined,
  t: UiStrings,
): string {
  switch (code) {
    case 'missing_key':
      return t.aiErrorMissingKey;
    case 'invalid_key':
      return t.aiErrorInvalidKey;
    case 'quota_exceeded':
      return t.aiErrorQuotaExceeded;
    case 'rate_limited':
      return t.aiErrorRateLimited;
    case 'model_not_found':
      return t.aiErrorModelNotFound;
    case 'invalid_endpoint':
      return t.aiErrorInvalidEndpoint;
    case 'cors_blocked':
      return t.aiErrorCorsBlocked;
    case 'network_offline':
      return t.aiErrorNetworkOffline;
    case 'timeout':
      return t.aiErrorTimeout;
    case 'malformed_response':
      return t.aiErrorMalformedResponse;
    case 'disabled':
      return t.aiStatusDisabled;
    case 'aborted':
      return t.aiCancelBtn;
    case 'provider_error':
    default:
      return t.aiErrorProviderGeneric;
  }
}
