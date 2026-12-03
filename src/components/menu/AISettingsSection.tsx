import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wifi,
  XCircle,
} from 'lucide-react';
import type { Language, UiStrings } from '../../game/i18n/translations';
import {
  AI_PROVIDER_CATALOG,
  doesModelSupportTemperature,
  getAISettingsManager,
  normalizeCustomEndpointUrl,
  normalizeHttpsUrl,
  OFFICIAL_KEY_URLS,
} from '../../game/ai/AISettingsManager';
import {
  GeminiServerAIProvider,
  getSharedAIService,
} from '../../game/ai/AIService';
import {
  getSecureCredentialStorage,
} from '../../game/ai/SecureCredentialStorage';
import { getLocalizedAIErrorLabel } from '../../game/ai/aiErrorLabels';
import type {
  AIMaxLengthPreset,
  AIModelOption,
  AIProviderId,
  AISettings,
  CredentialStoreStatus,
} from '../../game/ai/aiTypes';
import {
  detectRuntimePlatform,
  openSafeExternalUrl,
} from '../../utils/platformExit';

interface AISettingsSectionProps {
  lang: Language;
  t: UiStrings;
}

const PROVIDER_ORDER: AIProviderId[] = ['gemini', 'openai', 'anthropic', 'custom'];

export const AISettingsSection: React.FC<AISettingsSectionProps> = ({
  lang,
  t,
}) => {
  const settingsManager = getAISettingsManager();
  const credentialStorage = getSecureCredentialStorage();
  const aiService = getSharedAIService();
  const runtimePlatform = detectRuntimePlatform();

  const [aiSettings, setAiSettings] = useState<AISettings>(() =>
    settingsManager.getSettings(),
  );
  const [credStatus, setCredStatus] = useState<CredentialStoreStatus | null>(
    () => credentialStorage.getCachedStatus(),
  );

  // Draft key input exists only while editing; cleared immediately upon save
  const [draftApiKey, setDraftApiKey] = useState('');
  const [showDraftKey, setShowDraftKey] = useState(false);
  const [isReplacingKey, setIsReplacingKey] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyFeedback, setKeyFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Local editing text buffers for custom URLs & model ID
  const [customEndpointInput, setCustomEndpointInput] = useState(
    () => settingsManager.getSettings().customEndpoint,
  );
  const [customKeyUrlInput, setCustomKeyUrlInput] = useState(
    () => settingsManager.getSettings().customKeyUrl,
  );
  const [modelInput, setModelInput] = useState(() =>
    settingsManager.getActiveModel(),
  );

  // Model list retrieval
  const [fetchedModelsByProvider, setFetchedModelsByProvider] = useState<
    Partial<Record<AIProviderId, AIModelOption[]>>
  >({});
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelsFeedback, setModelsFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Connection test
  const [testingConn, setTestingConn] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  // History & preference action feedback
  const [prefsNotice, setPrefsNotice] = useState<string | null>(null);
  const [geminiServerStatus, setGeminiServerStatus] = useState<
    'checking' | 'available' | 'unavailable'
  >('checking');

  const activeOpAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let mounted = true;
    const unsubSettings = settingsManager.subscribe((next) => {
      if (!mounted) return;
      setAiSettings(next);
      setModelInput(settingsManager.getActiveModel(next));
    });
    const unsubCreds = credentialStorage.subscribe((status) => {
      if (!mounted) return;
      setCredStatus(status);
    });

    void credentialStorage.getStatus().then((status) => {
      if (mounted) setCredStatus(status);
    });

    void aiService.checkAvailability(true).then((avail) => {
      if (!mounted) return;
      if (aiService.getActiveProviderId() === 'gemini') {
        setGeminiServerStatus(avail === 'available' ? 'available' : 'unavailable');
      }
    });
    if (aiService.getActiveProviderId() !== 'gemini') {
      void new GeminiServerAIProvider().checkStatus().then((res) => {
        if (mounted) {
          setGeminiServerStatus(res.available ? 'available' : 'unavailable');
        }
      });
    }

    return () => {
      mounted = false;
      unsubSettings();
      unsubCreds();
      activeOpAbortRef.current?.abort();
      activeOpAbortRef.current = null;
    };
  }, [aiService, credentialStorage, settingsManager]);

  const activeProvider = aiSettings.provider;
  const providerCaps = AI_PROVIDER_CATALOG[activeProvider];
  const providerCred = credStatus?.providers[activeProvider];
  const isKeyConfigured = Boolean(providerCred?.configured);
  const activeModel = aiSettings.modelsByProvider[activeProvider] ?? '';
  const tempSupported = doesModelSupportTemperature(activeProvider, activeModel);

  const availableModels: AIModelOption[] =
    fetchedModelsByProvider[activeProvider] ?? providerCaps.knownModels;

  const keyManagementUrl =
    activeProvider === 'custom'
      ? normalizeHttpsUrl(customKeyUrlInput || aiSettings.customKeyUrl)
      : OFFICIAL_KEY_URLS[activeProvider];

  const storageBadgeLabel =
    runtimePlatform === 'android' || credStatus?.storageKind === 'android_keystore'
      ? t.aiKeyStorageAndroid
      : runtimePlatform === 'electron' || credStatus?.storageKind === 'windows_dpapi'
        ? t.aiKeyStorageWindows
        : t.aiKeyStorageWeb;

  const cancelOngoingAsyncOp = () => {
    activeOpAbortRef.current?.abort();
    activeOpAbortRef.current = null;
  };

  const handleSelectProvider = (providerId: AIProviderId) => {
    cancelOngoingAsyncOp();
    setDraftApiKey('');
    setShowDraftKey(false);
    setIsReplacingKey(false);
    setKeyFeedback(null);
    setModelsFeedback(null);
    setTestFeedback(null);
    const updated = settingsManager.updateSettings({ provider: providerId });
    setModelInput(settingsManager.getActiveModel(updated));
    if (providerId === 'gemini') {
      setGeminiServerStatus('checking');
      void aiService.checkAvailability(true).then((avail) => {
        setGeminiServerStatus(avail === 'available' ? 'available' : 'unavailable');
      });
    }
  };

  const handleSaveKey = async () => {
    const trimmed = draftApiKey.trim();
    if (!trimmed) {
      setKeyFeedback({ kind: 'err', text: t.aiKeyEmptyError });
      return;
    }
    setKeyBusy(true);
    setKeyFeedback(null);
    try {
      const res = await credentialStorage.saveApiKey(activeProvider, trimmed);
      setCredStatus(res.status);
      if (res.ok) {
        // Clear plaintext key immediately from UI state after saving
        setDraftApiKey('');
        setShowDraftKey(false);
        setIsReplacingKey(false);
        setKeyFeedback({ kind: 'ok', text: t.aiKeySavedNotice });
        setTestFeedback(null);
      } else {
        setKeyFeedback({
          kind: 'err',
          text: res.error === 'EMPTY_KEY' ? t.aiKeyEmptyError : t.aiErrorProviderGeneric,
        });
      }
    } finally {
      setKeyBusy(false);
    }
  };

  const handleDeleteKey = async () => {
    setKeyBusy(true);
    setKeyFeedback(null);
    setTestFeedback(null);
    try {
      const status = await credentialStorage.deleteApiKey(activeProvider);
      setCredStatus(status);
      setDraftApiKey('');
      setShowDraftKey(false);
      setIsReplacingKey(false);
      setKeyFeedback({ kind: 'ok', text: t.aiKeyDeletedNotice });
    } finally {
      setKeyBusy(false);
    }
  };

  const handleCommitModel = (nextModel: string) => {
    const clean = nextModel.trim();
    setModelInput(nextModel);
    settingsManager.updateSettings({
      modelsByProvider: {
        ...aiSettings.modelsByProvider,
        [activeProvider]: clean,
      },
    });
  };

  const handleCustomEndpointChange = (raw: string) => {
    setCustomEndpointInput(raw);
    const check = normalizeCustomEndpointUrl(raw);
    if (check.valid || raw.trim() === '') {
      settingsManager.updateSettings({
        customEndpoint: check.valid ? check.normalized : '',
      });
    }
  };

  const handleCustomKeyUrlChange = (raw: string) => {
    setCustomKeyUrlInput(raw);
    const safe = normalizeHttpsUrl(raw);
    if (safe || raw.trim() === '') {
      settingsManager.updateSettings({ customKeyUrl: safe });
    }
  };

  const handleFetchModels = async () => {
    cancelOngoingAsyncOp();
    const controller = new AbortController();
    activeOpAbortRef.current = controller;
    setFetchingModels(true);
    setModelsFeedback(null);
    try {
      const res = await aiService.fetchProviderModels(undefined, controller.signal);
      if (controller.signal.aborted) return;
      if (res.ok) {
        setFetchedModelsByProvider((prev) => ({
          ...prev,
          [activeProvider]: res.models,
        }));
        setModelsFeedback({
          kind: 'ok',
          text: t.aiModelsLoadedNotice(res.models.length),
        });
      } else {
        setModelsFeedback({
          kind: 'err',
          text: getLocalizedAIErrorLabel(res.errorCode, t),
        });
      }
    } finally {
      if (activeOpAbortRef.current === controller) {
        activeOpAbortRef.current = null;
      }
      setFetchingModels(false);
    }
  };

  const handleTestConnection = async () => {
    cancelOngoingAsyncOp();
    const controller = new AbortController();
    activeOpAbortRef.current = controller;
    setTestingConn(true);
    setTestFeedback(null);
    try {
      const res = await aiService.testProviderConnection(
        undefined,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (res.ok) {
        if (activeProvider === 'gemini') {
          setGeminiServerStatus('available');
        }
        setTestFeedback({
          kind: 'ok',
          text: t.aiTestSuccessNotice(res.model || activeModel, res.latencyMs ?? 0),
        });
      } else {
        if (activeProvider === 'gemini' && res.errorCode === 'missing_key') {
          setGeminiServerStatus('unavailable');
        }
        const baseErr = getLocalizedAIErrorLabel(res.errorCode, t);
        setTestFeedback({
          kind: 'err',
          text: res.message ? `${baseErr} (${res.message})` : baseErr,
        });
      }
    } finally {
      if (activeOpAbortRef.current === controller) {
        activeOpAbortRef.current = null;
      }
      setTestingConn(false);
    }
  };

  const handleClearAllHistories = () => {
    aiService.resetAllMemory();
    setPrefsNotice(t.aiAllHistoriesClearedNotice);
    window.setTimeout(() => setPrefsNotice(null), 2600);
  };

  const handleResetAiPreferences = () => {
    const reset = settingsManager.resetPreferencesKeepKeys();
    setCustomEndpointInput(reset.customEndpoint);
    setCustomKeyUrlInput(reset.customKeyUrl);
    setModelInput(settingsManager.getActiveModel(reset));
    setTestFeedback(null);
    setModelsFeedback(null);
    setPrefsNotice(t.aiPrefsResetNotice);
    window.setTimeout(() => setPrefsNotice(null), 2600);
  };

  const endpointValidState =
    activeProvider !== 'custom' ||
    customEndpointInput.trim() === '' ||
    normalizeCustomEndpointUrl(customEndpointInput).valid;

  return (
    <div className="space-y-4" data-testid="settings-panel-ai">
      {/* Header & Overview */}
      <div className="p-3.5 rounded-xl bg-[#0c1712] border border-white/10 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-display font-bold text-[#f2f6ef]">
              <Sparkles className="w-4 h-4 text-[#e5a93c] shrink-0" />
              <span>{t.aiSettingsTitle}</span>
            </div>
            <p className="text-xs text-[#9cb2a0] mt-1 leading-relaxed">
              {t.aiSettingsSubtitle}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-[#16271e] border border-[#2d4a3a] text-[11px] text-[#9ee8ae] inline-flex items-center gap-1.5 shrink-0">
            <Wifi className="w-3 h-3" />
            <span>{t.aiOfflineFallbackBadge}</span>
          </span>
        </div>

        {/* Master Enable/Disable Toggle */}
        <label className="min-h-[44px] px-3 py-2 rounded-xl bg-[#122019] border border-white/10 flex items-center justify-between gap-3 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-[#e9f0e7]">
              {t.aiEnableSectionLabel}
            </div>
            <div className="text-[11px] text-[#95ab99] leading-snug">
              {t.aiEnableSectionDesc}
            </div>
          </div>
          <input
            type="checkbox"
            data-testid="ai-settings-enable-toggle"
            checked={aiSettings.enabled}
            onChange={(e) =>
              settingsManager.updateSettings({ enabled: e.target.checked })
            }
            className="w-5 h-5 accent-[#e5a93c] rounded cursor-pointer shrink-0"
          />
        </label>

        {/* Privacy & Billing Disclaimer */}
        <div className="px-3 py-2 rounded-lg bg-[#14221a] border border-[#283f31] text-[11px] text-[#b4c8b6] leading-relaxed flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-[#7fe094] shrink-0 mt-0.5" />
          <span>{t.aiByokDisclaimer}</span>
        </div>
      </div>

      {/* Provider Selector */}
      <div className="p-3.5 rounded-xl bg-[#0c1712] border border-white/10 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#e5a93c]">
          <Bot className="w-3.5 h-3.5" />
          <span>{t.aiProviderLabel}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {PROVIDER_ORDER.map((pid) => {
            const caps = AI_PROVIDER_CATALOG[pid];
            const active = activeProvider === pid;
            const hasKey =
              pid === 'gemini'
                ? geminiServerStatus === 'available'
                : Boolean(credStatus?.providers[pid]?.configured);
            return (
              <button
                key={pid}
                type="button"
                data-testid={`ai-provider-btn-${pid}`}
                onClick={() => handleSelectProvider(pid)}
                className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-start flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#21382b] border-[#e5a93c] text-white'
                    : 'bg-[#121f18] hover:bg-[#192b22] border-white/10 text-[#c7d6c8]'
                }`}
              >
                <span className="text-xs sm:text-sm font-semibold truncate">
                  {lang === 'ar' ? caps.nameAr : caps.nameEn}
                </span>
                {hasKey && (
                  <span className="px-1.5 py-0.5 rounded bg-[#183825] border border-[#2f6b47] text-[10px] font-mono-num text-[#9ee8ae] shrink-0">
                    {pid === 'gemini'
                      ? t.aiGeminiServerBadge
                      : credStatus?.providers[pid]?.maskedHint || '••••'}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Custom Endpoint Inputs */}
        {activeProvider === 'custom' && (
          <div className="pt-2 border-t border-white/10 space-y-2.5">
            <div>
              <label
                htmlFor="ai-custom-endpoint"
                className="block text-xs font-medium text-[#dce5d8] mb-1"
              >
                {t.aiProviderCustomEndpointLabel}
              </label>
              <input
                id="ai-custom-endpoint"
                type="url"
                dir="ltr"
                value={customEndpointInput}
                onChange={(e) => handleCustomEndpointChange(e.target.value)}
                placeholder={t.aiProviderCustomEndpointPlaceholder}
                data-testid="ai-custom-endpoint-input"
                className={`w-full min-h-[40px] px-3 rounded-xl bg-[#08100c] border text-xs sm:text-sm text-[#f2f6ef] focus:outline-none ${
                  endpointValidState
                    ? 'border-[#2d4638] focus:border-[#e5a93c]'
                    : 'border-[#c45c5c] focus:border-[#e57373]'
                }`}
              />
              <p className="text-[11px] text-[#8ea493] mt-1">
                {t.aiProviderCustomEndpointHint}
              </p>
            </div>

            <div>
              <label
                htmlFor="ai-custom-key-url"
                className="block text-xs font-medium text-[#dce5d8] mb-1"
              >
                {t.aiProviderCustomKeyUrlLabel}
              </label>
              <input
                id="ai-custom-key-url"
                type="url"
                dir="ltr"
                value={customKeyUrlInput}
                onChange={(e) => handleCustomKeyUrlChange(e.target.value)}
                placeholder={t.aiProviderCustomKeyUrlPlaceholder}
                data-testid="ai-custom-key-url-input"
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#08100c] border border-[#2d4638] focus:border-[#e5a93c] focus:outline-none text-xs sm:text-sm text-[#f2f6ef]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Server-Side Gemini Connection OR BYOK API Key Security & Storage */}
      {activeProvider === 'gemini' ? (
        <div
          data-testid="ai-gemini-server-card"
          className="p-3.5 rounded-xl bg-[#0c1712] border border-white/10 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#e5a93c]">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{t.aiGeminiServerSectionTitle}</span>
            </div>
            <span className="px-2 py-0.5 rounded bg-[#13221a] border border-white/10 text-[11px] text-[#c9dacb]">
              {t.aiGeminiServerBadge}
            </span>
          </div>

          <div
            className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
              geminiServerStatus === 'available'
                ? 'bg-[#112018] border-[#2b4d3a] text-[#e6f2e8]'
                : 'bg-[#18221b] border-[#384a3c] text-[#d5dfd4]'
            }`}
          >
            {geminiServerStatus === 'checking' ? (
              <Loader2 className="w-4 h-4 text-[#e5a93c] animate-spin shrink-0 mt-0.5" />
            ) : geminiServerStatus === 'available' ? (
              <CheckCircle2 className="w-4 h-4 text-[#7fe094] shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-[#e5a93c] shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-medium">
                {geminiServerStatus === 'available'
                  ? t.aiGeminiServerReadyDesc
                  : t.aiGeminiServerUnavailableDesc}
              </div>
              <div className="text-[11px] text-[#9eb4a2]">{t.aiGeminiServerHint}</div>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-3.5 rounded-xl bg-[#0c1712] border border-white/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#e5a93c]">
              <KeyRound className="w-3.5 h-3.5" />
              <span>{t.aiKeySectionTitle}</span>
            </div>

            {keyManagementUrl && (
              <button
                type="button"
                onClick={() => void openSafeExternalUrl(keyManagementUrl)}
                data-testid="ai-open-key-url-btn"
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#172920] hover:bg-[#20382c] border border-[#355a45] text-xs font-medium text-[#b9ecc3] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{t.aiOpenKeyUrlBtn}</span>
              </button>
            )}
          </div>

          {/* Platform Storage Info Badge */}
          <div className="text-[11px] text-[#9eb4a2] flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-[#13221a] border border-white/10 text-[#c9dacb]">
              {storageBadgeLabel}
            </span>
            <span className="text-[#879c8b]">{t.aiKeyNeverShownHint}</span>
          </div>

          {runtimePlatform === 'web' && (
            <div className="px-3 py-2 rounded-lg bg-[#231f14] border border-[#5d4b24] text-[11px] text-[#ecd08b] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#e5a93c]" />
              <span>{t.aiWebKeyCaveat}</span>
            </div>
          )}

          {/* Saved Key Masked State */}
          {isKeyConfigured && !isReplacingKey ? (
            <div
              data-testid="ai-key-configured-card"
              className="p-3 rounded-xl bg-[#112018] border border-[#2b4d3a] flex flex-wrap items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-[#7fe094] shrink-0" />
                <span
                  className="text-xs sm:text-sm font-medium text-[#e6f2e8] font-mono-num"
                  dir="ltr"
                >
                  {t.aiKeyConfiguredLabel(providerCred?.maskedHint || '••••')}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsReplacingKey(true);
                    setDraftApiKey('');
                    setShowDraftKey(false);
                    setKeyFeedback(null);
                  }}
                  data-testid="ai-key-replace-btn"
                  className="min-h-[36px] px-3 py-1 rounded-lg bg-[#1a2f24] hover:bg-[#233e30] border border-white/15 text-xs font-semibold text-[#e6eee4] cursor-pointer"
                >
                  {t.aiKeyReplaceBtn}
                </button>
                <button
                  type="button"
                  disabled={keyBusy}
                  onClick={() => void handleDeleteKey()}
                  data-testid="ai-key-delete-btn"
                  className="min-h-[36px] px-3 py-1 rounded-lg bg-[#321b1c] hover:bg-[#442325] border border-[#6e3336] text-xs font-semibold text-[#f3a4a0] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.aiKeyDeleteBtn}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {!isKeyConfigured && (
                <div className="text-xs text-[#9cb0a0]">
                  {t.aiKeyNotConfiguredLabel}
                </div>
              )}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1 min-w-0">
                  <input
                    type={showDraftKey ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="off"
                    spellCheck={false}
                    value={draftApiKey}
                    onChange={(e) => setDraftApiKey(e.target.value)}
                    placeholder={
                      isReplacingKey
                        ? t.aiKeyReplacePlaceholder
                        : t.aiKeyInputPlaceholder
                    }
                    data-testid="ai-key-input"
                    className="w-full min-h-[42px] ps-3 pe-20 rounded-xl bg-[#08100c] border border-[#2d4638] focus:border-[#e5a93c] focus:outline-none text-xs sm:text-sm text-[#f2f6ef] font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDraftKey((prev) => !prev)}
                    data-testid="ai-key-toggle-visibility"
                    aria-label={showDraftKey ? t.aiKeyHideLabel : t.aiKeyShowLabel}
                    className="absolute inset-y-1.5 end-1.5 px-2.5 rounded-lg bg-[#16261d] hover:bg-[#20362a] border border-white/10 text-[11px] text-[#cfe0ce] inline-flex items-center gap-1 cursor-pointer"
                  >
                    {showDraftKey ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                    <span>{showDraftKey ? t.aiKeyHideLabel : t.aiKeyShowLabel}</span>
                  </button>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={keyBusy}
                    onClick={() => void handleSaveKey()}
                    data-testid="ai-key-save-btn"
                    className="min-h-[42px] px-4 rounded-xl bg-[#e5a93c] hover:bg-[#eeb750] text-[#111914] font-display font-bold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
                  >
                    {t.aiKeySaveBtn}
                  </button>
                  {isReplacingKey && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsReplacingKey(false);
                        setDraftApiKey('');
                        setShowDraftKey(false);
                      }}
                      className="min-h-[42px] px-3 rounded-xl bg-[#182920] border border-white/10 text-xs text-[#c7d7c8] cursor-pointer"
                    >
                      {t.cancelBtn}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {keyFeedback && (
            <div
              data-testid="ai-key-feedback"
              className={`text-xs flex items-center gap-1.5 ${
                keyFeedback.kind === 'ok' ? 'text-[#8ce79f]' : 'text-[#f39e96]'
              }`}
            >
              {keyFeedback.kind === 'ok' ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <XCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{keyFeedback.text}</span>
            </div>
          )}
        </div>
      )}

      {/* Model Selection & Connection Verification */}
      <div className="p-3.5 rounded-xl bg-[#0c1712] border border-white/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#e5a93c]">
            {t.aiModelLabel}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {providerCaps.supportsModelListing && (
              <button
                type="button"
                disabled={fetchingModels}
                onClick={() => void handleFetchModels()}
                data-testid="ai-fetch-models-btn"
                className="min-h-[36px] px-3 py-1 rounded-lg bg-[#16271e] hover:bg-[#1f362a] border border-[#315441] text-xs font-medium text-[#d4e7d6] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {fetchingModels ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>
                  {fetchingModels ? t.aiFetchingModelsLabel : t.aiFetchModelsBtn}
                </span>
              </button>
            )}
            <button
              type="button"
              disabled={testingConn}
              onClick={() => void handleTestConnection()}
              data-testid="ai-test-connection-btn"
              className="min-h-[36px] px-3.5 py-1 rounded-lg bg-[#e5a93c] hover:bg-[#eeb750] text-[#111914] font-display font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {testingConn ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wifi className="w-3.5 h-3.5" />
              )}
              <span>
                {testingConn ? t.aiTestingConnectionLabel : t.aiTestConnectionBtn}
              </span>
            </button>
          </div>
        </div>

        {/* Known/Fetched Model Dropdown */}
        {availableModels.length > 0 && (
          <select
            value={
              availableModels.some((m) => m.id === activeModel) ? activeModel : ''
            }
            onChange={(e) => {
              if (e.target.value) handleCommitModel(e.target.value);
            }}
            data-testid="ai-model-select"
            dir="ltr"
            className="w-full min-h-[42px] px-3 rounded-xl bg-[#08100c] border border-[#2d4638] focus:border-[#e5a93c] focus:outline-none text-xs sm:text-sm text-[#f2f6ef]"
          >
            <option value="">
              {modelInput ? modelInput : t.aiManualModelPlaceholder}
            </option>
            {availableModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        )}

        {/* Exact / Manual Model Entry */}
        <div>
          <label
            htmlFor="ai-manual-model"
            className="block text-[11px] font-medium text-[#9fb5a3] mb-1"
          >
            {t.aiManualModelLabel}
          </label>
          <input
            id="ai-manual-model"
            type="text"
            dir="ltr"
            value={modelInput}
            onChange={(e) => handleCommitModel(e.target.value)}
            placeholder={t.aiManualModelPlaceholder}
            data-testid="ai-manual-model-input"
            className="w-full min-h-[40px] px-3 rounded-xl bg-[#08100c] border border-[#2d4638] focus:border-[#e5a93c] focus:outline-none text-xs sm:text-sm text-[#f2f6ef] font-mono"
          />
        </div>

        {modelsFeedback && (
          <div
            data-testid="ai-models-feedback"
            className={`text-xs flex items-center gap-1.5 ${
              modelsFeedback.kind === 'ok' ? 'text-[#8ce79f]' : 'text-[#f39e96]'
            }`}
          >
            {modelsFeedback.kind === 'ok' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <XCircle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{modelsFeedback.text}</span>
          </div>
        )}

        {testFeedback && (
          <div
            data-testid="ai-test-feedback"
            className={`p-2.5 rounded-xl border text-xs flex items-center gap-2 ${
              testFeedback.kind === 'ok'
                ? 'bg-[#12261a] border-[#2e6644] text-[#8ce79f]'
                : 'bg-[#2a1717] border-[#693234] text-[#f3a4a0]'
            }`}
          >
            {testFeedback.kind === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{testFeedback.text}</span>
          </div>
        )}
      </div>

      {/* Conversation Preferences */}
      <div className="p-3.5 rounded-xl bg-[#0c1712] border border-white/10 space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#e5a93c]">
          {t.aiPreferencesTitle}
        </div>

        {/* Language */}
        <div>
          <div className="text-xs font-semibold text-[#e6eee4] mb-1.5">
            {t.aiResponseLanguageLabel}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'auto', label: t.aiLangAuto },
                { id: 'en', label: t.aiLangEnglish },
                { id: 'ar', label: t.aiLangArabic },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`ai-lang-${opt.id}`}
                onClick={() =>
                  settingsManager.updateSettings({ responseLanguage: opt.id })
                }
                className={`min-h-[38px] px-2 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                  aiSettings.responseLanguage === opt.id
                    ? 'bg-[#21382b] border-[#e5a93c] text-white'
                    : 'bg-[#121f18] border-white/10 text-[#b7c8b8] hover:bg-[#192b22]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Max Reply Length */}
        <div>
          <div className="text-xs font-semibold text-[#e6eee4] mb-1.5">
            {t.aiMaxLengthLabel}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'short', label: t.aiLengthShort },
                { id: 'medium', label: t.aiLengthMedium },
                { id: 'detailed', label: t.aiLengthDetailed },
              ] as Array<{ id: AIMaxLengthPreset; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`ai-length-${opt.id}`}
                onClick={() =>
                  settingsManager.updateSettings({ maxResponseLength: opt.id })
                }
                className={`min-h-[38px] px-2 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                  aiSettings.maxResponseLength === opt.id
                    ? 'bg-[#21382b] border-[#e5a93c] text-white'
                    : 'bg-[#121f18] border-white/10 text-[#b7c8b8] hover:bg-[#192b22]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Temperature (only editable if supported by selected model) */}
        <div className="p-3 rounded-xl bg-[#121f18] border border-white/10">
          <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-[#e4ece1] mb-1.5">
            <label htmlFor="ai-temp-slider">{t.aiTemperatureLabel}</label>
            <span className="font-mono-num text-[#e5a93c]" dir="ltr">
              {tempSupported ? aiSettings.temperature.toFixed(1) : 'Auto'}
            </span>
          </div>
          {tempSupported ? (
            <input
              id="ai-temp-slider"
              type="range"
              min={0}
              max={1.2}
              step={0.1}
              value={aiSettings.temperature}
              onChange={(e) =>
                settingsManager.updateSettings({
                  temperature: parseFloat(e.target.value),
                })
              }
              className="w-full h-7 accent-[#e5a93c] cursor-pointer"
            />
          ) : (
            <p className="text-[11px] text-[#95ab99]">
              {t.aiTemperatureUnsupportedNote}
            </p>
          )}
        </div>

        {/* Timeout */}
        <div className="p-3 rounded-xl bg-[#121f18] border border-white/10">
          <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-[#e4ece1] mb-1.5">
            <label htmlFor="ai-timeout-slider">{t.aiTimeoutLabel}</label>
            <span className="font-mono-num text-[#e5a93c]" dir="ltr">
              {Math.round(aiSettings.timeoutMs / 1000)}s
            </span>
          </div>
          <input
            id="ai-timeout-slider"
            type="range"
            min={5000}
            max={30000}
            step={1000}
            value={aiSettings.timeoutMs}
            onChange={(e) =>
              settingsManager.updateSettings({
                timeoutMs: parseInt(e.target.value, 10),
              })
            }
            className="w-full h-7 accent-[#e5a93c] cursor-pointer"
          />
        </div>

        {/* Conversation History Toggle & Limit */}
        <label className="min-h-[44px] px-3 py-2 rounded-xl bg-[#121f18] border border-white/10 flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-xs sm:text-sm font-medium text-[#e4ece1]">
            {t.aiHistoryEnabledLabel}
          </span>
          <input
            type="checkbox"
            checked={aiSettings.historyEnabled}
            onChange={(e) =>
              settingsManager.updateSettings({
                historyEnabled: e.target.checked,
              })
            }
            className="w-5 h-5 accent-[#e5a93c] rounded cursor-pointer shrink-0"
          />
        </label>

        {aiSettings.historyEnabled && (
          <div className="p-3 rounded-xl bg-[#121f18] border border-white/10">
            <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-[#e4ece1] mb-1.5">
              <label htmlFor="ai-history-turns-slider">
                {t.aiMaxHistoryTurnsLabel}
              </label>
              <span className="font-mono-num text-[#e5a93c]" dir="ltr">
                {aiSettings.maxHistoryTurns}
              </span>
            </div>
            <input
              id="ai-history-turns-slider"
              type="range"
              min={4}
              max={30}
              step={2}
              value={aiSettings.maxHistoryTurns}
              onChange={(e) =>
                settingsManager.updateSettings({
                  maxHistoryTurns: parseInt(e.target.value, 10),
                })
              }
              className="w-full h-7 accent-[#e5a93c] cursor-pointer"
            />
          </div>
        )}

        {/* Optional Web Host Proxy Fallback (Web browser builds only) */}
        {runtimePlatform === 'web' && (
          <label className="min-h-[44px] px-3 py-2 rounded-xl bg-[#121f18] border border-white/10 flex items-center justify-between gap-3 cursor-pointer">
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-medium text-[#e4ece1]">
                {t.aiServerProxyLabel}
              </div>
              <div className="text-[11px] text-[#95ab99]">
                {t.aiServerProxyHint}
              </div>
            </div>
            <input
              type="checkbox"
              checked={aiSettings.useServerProxyWhenAvailable}
              onChange={(e) =>
                settingsManager.updateSettings({
                  useServerProxyWhenAvailable: e.target.checked,
                })
              }
              className="w-5 h-5 accent-[#e5a93c] rounded cursor-pointer shrink-0"
            />
          </label>
        )}

        {/* Clear Histories & Reset AI Preferences */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleClearAllHistories}
            data-testid="ai-clear-all-histories-btn"
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#271b1c] hover:bg-[#382325] border border-[#5f3437] text-xs font-semibold text-[#f2b3ae] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t.aiClearAllHistoriesBtn}</span>
          </button>
          <button
            type="button"
            onClick={handleResetAiPreferences}
            data-testid="ai-reset-prefs-btn"
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#17271f] hover:bg-[#20362b] border border-white/15 text-xs font-medium text-[#dce5d8] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t.aiResetPrefsBtn}</span>
          </button>
        </div>

        {prefsNotice && (
          <div className="text-xs text-[#8ce79f] flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{prefsNotice}</span>
          </div>
        )}
      </div>
    </div>
  );
};
