import { AUDIO_CUE_REGISTRY } from '../audio/AudioRegistry';
import { AudioManager } from '../audio/AudioManager';
import { BUILDING_BLUEPRINTS } from '../building/buildingCatalog';
import { setExternalBlueprintProvider } from '../building/buildingCatalog';
import { WeaponRegistry } from '../combat/weapons/WeaponRegistry';
import { CraftingManager } from '../inventory/CraftingManager';
import { ItemManager } from '../inventory/ItemManager';
import rawItems from '../inventory/items.json';
import rawRecipes from '../inventory/recipes.json';
import rawQuests from '../quest/quests.json';
import { SIDE_QUESTS } from '../sidequest/sideQuestData';
import { STORY_QUESTS } from '../story/storyCampaign';
import type { ModAssetReadResult } from '../../utils/platformExit';
import {
  DefaultModContentStore,
  type ModContentRegistryMap,
} from './handlers/defaultModHandlers';
import { ModAssetResolver } from './ModAssetResolver';
import { ModContentRegistry } from './ModContentRegistry';
import { CORE_PROTECTED_IDS } from './ModNamespaceRegistry';
import { ModStorageAdapter } from './ModStorageAdapter';
import { validateDiscoveredMods } from './ModValidator';
import {
  captureWorldModMetadata,
  evaluateMultiplayerModCompatibility,
  evaluateSaveModCompatibility,
  inspectWorldSaveMods,
} from './ModWorldCompatibility';
import type { SaveGameData } from '../save/saveTypes';
import {
  MINIMUM_SUPPORTED_GAME_VERSION,
  MOD_API_VERSION,
  MOD_CONTENT_SCHEMA_VERSION,
  getCurrentGameVersion,
  type ModCompatibilityEvaluation,
  type ModContentHandler,
  type ModContentType,
  type ModInstallProgress,
  type ModLifecycleState,
  type ModLogEntry,
  type ModLogLevel,
  type ModRecord,
  type ModsSnapshot,
  type ModStateConfig,
  type ModStructuredError,
  type WorldModInspectionResult,
  type WorldModMetadataSnapshot,
  type WorldModSelectionEntry,
} from './modTypes';
import type {
  ModEventCrossReferenceResolvers,
  ModEventDefinition,
  ModEventDiagnosticEntry,
} from './ModEventConfig';
import type { ModSpawnDefinition, ModSpawnDiagnosticEntry } from './ModSpawnConfig';
import { buildDynamicRuntimeCapabilities } from './modSemver';
import {
  clearExternalModelCache,
  setExternalModAnimationProvider,
  setExternalModMaterialProvider,
  setExternalModModelAssetProvider,
  setExternalModTextureUrlProvider,
  setExternalWoa3dAssetLogger,
  setExternalWoa3dModelProvider,
} from './Woa3dModelBuilder';
import { setExternalModLootProvider } from './modLootRoller';
import { resolveModCrossReference } from './ModNamespaceRegistry';
import { normalizeModAssetPath } from './ModAssetResolver';

