import { create } from 'zustand';
import { readSaved, save } from './saved';

interface AudioStore {
  /** Always off at first: sound is only made when somebody asks for it. */
  on: boolean;
  /** 0 to 1. */
  volume: number;
  setOn: (on: boolean) => void;
  setVolume: (volume: number) => void;
}

const VOLUME_KEY = 'twin.volume';
export const DEFAULT_VOLUME = 0.5;
const savedVolume = (): number => {
  const v = Number.parseFloat(readSaved(VOLUME_KEY) ?? '');
  return v >= 0 && v <= 1 ? v : DEFAULT_VOLUME;
};

export const useAudio = create<AudioStore>((set) => ({
  on: false,
  volume: savedVolume(),
  setOn: (on) => set({ on }),
  setVolume: (v) => {
    const volume = Math.min(1, Math.max(0, v));
    save(VOLUME_KEY, String(volume));
    set({ volume });
  },
}));
