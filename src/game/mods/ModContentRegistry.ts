import type {
  ModAssetIndexEntry,
  ModContentHandler,
  ModContentMetadataRecord,
  ModDiagnostic,
  ModLoadContext,
} from './modTypes';
import { resolveParsedModContentFiles } from './ModContentTypeResolver';

const CATEGORY_LOAD_PRIORITY: ReadonlyArray<string> = [
  'configuration',
  'textures',
  'materials',
  'shaders',
  'sounds',
  'music',
  'animations',
  'effects',
  'localization',
  'items',
  'resources',
  'blocks',
  'weapons',
  'armor',
  'tools',
  'consumables',
  'loot_tables',
  'loottables',
  'recipes',
  'characters',
  'animals',
  'creatures',
  'monsters',
  'dialogues',
  'dialogue',
  'npcs',
  'buildings',
  'structures',
  'decorations',
  'biomes',
  'world_rules',
  'worldrules',
  'quests',
  'assets',
  'models',
  'spawns',
  'events',
];

function sortModCategories(categories: string[]): string[] {
  return [...categories].sort((a, b) => {
    const ia = CATEGORY_LOAD_PRIORITY.indexOf(a);
    const ib = CATEGORY_LOAD_PRIORITY.indexOf(b);
    const pa = ia >= 0 ? ia : 999;
    const pb = ib >= 0 ? ib : 999;
    return pa !== pb ? pa - pb : a.localeCompare(b);
  });
}

/**
 * Central modular ModContentRegistry decoupling content ingestion from concrete
 * game subsystems so new mod types can register cleanly without changing core loaders.
 */
export class ModContentRegistry {
  private readonly handlers = new Map<string, ModContentHandler>();
  private readonly assetsByModId = new Map<string, ModAssetIndexEntry[]>();
  private readonly metadataRecords = new Map<string, ModContentMetadataRecord>();
  private metadataSource: ((modId: string) => ModContentMetadataRecord[]) | null = null;
  private readonly listeners = new Set<() => void>();

  public setMetadataSource(
    source: ((modId: string) => ModContentMetadataRecord[]) | null,
  ): void {
    this.metadataSource = source;
  }

  public registerContentMetadata(record: ModContentMetadataRecord): void {
    const key = `${record.canonicalType}:${record.fullId}`;
    this.metadataRecords.set(key, record);
  }

  public getContentMetadataRecord(
    fullId: string,
    canonicalType?: string,
  ): ModContentMetadataRecord | undefined {
    if (canonicalType) {
      return this.metadataRecords.get(`${canonicalType}:${fullId}`);
    }
    for (const rec of this.metadataRecords.values()) {
      if (rec.fullId === fullId) return rec;
    }
    return undefined;
  }

  public getAllContentMetadataRecords(): ModContentMetadataRecord[] {
    return Array.from(this.metadataRecords.values());
  }

  public getContentMetadataForMod(modId: string): ModContentMetadataRecord[] {
    const out: ModContentMetadataRecord[] = [];
    for (const rec of this.metadataRecords.values()) {
      if (rec.modId === modId) out.push(rec);
    }
    return out;
  }

  public registerHandler(handler: ModContentHandler): void {
    this.handlers.set(handler.contentType, handler);
  }

  public unregisterHandler(contentType: string): void {
    const existing = this.handlers.get(contentType);
    if (existing) {
      existing.clearAll();
      this.handlers.delete(contentType);
    }
  }

  public getRegisteredContentTypes(): string[] {
    return Array.from(this.handlers.keys());
  }

