import React, { useMemo, useState } from 'react';
import { Check, Sparkles, UserCheck } from 'lucide-react';
import {
  CHARACTER_CATALOG,
  getCharacterCatalogEntry,
  resolveSafeCharacterId,
  type CharacterGender,
} from '../../../shared/characters';
import type { Language, UiStrings } from '../../game/i18n/translations';
import { CharacterPreview3D } from './CharacterPreview3D';

type GenderFilter = 'all' | CharacterGender;

interface CharactersSettingsSectionProps {
  lang: Language;
  t: UiStrings;
  selectedCharacterId: string;
  reducedMotion?: boolean;
  onSelectCharacter: (characterId: string) => void;
  onSaveCharacter: (characterId: string) => void;
}

export const CharactersSettingsSection: React.FC<CharactersSettingsSectionProps> = ({
  lang,
  t,
  selectedCharacterId,
  reducedMotion = false,
  onSelectCharacter,
  onSaveCharacter,
}) => {
  const [filter, setFilter] = useState<GenderFilter>('all');
  const [savedToast, setSavedToast] = useState(false);

  const safeSelectedId = resolveSafeCharacterId(selectedCharacterId);
  const selectedEntry = getCharacterCatalogEntry(safeSelectedId);

  const filteredCharacters = useMemo(() => {
    if (filter === 'all') return CHARACTER_CATALOG;
    return CHARACTER_CATALOG.filter((c) => c.gender === filter);
  }, [filter]);

  const maleCount = useMemo(
    () => CHARACTER_CATALOG.filter((c) => c.gender === 'male').length,
    [],
  );
  const femaleCount = useMemo(
    () => CHARACTER_CATALOG.filter((c) => c.gender === 'female').length,
    [],
  );

  const handleSave = () => {
    onSaveCharacter(safeSelectedId);
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1800);
  };

  return (
    <div className="space-y-4" data-testid="settings-panel-characters">
      {/* Header & Gender Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-white/10 pb-3">
        <div>
          <h3 className="font-display text-sm font-bold text-[#f2f6ef]">
            {t.charactersSectionTitle}
          </h3>
          <p className="text-xs text-[#9db1a1] mt-0.5">
            {t.charactersSectionSubtitle}
          </p>
        </div>

        <div
          role="group"
          aria-label={t.tabCharacters}
          className="inline-flex items-center rounded-xl bg-[#08100c] border border-white/10 p-1 shrink-0 self-start sm:self-auto"
        >
          {(
            [
              {
                id: 'all' as const,
                label: `${t.charactersFilterAll} (${CHARACTER_CATALOG.length})`,
              },
              {
                id: 'male' as const,
                label: `${t.charactersFilterMale} (${maleCount})`,
              },
              {
                id: 'female' as const,
                label: `${t.charactersFilterFemale} (${femaleCount})`,
              },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`characters-filter-${tab.id}`}
                onClick={() => setFilter(tab.id)}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-display font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#e5a93c] text-[#111914]'
                    : 'text-[#a5b9a8] hover:text-[#f2f6ef]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Layout: 3D Preview + Selectable Character Roster */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
        <div className="md:col-span-5 space-y-2.5">
          <CharacterPreview3D
            characterId={safeSelectedId}
            lang={lang}
            reducedMotion={reducedMotion}
            dragHintLabel={t.characterDragHint}
            genderLabel={
              selectedEntry.gender === 'female'
                ? t.characterGenderFemale
                : t.characterGenderMale
            }
          />

          <div className="p-2.5 rounded-xl bg-[#0c1712] border border-white/10 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#9eb2a0]">
              <Sparkles className="w-3.5 h-3.5 text-[#e5a93c] shrink-0" />
              <span>{t.characterCosmeticNote}</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="character-save-btn"
              onClick={handleSave}
              className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-[#e5a93c] hover:bg-[#eeb750] text-[#111914] font-display font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <UserCheck className="w-4 h-4" />
              <span>{t.characterSaveBtn}</span>
            </button>
          </div>

          {savedToast && (
            <div
              data-testid="character-saved-notice"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7fe094]"
            >
              <Check className="w-4 h-4" />
              <span>{t.characterSavedNotice}</span>
            </div>
          )}
        </div>

        <div className="md:col-span-7">
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[380px] overflow-y-auto pe-1"
            role="radiogroup"
            aria-label={t.charactersSectionTitle}
            data-testid="characters-grid"
          >
            {filteredCharacters.map((c) => {
              const active = c.id === safeSelectedId;
              const charName = lang === 'ar' ? c.nameAr : c.nameEn;
              const charRole = lang === 'ar' ? c.archetypeAr : c.archetypeEn;
              const charGender =
                c.gender === 'female'
                  ? t.characterGenderFemale
                  : t.characterGenderMale;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`character-card-${c.id}`}
                  onClick={() => onSelectCharacter(c.id)}
                  className={`w-full text-start min-h-[68px] p-2.5 rounded-xl border transition-colors cursor-pointer flex items-center gap-2.5 ${
                    active
                      ? 'bg-[#1d3326] border-[#e5a93c] text-white shadow-sm'
                      : 'bg-[#0c1712] border-white/10 text-[#c9d9ca] hover:bg-[#14241c]'
                  }`}
                >
                  <div
                    className="w-10 h-10 rounded-lg shrink-0 border flex items-center justify-center font-display font-bold text-sm"
                    style={{
                      backgroundColor: `${c.accentHex}24`,
                      borderColor: active ? '#e5a93c' : `${c.accentHex}66`,
                      color: '#f2f6ef',
                    }}
                  >
                    {charName.slice(0, 1)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-display text-xs sm:text-sm font-bold truncate">
                        {charName}
                      </span>
                      {active && (
                        <span
                          data-testid={`character-selected-${c.id}`}
                          className="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-bold text-[#e5a93c]"
                        >
                          <Check className="w-3 h-3" />
                          {t.characterSelectedBadge}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#9db1a1] truncate mt-0.5">
                      {charRole} · {charGender}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