const CORE_ITEM_IDS = new Set<string>(
  Array.isArray(rawItems)
    ? rawItems
        .map((r) => (r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string' ? (r as { id: string }).id : ''))
        .filter((id) => id.length > 0)
    : [],
);
const CORE_RECIPE_IDS = new Set<string>(
  Array.isArray(rawRecipes)
    ? rawRecipes
        .map((r) => (r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string' ? (r as { id: string }).id : ''))
        .filter((id) => id.length > 0)
    : [],
);
const CORE_QUEST_IDS = new Set<string>([
  ...(Array.isArray(rawQuests)
    ? rawQuests
        .map((r) => (r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string' ? (r as { id: string }).id : ''))
        .filter((id) => id.length > 0)
    : []),
  ...STORY_QUESTS.map((q) => q.questId),
  ...SIDE_QUESTS.map((q) => q.sideQuestId),
]);
const CORE_BLUEPRINT_IDS = new Set<string>(BUILDING_BLUEPRINTS.map((bp) => bp.id));

const MAX_LOG_ENTRIES = 120;

export class ModManager {
  private static instance: ModManager | null = null;

  public readonly registry = new ModContentRegistry();
  private readonly contentStore = new DefaultModContentStore();
  private readonly storage = new ModStorageAdapter();
  private readonly assetResolver = new ModAssetResolver((sourceId, relPath) =>
    this.storage.readAsset(sourceId, relPath),
  );

  private stateConfig: ModStateConfig = {
    version: 1,
    enabledByModId: {},
    priorityByModId: {},
  };

  private worldModScope: {
    selectionMode: 'vanilla' | 'custom';
    selectedMods: WorldModSelectionEntry[];
  } | null = null;

  private snapshot: ModsSnapshot;
  private readonly listeners = new Set<(snap: ModsSnapshot) => void>();
  private runtimeSpawnDiagnostics: ModSpawnDiagnosticEntry[] = [];
  private runtimeSpawnDiagSignature = '';
  private runtimeEventDiagnostics: ModEventDiagnosticEntry[] = [];
  private runtimeEventDiagSignature = '';
  private readonly runtimeErrorsByModId = new Map<string, ModStructuredError[]>();
  private readonly lifecycleByModId = new Map<string, ModLifecycleState>();
  private initPromise: Promise<ModsSnapshot> | null = null;
  private refreshPromise: Promise<ModsSnapshot> | null = null;
  private logCounter = 0;

  private constructor() {
    for (const handler of this.contentStore.createHandlers()) {
      this.registry.registerHandler(handler);
    }
    this.registry.setMetadataSource((modId) =>
      this.contentStore.getContentMetadataRecords(modId),
    );

    ItemManager.setExternalItemProvider(() => this.contentStore.getAllModItems());
    ItemManager.setExternalLocalizationResolver((lang, key) =>
      this.contentStore.resolveLocalization(lang, key),
    );
    CraftingManager.setExternalRecipeProvider(() =>
      this.contentStore.getAllModRecipes(),
    );
    setExternalBlueprintProvider(() => this.contentStore.getAllModBlueprints());
    WeaponRegistry.setExternalWeaponProvider((weaponId) =>
      this.contentStore.getModWeaponStats(weaponId),
    );
    AudioManager.setExternalModSoundProvider((soundId) =>
      this.contentStore.getModSound(soundId),
    );
    AudioManager.setExternalModAssetUrlProvider((canonicalRef) =>
      this.resolveAssetDataUrl(canonicalRef),
    );
    setExternalWoa3dModelProvider((modelRef) =>
      this.contentStore.getModModel(modelRef),
    );
    setExternalModMaterialProvider((materialId) =>
      this.contentStore.getModMaterial(materialId),
    );
    setExternalModAnimationProvider((animId) =>
      this.contentStore.getModAnimation(animId),
    );
    setExternalModTextureUrlProvider((canonicalRef) =>
      this.resolveAssetDataUrl(canonicalRef),
    );
    setExternalModModelAssetProvider((canonicalRef) =>
      this.assetResolver.resolveAssetRead(canonicalRef),
    );
    setExternalWoa3dAssetLogger((message, modId) => {
      this.appendLog('warn', message, modId);
      this.emit();
    });
    setExternalModLootProvider({
      getEntityDescriptor: (id) => this.contentStore.getGenericEntityDescriptor(id),
      getLootTable: (id) => this.contentStore.getLootTable(id),
      resolveItemId: (modId, ref) => resolveModCrossReference(modId, ref),
    });

    this.snapshot = {
      initialized: false,
      scanning: false,
      modsDir: '',
      writable: false,
      platform: this.storage.getPlatform(),
      gameVersion: getCurrentGameVersion(),
      minSupportedGameVersion: MINIMUM_SUPPORTED_GAME_VERSION,
      modApiVersion: MOD_API_VERSION,
      schemaVersion: MOD_CONTENT_SCHEMA_VERSION,
      mods: [],
      activeModIds: [],
      loadOrder: [],
      logs: [],
      lastScanAtMs: null,
      reloadedAtMs: null,
      lastError: null,
      installProgress: null,
    };
  }

  public static getInstance(): ModManager {
    if (!ModManager.instance) {
      ModManager.instance = new ModManager();
    }
    return ModManager.instance;
  }

  public getSnapshot(): ModsSnapshot {
    return this.snapshot;
  }

  public getContentStore(): DefaultModContentStore {
    return this.contentStore;
  }

  public getContentRegistry<K extends keyof ModContentRegistryMap>(
    type: K,
  ): ModContentRegistryMap[K] {
    return this.contentStore.getRegistry(type);
  }

  public getAssetResolver(): ModAssetResolver {
    return this.assetResolver;
  }

  public getRuntimeCapabilities(): Set<string> {
    return buildDynamicRuntimeCapabilities({
      registeredHandlers: this.registry.getRegisteredContentTypes(),
      supportsSpatialAudio: true,
      supports3dModels: true,
      supportsAnimations: true,
      supportsSpawning: true,
      supportsEvents: true,
    });
  }

  public async resolveAssetDataUrl(canonicalRef: string): Promise<string | null> {
    return this.assetResolver.resolveDataUrl(canonicalRef);
  }

  public getActiveWorldModMetadata(): WorldModMetadataSnapshot {
    const activeVersion = getCurrentGameVersion();
    if (this.worldModScope) {
      return captureWorldModMetadata(this.snapshot, {
        selectionMode: this.worldModScope.selectionMode,
        configuredEntries: this.worldModScope.selectedMods,
        gameVersion: activeVersion,
      });
    }
    return captureWorldModMetadata(this.snapshot, activeVersion);
  }

  public evaluateSaveCompatibility(
    saveModMeta: WorldModMetadataSnapshot | undefined,
  ): ModCompatibilityEvaluation {
    return evaluateSaveModCompatibility(saveModMeta, this.snapshot);
  }

  public inspectSaveMods(saveData: SaveGameData): WorldModInspectionResult {
    return inspectWorldSaveMods(saveData, this.snapshot);
  }

  public async applyWorldModSelection(selection: {
    selectionMode: 'vanilla' | 'custom';
    selectedMods?: WorldModSelectionEntry[];
  }): Promise<ModsSnapshot> {
    await this.initialize();
    this.worldModScope = {
      selectionMode: selection.selectionMode,
      selectedMods: [...(selection.selectedMods ?? [])].sort(
        (a, b) => a.loadOrder - b.loadOrder || a.modId.localeCompare(b.modId),
      ),
    };
    return this.refreshMods();
  }

  public async clearWorldModScope(): Promise<ModsSnapshot> {
    if (!this.worldModScope) {
      return this.snapshot;
    }
    this.worldModScope = null;
    await this.initialize();
    return this.refreshMods();
  }

  public evaluateMultiplayerCompatibility(
    mode: 'singleplayer' | 'lan' | 'online',
    remoteMeta: WorldModMetadataSnapshot | undefined,
  ): ModCompatibilityEvaluation {
    return evaluateMultiplayerModCompatibility(mode, remoteMeta, this.snapshot);
  }

  /**
   * Aligns local active mods to match a remote multiplayer host when all required mods are installed locally:
   * - Enables all host `required` mods that are already discovered locally.
   * - Disables local active `required` gameplay mods not present on the host.
   * - Preserves `client_only` cosmetic mods.
   */
  public async applyMultiplayerModPreset(
    remoteMeta: WorldModMetadataSnapshot | undefined,
  ): Promise<ModsSnapshot> {
    await this.initialize();
    const remoteMods = remoteMeta?.mods ?? [];
    const requiredHostIds = new Set(
      remoteMods
        .filter((m) => (m.multiplayerCompatibility ?? 'required') !== 'client_only')
        .map((m) => m.modId),
    );

    const nextEnabled: Record<string, boolean> = {
      ...this.stateConfig.enabledByModId,
    };

    for (const rec of this.snapshot.mods) {
      const modId = rec.manifest.modId;
      if (requiredHostIds.has(modId)) {
        nextEnabled[modId] = true;
        continue;
      }
      const isClientOnly =
        rec.manifest.multiplayerCompatibility === 'client_only' ||
        (rec.parsedContentFiles.length === 0 && rec.assets.length === 0) ||
        (rec.parsedContentFiles.every((f) =>
          ['textures', 'sounds', 'music', 'localization', 'assets', 'models'].includes(
            f.category.toLowerCase(),
          ),
        ) &&
          rec.assets.every((a) =>
            ['textures', 'sounds', 'music', 'localization', 'assets', 'models'].includes(
              a.category.toLowerCase(),
            ),
          ));

      if (!isClientOnly && (nextEnabled[modId] ?? true)) {
        nextEnabled[modId] = false;
      }
    }

    this.stateConfig = {
      ...this.stateConfig,
      enabledByModId: nextEnabled,
    };
    await this.storage.writeState(this.stateConfig);
    this.appendLog('info', 'Aligned local active mods to multiplayer host preset.');
    return this.refreshMods();
  }

  public subscribe(listener: (snap: ModsSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public registerCustomHandler(handler: ModContentHandler): void {
    this.registry.registerHandler(handler);
  }

  public resolveLocalizationOverride(lang: string, key: string): string | undefined {
    return this.contentStore.resolveLocalization(lang, key);
  }

  public getModDescriptors(category: string) {
    return this.contentStore.getDescriptors(category);
  }

  public getAllModSpawnRules(): ModSpawnDefinition[] {
    return this.contentStore.getAllModSpawns();
  }

  public getModSpawnRules(modId: string): ModSpawnDefinition[] {
    return this.contentStore.getModSpawnsForMod(modId);
  }

  public resolveContentForSpawn(spawn: ModSpawnDefinition) {
    return this.contentStore.resolveContentForSpawn(spawn);
  }

  public hasAssetReference(canonicalRef: string): boolean {
    return this.assetResolver.hasAsset(canonicalRef);
  }

  public setRuntimeSpawnDiagnostics(entries: ModSpawnDiagnosticEntry[]): void {
    const signature = entries
      .map(
        (e) =>
          `${e.modId}:${e.spawnId}:${e.status}:${e.instanceCount}:${e.saved ? 1 : 0}:${e.errorCode ?? ''}:${e.failedCondition ?? ''}:${
            e.resolvedCoords
              ? `${e.resolvedCoords.x.toFixed(2)},${e.resolvedCoords.y.toFixed(2)},${e.resolvedCoords.z.toFixed(2)}`
              : ''
          }`,
      )
      .join('|');
    this.runtimeSpawnDiagnostics = entries.map((e) => ({
      ...e,
      configuredCoords: { ...e.configuredCoords },
      resolvedCoords: e.resolvedCoords ? { ...e.resolvedCoords } : null,
      rotation: { ...e.rotation },
      scale: { ...e.scale },
    }));
    if (signature !== this.runtimeSpawnDiagSignature) {
      this.runtimeSpawnDiagSignature = signature;
      if (this.listeners.size > 0) {
        this.emit();
      }
    }
  }

  public clearRuntimeSpawnDiagnostics(): void {
    this.runtimeSpawnDiagnostics = [];
    this.runtimeSpawnDiagSignature = '';
  }

  public appendRuntimeSpawnLog(
    level: ModLogLevel,
    message: string,
    modId?: string,
  ): void {
    this.appendLog(level, message, modId);
  }

  public getSpawnDiagnostics(modId?: string): ModSpawnDiagnosticEntry[] {
    if (this.runtimeSpawnDiagnostics.length > 0) {
      return modId
        ? this.runtimeSpawnDiagnostics.filter((d) => d.modId === modId)
        : this.runtimeSpawnDiagnostics;
    }
    const rules = modId ? this.getModSpawnRules(modId) : this.getAllModSpawnRules();
    return rules.map((r) => ({
      modId: r.modId,
      contentId: r.contentId,
      spawnId: r.spawnId,
      contentType: r.contentType,
      mode: r.unsupportedMode ?? r.mode,
      configuredCoords: { ...r.position },
      resolvedCoords: null,
      rotation: { ...r.rotation },
      scale: { ...r.scale },
      status: r.validationError ? 'failed' : !r.enabled ? 'disabled' : 'pending_condition',
      targetChunk: null,
      alreadySpawned: false,
      saved: false,
      instanceCount: 0,
      ...(r.validationError
        ? { errorCode: r.validationError.code, error: r.validationError.message }
        : {}),
    }));
  }

  public getAllModEvents(): ModEventDefinition[] {
    return this.contentStore.getAllModEvents();
  }

  public getModEvents(modId: string): ModEventDefinition[] {
    return this.contentStore.getModEventsForMod(modId);
  }

  public setRuntimeEventDiagnostics(entries: ModEventDiagnosticEntry[]): void {
    const signature = entries
      .map(
        (e) =>
          `${e.fullId}:${e.status}:${e.executionCount}:${e.lastTriggeredAt ?? 0}:${e.lastExecutedAt ?? 0}:${e.failedReason ?? ''}:${e.errorCode ?? ''}`,
      )
      .join('|');
    this.runtimeEventDiagnostics = entries.map((e) => ({ ...e }));
    if (signature !== this.runtimeEventDiagSignature) {
      this.runtimeEventDiagSignature = signature;
      if (this.listeners.size > 0) {
        this.emit();
      }
    }
  }

  public clearRuntimeEventDiagnostics(): void {
    this.runtimeEventDiagnostics = [];
    this.runtimeEventDiagSignature = '';
  }

  public getEventDiagnostics(modId?: string): ModEventDiagnosticEntry[] {
    if (this.runtimeEventDiagnostics.length > 0) {
      return modId
        ? this.runtimeEventDiagnostics.filter((d) => d.modId === modId)
        : this.runtimeEventDiagnostics;
    }
    const defs = modId ? this.getModEvents(modId) : this.getAllModEvents();
    return defs.map((ev) => ({
      modId: ev.modId,
      eventId: ev.eventId,
      fullId: ev.id,
      triggerType: ev.trigger.type,
      executionMode: ev.executionMode,
      status: ev.validationError ? 'failed' : !ev.enabled ? 'disabled' : 'registered',
      executionCount: 0,
      ...(ev.validationError
        ? { errorCode: ev.validationError.code, error: ev.validationError.message }
        : {}),
    }));
  }

  public appendRuntimeEventLog(
    level: ModLogLevel,
    message: string,
    modId?: string,
  ): void {
    this.appendLog(level, message, modId);
    if (this.listeners.size > 0) {
      this.emit();
    }
  }

  private buildEventCrossReferenceResolvers(): ModEventCrossReferenceResolvers {
    return {
      hasItemOrWeapon: (itemId: string) =>
        CORE_ITEM_IDS.has(itemId) ||
        Boolean(this.contentStore.getItemDefinition(itemId)) ||
        Boolean(this.contentStore.getModWeaponStats(itemId)),
      hasRecipe: (recipeId: string) =>
        CORE_RECIPE_IDS.has(recipeId) ||
        this.contentStore.registries.recipes.has(recipeId),
      hasQuest: (questId: string) =>
        CORE_QUEST_IDS.has(questId) ||
        this.contentStore.registries.quests.has(questId),
      hasSound: (soundId: string) =>
        soundId in AUDIO_CUE_REGISTRY ||
        Boolean(this.contentStore.getModSound(soundId)),
      hasEntityOrBlueprint: (contentId: string) =>
        CORE_BLUEPRINT_IDS.has(contentId) ||
        CORE_PROTECTED_IDS.has(contentId) ||
        Boolean(this.contentStore.getBlueprint(contentId)) ||
        Boolean(this.contentStore.getEntityDescriptor('monsters', contentId)) ||
        Boolean(this.contentStore.getEntityDescriptor('animals', contentId)) ||
        Boolean(this.contentStore.getEntityDescriptor('npcs', contentId)) ||
        Boolean(this.contentStore.getEntityDescriptor('characters', contentId)),
    };
  }

  public async initialize(): Promise<ModsSnapshot> {
    if (this.initPromise) return this.initPromise;
    const task = (async () => {
      try {
        const withInitTimeout = async <T,>(p: Promise<T>, label: string, ms: number): Promise<T> => {
          let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
          try {
            return await Promise.race([
              p,
              new Promise<T>((_, reject) => {
                timer = globalThis.setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
              }),
            ]);
          } finally {
            if (timer !== undefined) globalThis.clearTimeout(timer);
          }
        };

        const info = await withInitTimeout(this.storage.getModsInfo(), 'getModsInfo', 5000);
        this.stateConfig = await withInitTimeout(this.storage.readState(), 'readModState', 5000);
        this.snapshot = {
          ...this.snapshot,
          modsDir: info.modsDir,
          writable: info.writable,
          platform: info.platform,
          lastError: info.error ?? null,
        };
        const result = await withInitTimeout(this.refreshMods(), 'refreshMods', 10000);
        this.snapshot = {
          ...this.snapshot,
          initialized: true,
        };
        this.emit();
        return result;
      } catch (err) {
        this.initPromise = null;
        throw err;
      }
    })();
    this.initPromise = task;
    return task;
  }

  public async refreshMods(): Promise<ModsSnapshot> {
    if (this.refreshPromise) return this.refreshPromise;

    this.refreshPromise = (async () => {
      this.snapshot = {
        ...this.snapshot,
        scanning: true,
        lastError: null,
      };
      this.emit();

      try {
        const info = await this.storage.getModsInfo();
        const discovered = await this.storage.discoverRawMods();

        // Safely unload all active mod content before rebuilding state cleanly
        this.unloadAllActiveModsInternal(false);

        const effectiveStateConfig: ModStateConfig = (() => {
          if (!this.worldModScope) {
            return this.stateConfig;
          }
          const scopedEnabled: Record<string, boolean> = {};
          const scopedPriority: Record<string, number> = {
            ...this.stateConfig.priorityByModId,
          };
          for (const rawEntry of discovered.entries) {
            if (rawEntry.manifestRaw) {
              try {
                const parsed = JSON.parse(rawEntry.manifestRaw) as { modId?: unknown };
                if (typeof parsed.modId === 'string' && parsed.modId.trim()) {
                  scopedEnabled[parsed.modId.trim()] = false;
                }
              } catch {
                // ignore
              }
            }
          }
          if (this.worldModScope.selectionMode === 'custom') {
            for (const sel of this.worldModScope.selectedMods) {
              scopedEnabled[sel.modId] = sel.enabled;
              scopedPriority[sel.modId] = sel.loadOrder;
            }
          }
          return {
            version: this.stateConfig.version,
            enabledByModId: scopedEnabled,
            priorityByModId: scopedPriority,
          };
        })();

        const activeGameVersion = getCurrentGameVersion();
        const { records, loadOrder } = validateDiscoveredMods(
          discovered.entries,
          effectiveStateConfig,
          activeGameVersion,
          { availableCapabilities: this.getRuntimeCapabilities() },
        );

        const recordByModId = new Map<string, ModRecord>();
        for (const rec of records) {
          rec.lifecycleState = rec.hasValidManifest ? 'manifestValidated' : 'discovered';
          this.lifecycleByModId.set(rec.manifest.modId, rec.lifecycleState);
          if (rec.status === 'ready') {
            recordByModId.set(rec.manifest.modId, rec);
          } else {
            if (rec.status !== 'disabled') {
              rec.lifecycleState = 'failed';
              this.lifecycleByModId.set(rec.manifest.modId, 'failed');
            }
            this.logRecordIssues(rec);
          }
        }

        const activeModIds: string[] = [];
        for (const modId of loadOrder) {
          const rec = recordByModId.get(modId);
          if (!rec) continue;
          const ok = this.initializeMod(rec);
          if (ok) {
            activeModIds.push(modId);
          }
        }

        const eventResolvers = this.buildEventCrossReferenceResolvers();
        for (const modId of activeModIds) {
          const rec = recordByModId.get(modId);
          if (!rec) continue;
          try {
            const eventDiags = this.contentStore.validateEventsForMod(modId, eventResolvers);
            if (eventDiags.length > 0) {
              rec.diagnostics.push(...eventDiags);
              for (const ed of eventDiags) {
                if (ed.severity === 'error' || ed.severity === 'warning') {
                  this.appendLog('warn', ed.message, modId, rec.sourceId);
                }
              }
              if (eventDiags.some((ed) => ed.severity === 'error')) {
                rec.lifecycleState = 'partiallyReady';
                this.lifecycleByModId.set(modId, 'partiallyReady');
              }
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'EVENT_VALIDATION_ERROR';
            this.recordRuntimeError(modId, 'events', msg, 'EVENT_VALIDATION_EXCEPTION');
          }
          this.syncModDiagnosticReport(rec);
        }

        this.snapshot = {
          ...this.snapshot,
          initialized: true,
          scanning: false,
          modsDir: discovered.modsDir || info.modsDir,
          writable: info.writable,
          platform: info.platform,
          gameVersion: activeGameVersion,
          minSupportedGameVersion: MINIMUM_SUPPORTED_GAME_VERSION,
          mods: records,
          activeModIds,
          loadOrder: activeModIds,
          lastScanAtMs: Date.now(),
          lastError: discovered.ok ? null : (discovered.error ?? 'MOD_SCAN_FAILED'),
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'MOD_REFRESH_FAILED';
        this.appendLog('error', `Mod scan error: ${msg}`);
        this.snapshot = {
          ...this.snapshot,
          initialized: true,
          scanning: false,
          lastError: msg,
        };
      } finally {
        this.refreshPromise = null;
        this.emit();
      }

      return this.snapshot;
    })();

    return this.refreshPromise;
  }

  public async setModEnabled(modId: string, enabled: boolean): Promise<ModsSnapshot> {
    this.stateConfig = {
      ...this.stateConfig,
      enabledByModId: {
        ...this.stateConfig.enabledByModId,
        [modId]: enabled,
      },
    };
    await this.storage.writeState(this.stateConfig);
    this.appendLog(
      'info',
      `${enabled ? 'Enabled' : 'Disabled'} mod "${modId}".`,
      modId,
    );
    return this.refreshMods();
  }

  public async setModPriority(modId: string, priority: number): Promise<ModsSnapshot> {
    const cleanPriority = Number.isFinite(priority) ? Math.trunc(priority) : 0;
    this.stateConfig = {
      ...this.stateConfig,
      priorityByModId: {
        ...this.stateConfig.priorityByModId,
        [modId]: cleanPriority,
      },
    };
    await this.storage.writeState(this.stateConfig);
    this.appendLog(
      'info',
      `Updated load priority for "${modId}" to ${cleanPriority}.`,
      modId,
    );
    return this.refreshMods();
  }

  public async removeMod(
    sourceId: string,
    modId?: string,
  ): Promise<{ ok: boolean; error?: string }> {
    if (modId) {
      this.assetResolver.removeModAssets(modId);
      this.registry.unloadMod(modId);
      const nextEnabled = { ...this.stateConfig.enabledByModId };
      const nextPriority = { ...this.stateConfig.priorityByModId };
      delete nextEnabled[modId];
      delete nextPriority[modId];
      this.stateConfig = {
        ...this.stateConfig,
        enabledByModId: nextEnabled,
        priorityByModId: nextPriority,
      };
      await this.storage.writeState(this.stateConfig);
    }

    const res = await this.storage.deleteMod(sourceId);
    if (res.ok) {
      this.appendLog(
        'info',
        `Removed local mod "${sourceId}".`,
        modId,
        sourceId,
      );
      await this.refreshMods();
    } else {
      this.appendLog(
        'error',
        `Failed removing "${sourceId}": ${res.error ?? 'UNKNOWN_ERROR'}`,
        modId,
        sourceId,
      );
      this.emit();
    }
    return res;
  }

  public hasNativeModPicker(): boolean {
    return this.storage.hasNativeModPicker();
  }

  public async reloadMods(): Promise<{
    snapshot: ModsSnapshot;
    reloadedCount: number;
    issueCount: number;
  }> {
    this.unloadAllActiveModsInternal(false);
    const snap = await this.refreshMods();
    const reloadedCount = snap.activeModIds.length;
    const issueCount = snap.mods.filter(
      (m) => m.status !== 'ready' && m.status !== 'disabled',
    ).length;
    this.appendLog(
      'info',
      `Reloaded ${reloadedCount} active mod(s)${issueCount > 0 ? ` (${issueCount} issue(s) skipped safely)` : ''}.`,
    );
    this.snapshot = {
      ...this.snapshot,
      reloadedAtMs: Date.now(),
    };
    this.emit();
    return {
      snapshot: this.snapshot,
      reloadedCount,
      issueCount,
    };
  }

  public setInstallProgress(progress: ModInstallProgress | null): void {
    this.snapshot = {
      ...this.snapshot,
      installProgress: progress,
    };
    this.emit();
  }

  public async importModViaNativePicker(): Promise<{
    ok: boolean;
    cancelled?: boolean;
    sourceId?: string;
    modId?: string;
    error?: string;
    detail?: string;
  }> {
    const res = await this.storage.requestNativeModImport((progress) => {
      this.setInstallProgress(progress);
    });
    if (res.cancelled) {
      this.setInstallProgress(null);
      return res;
    }
    if (res.ok) {
      this.setInstallProgress({
        active: true,
        fileName: res.sourceId ?? 'package.woamod',
        stage: 'finalizing',
        percent: 98,
        processedBytes: 0,
        totalBytes: 0,
      });
      this.appendLog(
        'info',
        `Installed .woamod package "${res.sourceId ?? 'package'}" safely.`,
        res.modId,
        res.sourceId,
      );
      await this.refreshMods();
      this.setInstallProgress({
        active: false,
        fileName: res.sourceId ?? 'package.woamod',
        stage: 'completed',
        percent: 100,
        processedBytes: 0,
        totalBytes: 0,
      });
      window.setTimeout(() => {
        if (this.snapshot.installProgress?.stage === 'completed') {
          this.setInstallProgress(null);
        }
      }, 2200);
    } else {
      this.setInstallProgress(null);
      this.appendLog(
        'error',
        `Mod import failed: ${res.error ?? 'MOD_IMPORT_FAILED'}${res.detail ? ` (${res.detail})` : ''}`,
      );
      this.emit();
    }
    return res;
  }

  public async importModPackage(
    file: File,
  ): Promise<{
    ok: boolean;
    sourceId?: string;
    modId?: string;
    error?: string;
    detail?: string;
  }> {
    this.setInstallProgress({
      active: true,
      fileName: file.name,
      stage: 'reading',
      percent: 1,
      processedBytes: 0,
      totalBytes: file.size || 0,
    });

    const res = await this.storage.importPackageFile(file, {
      existingMods: this.snapshot.mods,
      gameVersion: getCurrentGameVersion(),
      availableCapabilities: this.getRuntimeCapabilities(),
      onProgress: (progress) => {
        this.setInstallProgress(progress);
      },
    });

    if (res.ok) {
      this.appendLog(
        'info',
        `Installed .woamod package "${res.sourceId ?? file.name}".`,
        res.modId,
        res.sourceId,
      );
      await this.refreshMods();
      this.setInstallProgress({
        active: false,
        fileName: file.name,
        stage: 'completed',
        percent: 100,
        processedBytes: file.size || 0,
        totalBytes: file.size || 0,
      });
      window.setTimeout(() => {
        if (this.snapshot.installProgress?.stage === 'completed') {
          this.setInstallProgress(null);
        }
      }, 2200);
    } else {
      this.setInstallProgress(null);
      this.appendLog(
        'error',
        `Failed installing "${file.name}": ${res.error ?? 'IMPORT_ERROR'}${res.detail ? ` (${res.detail})` : ''}`,
      );
      this.emit();
    }
    return res;
  }

  public async readModAsset(
    sourceId: string,
    relativePath: string,
  ): Promise<ModAssetReadResult> {
    return this.storage.readAsset(sourceId, relativePath);
  }

  public async openModsFolder(): Promise<{ ok: boolean; error?: string }> {
    return this.storage.openModsFolder();
  }

  public clearLogs(): void {
    this.snapshot = {
      ...this.snapshot,
      logs: [],
    };
    this.emit();
  }

  private initializeMod(rec: ModRecord): boolean {
    const modId = rec.manifest.modId;
    const setLifecycle = (next: ModLifecycleState) => {
      rec.lifecycleState = next;
      this.lifecycleByModId.set(modId, next);
    };

    setLifecycle('initializing');
    let hasPartialFailures = false;

    try {
      this.assetResolver.setModAssets(modId, rec.sourceId, rec.assets);
      setLifecycle('assetsIndexLoaded');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ASSET_INDEX_LOAD_ERROR';
      setLifecycle('failed');
      rec.loaded = false;
      rec.loadedEntriesCount = 0;
      rec.status = 'corrupted';
      this.recordRuntimeError(modId, 'assets', msg, 'ASSET_INDEX_LOAD_EXCEPTION');
      this.syncModDiagnosticReport(rec);
      return false;
    }

    try {
      const loadRes = this.registry.loadMod({
        modId,
        sourceId: rec.sourceId,
        manifest: rec.manifest,
        files: rec.parsedContentFiles,
        assets: rec.assets,
      });
      rec.diagnostics.push(...loadRes.diagnostics);
      for (const d of loadRes.diagnostics) {
        if (d.severity === 'error' || d.severity === 'warning') {
          if (d.severity === 'error') hasPartialFailures = true;
          this.appendLog(d.severity === 'error' ? 'error' : 'warn', d.message, modId, rec.sourceId);
        }
      }

      if (!loadRes.ok) {
        this.assetResolver.removeModAssets(modId);
        rec.loaded = false;
        rec.loadedEntriesCount = 0;
        rec.status = 'corrupted';
        setLifecycle('failed');
        this.syncModDiagnosticReport(rec);
        this.appendLog(
          'error',
          `Mod "${rec.manifest.name}" (${modId}) rolled back due to content errors.`,
          modId,
          rec.sourceId,
        );
        return false;
      }

      setLifecycle('registryLoaded');
      rec.loaded = true;
      rec.loadedEntriesCount = loadRes.loadedEntries;

      try {
        const assetValidation = this.validateModRuntimeAssets(modId, rec.assets);
        if (assetValidation.diagnostics.length > 0) {
          rec.diagnostics.push(...assetValidation.diagnostics);
          hasPartialFailures = true;
          for (const ad of assetValidation.diagnostics) {
            this.appendLog('warn', ad.message, modId, rec.sourceId);
          }
        }
        if (assetValidation.structuredErrors.length > 0) {
          rec.structuredErrors = [
            ...(rec.structuredErrors ?? []),
            ...assetValidation.structuredErrors,
          ];
        }
      } catch (err) {
        hasPartialFailures = true;
        const msg = err instanceof Error ? err.message : 'ASSET_VALIDATION_ERROR';
        this.recordRuntimeError(modId, 'assets', msg, 'ASSET_VALIDATION_EXCEPTION');
      }

      try {
        const spawnDiags = this.contentStore.validateSpawnsForMod(modId, rec.assets);
        if (spawnDiags.length > 0) {
          rec.diagnostics.push(...spawnDiags);
          for (const sd of spawnDiags) {
            if (sd.severity === 'error' || sd.severity === 'warning') {
              if (sd.severity === 'error') hasPartialFailures = true;
              this.appendLog('warn', sd.message, modId, rec.sourceId);
            }
          }
        }
      } catch (err) {
        hasPartialFailures = true;
        const msg = err instanceof Error ? err.message : 'SPAWN_VALIDATION_ERROR';
        this.recordRuntimeError(modId, 'spawns', msg, 'SPAWN_VALIDATION_EXCEPTION');
      }

      const existingRuntimeErrors = this.runtimeErrorsByModId.get(modId);
      if (existingRuntimeErrors && existingRuntimeErrors.length > 0) {
        rec.runtimeErrors = [...existingRuntimeErrors];
        hasPartialFailures = true;
      }

      setLifecycle(hasPartialFailures ? 'partiallyReady' : 'ready');
      this.syncModDiagnosticReport(rec);
      if (rec.compatibilityLevel === 'older_compatible' && rec.compatibilityMessage) {
        this.appendLog(
          'info',
          `"${rec.manifest.name}" (${modId}): ${rec.compatibilityMessage}`,
          modId,
          rec.sourceId,
        );
      }
      this.appendLog(
        'info',
        `Loaded mod "${rec.manifest.name}" v${rec.manifest.version} (${loadRes.loadedEntries} entries, ${rec.assets.length} assets).`,
        modId,
        rec.sourceId,
      );
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'MOD_INITIALIZE_EXCEPTION';
      try {
        this.registry.unloadMod(modId);
      } catch {
        // Ignore cleanup failures
      }
      this.assetResolver.removeModAssets(modId);
      rec.loaded = false;
      rec.loadedEntriesCount = 0;
      rec.status = 'corrupted';
      setLifecycle('failed');
      this.recordRuntimeError(modId, 'init', msg, 'MOD_INITIALIZE_EXCEPTION');
      this.syncModDiagnosticReport(rec);
      return false;
    }
  }

  public recordRuntimeError(
    modId: string,
    component: string,
    message: string,
    errorCode = 'MOD_RUNTIME_ERROR',
    contentId?: string,
  ): void {
    const cleanModId = modId?.trim() || 'unknown';
    const entry: ModStructuredError = {
      modId: cleanModId,
      contentType: component,
      ...(contentId ? { contentId } : {}),
      errorCode,
      message,
    };
    const list = this.runtimeErrorsByModId.get(cleanModId) ?? [];
    if (!list.some((e) => e.errorCode === errorCode && e.message === message && e.contentId === contentId)) {
      list.push(entry);
      if (list.length > 40) list.shift();
      this.runtimeErrorsByModId.set(cleanModId, list);
    }

    const rec = this.snapshot.mods.find((m) => m.manifest.modId === cleanModId);
    if (rec) {
      rec.runtimeErrors = [...list];
      if (rec.lifecycleState === 'ready') {
        rec.lifecycleState = 'partiallyReady';
        this.lifecycleByModId.set(cleanModId, 'partiallyReady');
      }
    }

    this.appendLog('error', `[ModRuntime:${component}] ${message}`, cleanModId);
    if (this.listeners.size > 0) {
      this.emit();
    }
  }

  public getRuntimeErrors(modId?: string): ModStructuredError[] {
    if (modId) {
      return [...(this.runtimeErrorsByModId.get(modId) ?? [])];
    }
    const all: ModStructuredError[] = [];
    for (const errs of this.runtimeErrorsByModId.values()) {
      all.push(...errs);
    }
    return all;
  }

  public getModLifecycleState(modId: string): ModLifecycleState {
    return this.lifecycleByModId.get(modId) ?? 'discovered';
  }

  private unloadAllActiveModsInternal(emitAfter: boolean): void {
    clearExternalModelCache();
    this.assetResolver.clear();
    this.registry.unloadAll();
    this.runtimeErrorsByModId.clear();
    this.lifecycleByModId.clear();
    this.clearRuntimeSpawnDiagnostics();
    this.clearRuntimeEventDiagnostics();
    if (emitAfter) {
      this.snapshot = {
        ...this.snapshot,
        activeModIds: [],
        loadOrder: [],
      };
      this.emit();
    }
  }

  private validateModRuntimeAssets(
    modId: string,
    assets: ModRecord['assets'],
  ): {
    diagnostics: ModRecord['diagnostics'];
    structuredErrors: ModStructuredError[];
  } {
    const diagnostics: ModRecord['diagnostics'] = [];
    const structuredErrors: ModStructuredError[] = [];
    const assetRelSet = new Set<string>();
    for (const a of assets) {
      const rel = a.relativePath.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
      assetRelSet.add(rel);
      if (rel.startsWith('assets/')) {
        assetRelSet.add(rel.slice('assets/'.length));
      } else if (rel) {
        assetRelSet.add(`assets/${rel}`);
      }
    }
    const seenWarnings = new Set<string>();
    const checkAssetExists = (
      rawRef: string,
      contentId: string,
      contentType: string,
      dataFile: string,
      expectModelExt: boolean,
    ) => {
      const norm = normalizeModAssetPath(modId, rawRef);
      if (!norm.ok) {
        const msg = `[ModAsset] Invalid asset reference "${rawRef}" on ${contentType} "${contentId}": ${norm.message}`;
        if (!seenWarnings.has(msg)) {
          seenWarnings.add(msg);
          diagnostics.push({ code: norm.code, severity: 'warning', message: msg });
          structuredErrors.push({
            contentId,
            contentType,
            dataFile,
            assetPath: rawRef,
            errorCode: norm.code,
            message: msg,
          });
        }
        return;
      }
      const relLower = norm.relativePath.toLowerCase();
      if (expectModelExt && /\.(fbx|blend|dae)$/i.test(relLower)) {
        const msg = `[ModAsset] Unsupported 3D model format "${norm.relativePath}" on ${contentType} "${contentId}" (supported formats: .woa3d, .glb, .gltf, .obj).`;
        if (!seenWarnings.has(msg)) {
          seenWarnings.add(msg);
          diagnostics.push({ code: 'UNSUPPORTED_3D_MODEL_FORMAT', severity: 'warning', message: msg });
          structuredErrors.push({
            contentId,
            contentType,
            dataFile,
            assetPath: norm.canonicalRef,
            errorCode: 'UNSUPPORTED_3D_MODEL_FORMAT',
            message: msg,
          });
        }
        return;
      }
      const altLower = relLower.startsWith('assets/')
        ? relLower.slice('assets/'.length)
        : `assets/${relLower}`;
      if (!assetRelSet.has(relLower) && !assetRelSet.has(altLower)) {
        const msg = `[ModAsset] Missing asset "${norm.canonicalRef}" referenced by ${contentType} "${contentId}".`;
        if (!seenWarnings.has(msg)) {
          seenWarnings.add(msg);
          diagnostics.push({ code: 'MISSING_MOD_ASSET', severity: 'warning', message: msg });
          structuredErrors.push({
            contentId,
            contentType,
            dataFile,
            assetPath: norm.canonicalRef,
            errorCode: 'MISSING_MOD_ASSET',
            message: msg,
          });
        }
      }
    };

    const checkSoundMap = (
      sounds: { [k: string]: string | undefined } | undefined,
      contentId: string,
      contentType: string,
      dataFile: string,
    ) => {
      if (!sounds) return;
      for (const sRef of Object.values(sounds)) {
        if (typeof sRef === 'string' && sRef.includes('://')) {
          checkAssetExists(sRef, contentId, contentType, dataFile, false);
        }
      }
    };

    for (const item of this.contentStore.getAllModItems()) {
      if (!item.id.startsWith(`${modId}:`)) continue;
      if (item.modelPath) checkAssetExists(item.modelPath, item.id, item.category, 'items', true);
      if (item.iconTexture) checkAssetExists(item.iconTexture, item.id, item.category, 'items', false);
      checkSoundMap(item.sounds as { [k: string]: string | undefined } | undefined, item.id, item.category, 'items');
    }
    for (const bp of this.contentStore.getAllModBlueprints()) {
      if (!bp.id.startsWith(`${modId}:`)) continue;
      if (bp.modelPath) checkAssetExists(bp.modelPath, bp.id, bp.isDecorative ? 'decorations' : 'buildings', 'buildings', true);
    }
    for (const blk of this.contentStore.getAllModBlocks()) {
      if (blk.modId !== modId) continue;
      if (blk.modelPath) checkAssetExists(blk.modelPath, blk.id, 'blocks', blk.sourceFile, true);
      if (blk.texturePath) checkAssetExists(blk.texturePath, blk.id, 'blocks', blk.sourceFile, false);
    }
    for (const cat of ['npcs', 'monsters', 'animals', 'characters'] as const) {
      for (const ent of this.contentStore.registries[cat].getAll()) {
        if (ent.modId !== modId) continue;
        if (ent.modelPath) checkAssetExists(ent.modelPath, ent.id, cat, ent.sourceFile, true);
        if (ent.texturePath) checkAssetExists(ent.texturePath, ent.id, cat, ent.sourceFile, false);
        checkSoundMap(ent.raw.sounds as { [k: string]: string | undefined } | undefined, ent.id, cat, ent.sourceFile);
      }
    }
    for (const snd of this.contentStore.getAllModSounds()) {
      if (snd.modId !== modId) continue;
      checkAssetExists(snd.audioPath, snd.id, 'sounds', snd.sourceFile, false);
    }
    for (const mus of this.contentStore.getAllModMusic()) {
      if (mus.modId !== modId) continue;
      checkAssetExists(mus.audioPath, mus.id, 'music', mus.sourceFile, false);
    }
    for (const tex of this.contentStore.registries.textures.getAll()) {
      if (tex.modId !== modId) continue;
      checkAssetExists(tex.texturePath, tex.id, 'textures', tex.sourceFile, false);
    }
    const pbrMapKeys = [
      'map',
      'normalMap',
      'roughnessMap',
      'metalnessMap',
      'emissiveMap',
      'alphaMap',
      'aoMap',
    ] as const;
    for (const mat of this.contentStore.getAllModMaterials()) {
      if (mat.modId !== modId) continue;
      for (const k of pbrMapKeys) {
        const ref = mat[k];
        if (typeof ref === 'string' && ref.trim()) {
          checkAssetExists(ref, mat.id, 'materials', mat.sourceFile, false);
        }
      }
    }
    for (const model of this.contentStore.getAllModModels()) {
      if (model.modId !== modId || !model.raw) continue;
      const rootTex = model.raw.texture ?? model.raw.texturePath ?? model.raw.map;
      if (typeof rootTex === 'string' && rootTex.trim()) {
        checkAssetExists(rootTex, model.id, 'models', model.relativePath, false);
      }
      for (const k of pbrMapKeys) {
        if (k === 'map') continue;
        const ref = model.raw[k];
        if (typeof ref === 'string' && ref.trim()) {
          checkAssetExists(ref, model.id, 'models', model.relativePath, false);
        }
      }
      const parts = Array.isArray(model.raw.parts)
        ? model.raw.parts
        : Array.isArray(model.raw.meshes)
          ? model.raw.meshes
          : [];
      for (const p of parts) {
        if (p && typeof p === 'object') {
          const recP = p as Record<string, unknown>;
          const pTex = recP.texture ?? recP.texturePath ?? recP.map;
          if (typeof pTex === 'string' && pTex.trim()) {
            checkAssetExists(pTex, model.id, 'models', model.relativePath, false);
          }
          for (const k of pbrMapKeys) {
            if (k === 'map') continue;
            const pMap = recP[k];
            if (typeof pMap === 'string' && pMap.trim()) {
              checkAssetExists(pMap, model.id, 'models', model.relativePath, false);
            }
          }
        }
      }
    }
    return { diagnostics, structuredErrors };
  }

  private syncModDiagnosticReport(rec: ModRecord): void {
    const modId = rec.manifest.modId;
    const base = rec.diagnosticReport ?? {
      gameVersion: getCurrentGameVersion(),
      minSupportedGameVersion: MINIMUM_SUPPORTED_GAME_VERSION,
      modId,
      modVersion: rec.manifest.version,
      declaredRange: rec.manifest.supportedGameVersion || '',
      ...(rec.manifest.targetGameVersion ? { targetGameVersion: rec.manifest.targetGameVersion } : {}),
      ...(rec.manifest.minGameVersion ? { minGameVersion: rec.manifest.minGameVersion } : {}),
      ...(rec.manifest.maxGameVersion ? { maxGameVersion: rec.manifest.maxGameVersion } : {}),
      modApiVersion: rec.manifest.modApiVersion ?? MOD_API_VERSION,
      schemaVersion: rec.manifest.schemaVersion ?? 1,
      compatibilityLevel: rec.compatibilityLevel ?? (rec.gameCompatible ? 'exact' : 'incompatible'),
      compatibilityMessage: rec.compatibilityMessage ?? '',
      declaredCapabilities: rec.capabilityCheck?.declaredCapabilities ?? [],
      inferredCapabilities: rec.capabilityCheck?.inferredCapabilities ?? [],
      missingCapabilities: rec.capabilityCheck?.missingCapabilities ?? [],
      skippedAssets: [],
      failedHandlers: [],
      failedSpawns: [],
      failedEvents: [],
    };

    const skippedMap = new Map<string, { relativePath: string; reason: string; detail?: string }>();
    for (const a of rec.incompatibleAssets) {
      skippedMap.set(`${a.relativePath}:${a.reason}`, {
        relativePath: a.relativePath,
        reason: a.reason,
        ...(a.detail ? { detail: a.detail } : {}),
      });
    }
    for (const err of rec.structuredErrors ?? []) {
      if (
        err.assetPath &&
        (err.errorCode === 'MISSING_MOD_ASSET' ||
          err.errorCode === 'UNSUPPORTED_3D_MODEL_FORMAT' ||
          err.errorCode === 'WOA3D_CATEGORY_MISMATCH' ||
          err.errorCode === 'WOA3D_INVALID_METADATA')
      ) {
        skippedMap.set(`${err.assetPath}:${err.errorCode}`, {
          relativePath: err.assetPath,
          reason: err.errorCode,
          detail: err.message,
        });
      }
    }

    const failedHandlersMap = new Map<string, { category: string; code: string; message: string }>();
    for (const d of rec.diagnostics) {
      if (
        d.code === 'UNHANDLED_MOD_CATEGORY' ||
        d.code === 'HANDLER_LOAD_EXCEPTION' ||
        (d.severity === 'error' && d.code.includes('HANDLER'))
      ) {
        failedHandlersMap.set(`${d.code}:${d.message}`, {
          category: d.code,
          code: d.code,
          message: d.message,
        });
      }
    }

    const spawnDiags = this.getSpawnDiagnostics(modId);
    const failedSpawns = spawnDiags
      .filter((s) => s.status === 'failed' || Boolean(s.error))
      .map((s) => ({
        spawnId: s.spawnId,
        contentId: s.contentId,
        message: s.error ?? `Spawn "${s.spawnId}" failed (${s.errorCode ?? s.status}).`,
      }));

    const eventDiags = this.getEventDiagnostics(modId);
    const failedEvents = eventDiags
      .filter((e) => e.status === 'failed' || Boolean(e.error) || Boolean(e.failedReason))
      .map((e) => ({
        eventId: e.eventId,
        message: e.error ?? e.failedReason ?? `Event "${e.eventId}" failed (${e.errorCode ?? e.status}).`,
      }));

    rec.diagnosticReport = {
      ...base,
      skippedAssets: Array.from(skippedMap.values()),
      failedHandlers: Array.from(failedHandlersMap.values()),
      failedSpawns,
      failedEvents,
    };
  }

  private logRecordIssues(rec: ModRecord): void {
    const firstError = rec.diagnostics.find((d) => d.severity === 'error');
    if (firstError) {
      this.appendLog(
        'warn',
        `Skipped "${rec.manifest.name}" (${rec.status}): ${firstError.message}`,
        rec.hasValidManifest ? rec.manifest.modId : undefined,
        rec.sourceId,
      );
    }
  }

  private appendLog(
    level: ModLogLevel,
    message: string,
    modId?: string,
    sourceId?: string,
  ): void {
    this.logCounter += 1;
    const entry: ModLogEntry = {
      id: `modlog-${Date.now()}-${this.logCounter}`,
      timestampMs: Date.now(),
      level,
      modId,
      sourceId,
      message,
    };
    const nextLogs = [entry, ...this.snapshot.logs].slice(0, MAX_LOG_ENTRIES);
    this.snapshot = {
      ...this.snapshot,
      logs: nextLogs,
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }
}

export function getModManager(): ModManager {
  return ModManager.getInstance();
}