  public loadMod(context: ModLoadContext): {
    ok: boolean;
    loadedEntries: number;
    diagnostics: ModDiagnostic[];
  } {
    const diagnostics: ModDiagnostic[] = [];
    let loadedEntries = 0;

    // Clear any stale metadata records for this mod before reloading
    for (const [key, rec] of this.metadataRecords.entries()) {
      if (rec.modId === context.modId) {
        this.metadataRecords.delete(key);
      }
    }

    // Index declared binary/static assets for this mod
    this.assetsByModId.set(context.modId, [...context.assets]);

    // Defensively resolve any container-folder or multi-category files before dispatch
    const resolvedBuckets = resolveParsedModContentFiles(context.files);

    // Group parsed JSON files by semantic category and load in deterministic dependency order
    const filesByCategory = new Map<string, ModLoadContext['files']>();
    for (const bucket of resolvedBuckets) {
      if (bucket.error) {
        diagnostics.push({
          code: bucket.error.errorCode,
          severity: 'warning',
          message: bucket.error.message,
        });
        continue;
      }
      const cat = bucket.file.category.toLowerCase();
      const list = filesByCategory.get(cat) ?? [];
      list.push(bucket.file);
      filesByCategory.set(cat, list);
    }

    if (
      !filesByCategory.has('models') &&
      this.handlers.has('models') &&
      context.assets.some(
        (a) =>
          a.category.toLowerCase() === 'models' ||
          a.relativePath.toLowerCase().endsWith('.woa3d'),
      )
    ) {
      filesByCategory.set('models', []);
    }

    const orderedCategories = sortModCategories(Array.from(filesByCategory.keys()));
    for (const category of orderedCategories) {
      const files = filesByCategory.get(category) ?? [];
      const handler = this.handlers.get(category);
      if (!handler) {
        diagnostics.push({
          code: 'UNHANDLED_MOD_CATEGORY',
          severity: 'warning',
          message: `[ModLoader] Unsupported mod category "${category}" (${files.length} file(s) skipped — no runtime handler registered).`,
        });
        continue;
      }

      try {
        const res = handler.validateAndLoad({
          ...context,
          files,
        });
        loadedEntries += res.loadedCount;
        diagnostics.push(...res.diagnostics);
      } catch (err) {
        diagnostics.push({
          code: 'HANDLER_LOAD_EXCEPTION',
          severity: 'error',
          message: `Failed loading "${category}" content: ${err instanceof Error ? err.message : 'Unknown error'}`,
        });
      }
    }

    const hasFatalError = diagnostics.some((d) => d.severity === 'error');
    if (hasFatalError) {
      this.unloadMod(context.modId);
      return { ok: false, loadedEntries: 0, diagnostics };
    }

    if (this.metadataSource) {
      for (const rec of this.metadataSource(context.modId)) {
        this.registerContentMetadata(rec);
      }
    }

    this.notify();
    return { ok: true, loadedEntries, diagnostics };
  }

  public unloadMod(modId: string): void {
    this.assetsByModId.delete(modId);
    for (const [key, rec] of this.metadataRecords.entries()) {
      if (rec.modId === modId) {
        this.metadataRecords.delete(key);
      }
    }
    for (const handler of this.handlers.values()) {
      try {
        handler.unloadMod(modId);
      } catch {
        // Keep unloading remaining handlers cleanly
      }
    }
    this.notify();
  }

  public unloadAll(): void {
    this.assetsByModId.clear();
    this.metadataRecords.clear();
    for (const handler of this.handlers.values()) {
      try {
        handler.clearAll();
      } catch {
        // Keep clearing remaining handlers cleanly
      }
    }
    this.notify();
  }

  public getModAssets(modId: string, category?: string): ModAssetIndexEntry[] {
    const list = this.assetsByModId.get(modId) ?? [];
    if (!category) return [...list];
    const target = category.toLowerCase();
    return list.filter((a) => a.category.toLowerCase() === target);
  }

  public getAllActiveAssets(category?: string): ModAssetIndexEntry[] {
    const out: ModAssetIndexEntry[] = [];
    for (const list of this.assetsByModId.values()) {
      for (const item of list) {
        if (!category || item.category.toLowerCase() === category.toLowerCase()) {
          out.push(item);
        }
      }
    }
    return out;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
