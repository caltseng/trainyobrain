import { useId, useState } from 'react';
import { arrayChoicePresets, arrayMaximumPresets, isArrayChoiceCount, isArrayMaximum, type ArraySettings } from './array-multiply.ts';
import { levels, modes, type Level, type Mode } from './board.ts';
import { fractionLevels, isFractionLevel, type FractionLevel } from './fraction-sprint.ts';
import { bondLayouts, bondMaximumPresets, isBondLayout, type BondSettings } from './number-bonds.ts';
import type { BoardSettings } from './profile.ts';
import { addendCounts, defaultQuicksumSettings, largestMaximum } from './quicksum.ts';
import { frameModes, isFrameMode, type FrameMode, type FrameSize } from './ten-frame.ts';
import { maxWordLength, minWordLength } from './wordmix.ts';
import { isPicturePickChoices, picturePickChoiceCounts, type PicturePickChoices } from './picture-pick.ts';
import { difficultyLabels } from './lobby-difficulty.ts';

export function PicturePickSettings({ value, onChange }: { value: PicturePickChoices; onChange: (value: PicturePickChoices) => void }) {
  return <label>
    Difficulty
    <select value={value} onChange={(event) => {
      const count = Number(event.target.value);
      if (!isPicturePickChoices(count)) throw new Error(`Unknown Picture Pick choice count: ${count}`);
      onChange(count);
    }}>
      {picturePickChoiceCounts.map((count, index) =>
        <option key={count} value={count}>{difficultyLabels[index]} - {count} word choices</option>)}
    </select>
  </label>;
}

export function ArrayMultiplySettings({ value, onChange }: { value: ArraySettings; onChange: (changes: Partial<ArraySettings>) => void }) {
  return (
    <>
      <label>
        Max number
        <select value={value.maximum} onChange={(event) => {
          const maximum = Number(event.target.value);
          if (!isArrayMaximum(maximum)) throw new Error(`Unknown Array Multiply maximum: ${maximum}`);
          onChange({ maximum });
        }}>
          {arrayMaximumPresets.map((maximum) => <option key={maximum}>{maximum}</option>)}
        </select>
      </label>
      <label>
        Answer choices
        <select value={value.choiceCount} onChange={(event) => {
          const choiceCount = Number(event.target.value);
          if (!isArrayChoiceCount(choiceCount)) throw new Error(`Unknown Array Multiply choice count: ${choiceCount}`);
          onChange({ choiceCount });
        }}>
          {arrayChoicePresets.map((count) => <option key={count}>{count}</option>)}
        </select>
      </label>
    </>
  );
}

export function FractionLevelSettings({ value, onChange }: { value: FractionLevel; onChange: (value: FractionLevel) => void }) {
  return <label>
    Difficulty
    <select value={value} onChange={(event) => {
      const next = event.target.value;
      if (!isFractionLevel(next)) throw new Error(`Unknown Fraction Sprint difficulty: ${next}`);
      onChange(next);
    }}>
      {Object.entries(fractionLevels).map(([level, { label, hint }]) =>
        <option key={level} value={level}>{label} - {hint}</option>)}
    </select>
  </label>;
}

export function WordMixSettings({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <label>
      Max letters
      <select value={value} onChange={(event) => onChange(Number(event.target.value))}>
        <NumberOptions min={minWordLength} max={maxWordLength} />
      </select>
    </label>
  );
}
import { NumberOptions } from './NumberOptions.tsx';

type FrameSettings = { mode: FrameMode; size: FrameSize };
type QuicksumSettings = typeof defaultQuicksumSettings;

