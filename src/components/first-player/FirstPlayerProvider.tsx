"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  DEFAULT_PLAYER_PICK_MODE_ID,
  getModeSettings,
  getPlayerPickMode,
  loadFirstPlayerPreferences,
  saveFirstPlayerPreferences,
  type FirstPlayerPreferences,
} from "@/lib/first-player/modes";

interface FirstPlayerContextValue {
  isOpen: boolean;
  preferences: FirstPlayerPreferences;
  playerNames: string[];
  openPicker: () => void;
  closePicker: () => void;
  preparePickerAudio: () => void;
  playCountdownTone: () => void;
  playPickSound: () => void;
  setModeId: (modeId: string) => void;
  setModeSetting: (modeId: string, key: string, value: string) => void;
  setPlayerNames: (names: string[]) => void;
}

const FirstPlayerContext = createContext<FirstPlayerContextValue | null>(null);

function playTone(audio: AudioContext, frequency: number, start: number, duration: number) {
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  tone.frequency.value = frequency;
  volume.gain.setValueAtTime(0, start);
  volume.gain.linearRampToValueAtTime(0.045, start + 0.012);
  volume.gain.exponentialRampToValueAtTime(0.001, start + duration - 0.01);
  tone.connect(volume).connect(audio.destination);
  tone.onended = () => volume.disconnect();
  tone.start(start);
  tone.stop(start + duration);
}

export function FirstPlayerProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [preferences, setPreferences] = useState<FirstPlayerPreferences>({
    modeId: DEFAULT_PLAYER_PICK_MODE_ID,
    settings: {},
  });
  const [playerNames, setPlayerNames] = useState<string[]>([]);
  const pickerAudio = useRef<AudioContext | null>(null);

  useEffect(() => {
    setPreferences(loadFirstPlayerPreferences());
  }, []);

  const updatePreferences = useCallback((update: (previous: FirstPlayerPreferences) => FirstPlayerPreferences) => {
    setPreferences((previous) => {
      const next = update(previous);
      saveFirstPlayerPreferences(next);
      return next;
    });
  }, []);

  const preparePickerAudio = useCallback(() => {
    const mode = getPlayerPickMode(preferences.modeId);
    const settings = getModeSettings(preferences, mode.id);
    if (mode.id !== "fingers" || settings.pickerSounds !== "on" || !window.AudioContext) return;

    // Resume from the click that opens the picker or returns from settings.
    try {
      const audio = pickerAudio.current ?? new window.AudioContext();
      pickerAudio.current = audio;
      if (audio.state !== "running") void audio.resume().catch(() => {});
    } catch {
      // Picking still works when audio is unavailable.
    }
  }, [preferences]);

  const playCountdownTone = useCallback(() => {
    const audio = pickerAudio.current;
    if (audio?.state !== "running") return;
    playTone(audio, 659.25, audio.currentTime, 0.15);
  }, []);

  const playPickSound = useCallback(() => {
    const audio = pickerAudio.current;
    if (audio?.state !== "running") return;
    const start = audio.currentTime;
    playTone(audio, 783.99, start, 0.16);
    playTone(audio, 1046.5, start + 0.085, 0.24);
  }, []);

  const openPicker = useCallback(() => {
    preparePickerAudio();
    setIsOpen(true);
  }, [preparePickerAudio]);

  const releasePickerAudio = useCallback(() => {
    const audio = pickerAudio.current;
    pickerAudio.current = null;
    if (audio) void audio.close().catch(() => {});
  }, []);

  useEffect(() => releasePickerAudio, [releasePickerAudio]);

  const closePicker = useCallback(() => {
    releasePickerAudio();
    setIsOpen(false);
  }, [releasePickerAudio]);

  const setModeId = useCallback((modeId: string) => {
    updatePreferences((previous) => ({ ...previous, modeId }));
  }, [updatePreferences]);

  const setModeSetting = useCallback((modeId: string, key: string, value: string) => {
    updatePreferences((previous) => ({
      ...previous,
      settings: {
        ...previous.settings,
        [modeId]: { ...previous.settings[modeId], [key]: value },
      },
    }));
  }, [updatePreferences]);

  const value = useMemo<FirstPlayerContextValue>(() => ({
    isOpen,
    preferences,
    playerNames,
    openPicker,
    closePicker,
    preparePickerAudio,
    playCountdownTone,
    playPickSound,
    setModeId,
    setModeSetting,
    setPlayerNames,
  }), [isOpen, preferences, playerNames, openPicker, closePicker, preparePickerAudio, playCountdownTone, playPickSound, setModeId, setModeSetting]);

  return <FirstPlayerContext.Provider value={value}>{children}</FirstPlayerContext.Provider>;
}

export function useFirstPlayer() {
  const context = useContext(FirstPlayerContext);
  if (!context) throw new Error("useFirstPlayer must be used within FirstPlayerProvider");
  return context;
}

export function useScorecardPlayerNames(names: string[]) {
  const { setPlayerNames } = useFirstPlayer();
  const namesKey = JSON.stringify(names);

  useEffect(() => {
    setPlayerNames(JSON.parse(namesKey));
    return () => setPlayerNames([]);
  }, [namesKey, setPlayerNames]);
}