export function GridSettings({ value, onChange }: { value: BoardSettings; onChange: (changes: Partial<BoardSettings>) => void }) {
  return (
    <>
      <label>
        Difficulty
        <select value={value.level} onChange={(event) => onChange({ level: event.target.value as Level })}>
          {Object.entries(levels).map(([id, level]) => (
            <option key={id} value={id}>{level.label} ({level.size}&times;{level.size})</option>
          ))}
        </select>
      </label>
      <label>
        Board mode
        <select value={value.mode} onChange={(event) => onChange({ mode: event.target.value as Mode })}>
          {Object.entries(modes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label>
        Play style
        <select value={value.timed ? 'timed' : 'practice'} onChange={(event) => onChange({ timed: event.target.value === 'timed' })}>
          <option value="practice">Practice</option>
          <option value="timed">Timed challenge</option>
        </select>
      </label>
    </>
  );
}

export function SoundToggle({ enabled, onChange }: { enabled: boolean; onChange: (enabled: boolean) => void }) {
  return (
    <button type="button" className="icon-button sound-toggle" role="switch" aria-checked={enabled}
      aria-label="Sound" onClick={() => onChange(!enabled)}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 4 6 8H3v8h3l5 4z" />
        {enabled ? <path d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12" /> : <path d="m15 9 6 6m0-6-6 6" />}
      </svg>
    </button>
  );
}

export function FrameSettings({ value, onChange }: { value: FrameSettings; onChange: (changes: Partial<FrameSettings>) => void }) {
  return (
    <>
      <label>
        Frame size
        <select value={value.size} onChange={(event) => {
          const size = Number(event.target.value);
          if (size !== 5 && size !== 10) throw new Error(`Unknown frame size: ${size}`);
          onChange({ size });
        }}>
          <option value="5">Five-frame</option>
          <option value="10">Ten-frame</option>
        </select>
      </label>
      <label>
        Question
        <select value={value.mode} onChange={(event) => {
          const mode = event.target.value;
          if (!isFrameMode(mode)) throw new Error(`Unknown frame mode: ${mode}`);
          onChange({ mode });
        }}>
          {Object.entries(frameModes).map(([id, label]) => (
            <option key={id} value={id}>{id === 'missing' ? `Missing from ${value.size}` : label}</option>
          ))}
        </select>
      </label>
    </>
  );
}

export function BondSettings({ value, onChange }: { value: BondSettings; onChange: (settings: BondSettings) => void }) {
  return (
    <>
      <label>
        Tiles to show
        <select value={value.tiles} onChange={(event) => onChange({ ...value, tiles: Number(event.target.value) })}>
          {[3, 4, 5, 6, 7, 8].map((tiles) => <option key={tiles}>{tiles}</option>)}
        </select>
      </label>
      <BondMaximum value={value.maximum} onChange={(maximum) => onChange({ ...value, maximum })} />
      <label>
        Layout
        <select value={value.layout} onChange={(event) => {
          const layout = event.target.value;
          if (!isBondLayout(layout)) throw new Error(`Unknown Number Bonds layout: ${layout}`);
          onChange({ ...value, layout });
        }}>
          {Object.entries(bondLayouts).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
    </>
  );
}

export function QuicksumSettings({ value, onChange }: { value: QuicksumSettings; onChange: (settings: QuicksumSettings) => void }) {
  return (
    <>
      <label>
        Numbers to add
        <select value={value.addends} onChange={(event) => onChange({ ...value, addends: Number(event.target.value) })}>
          {addendCounts.map((count) => <option key={count}>{count}</option>)}
        </select>
      </label>
      <Maximum value={value.maximum} min={1} max={largestMaximum} onChange={(maximum) => onChange({ ...value, maximum })} />
    </>
  );
}

function BondMaximum({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const name = useId();
  const [chosenCustom, setChosenCustom] = useState(false);
  const custom = chosenCustom || !bondMaximumPresets.includes(value);
  return (
    <fieldset className="max-picker">
      <legend>Maximum number</legend>
      <div className="max-choices">
        {bondMaximumPresets.map((preset) => (
          <label key={preset}>
            <input type="radio" name={name} checked={!custom && value === preset} onChange={() => {
              setChosenCustom(false);
              onChange(preset);
            }} />
            <span>{preset}</span>
          </label>
        ))}
        <label>
          <input type="radio" name={name} checked={custom} onChange={() => setChosenCustom(true)} />
          <span>Custom</span>
        </label>
      </div>
      {custom && (
        <label>
          Custom maximum
          <select value={value} onChange={(event) => onChange(Number(event.target.value))}>
            <NumberOptions min={3} max={100} />
          </select>
        </label>
      )}
    </fieldset>
  );
}

function Maximum({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (value: number) => void }) {
  return (
    <label>
      Maximum number
      <select value={value} onChange={(event) => onChange(Number(event.target.value))}>
        <NumberOptions min={min} max={max} />
      </select>
    </label>
  );
}
