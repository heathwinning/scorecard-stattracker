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
  prepareCountdownAudio: () => void;
  playCountdownTone: () => void;
  setModeId: (modeId: string) => void;
  setModeSetting: (modeId: string, key: string, value: string) => void;
  setPlayerNames: (names: string[]) => void;
}

const FirstPlayerContext = createContext<FirstPlayerContextValue | null>(null);

export function FirstPlayerProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [preferences, setPreferences] = useState<FirstPlayerPreferences>({
    modeId: DEFAULT_PLAYER_PICK_MODE_ID,
    settings: {},
  });
  const [playerNames, setPlayerNames] = useState<string[]>([]);
  const countdownAudio = useRef<AudioContext | null>(null);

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

  const prepareCountdownAudio = useCallback(() => {
    const mode = getPlayerPickMode(preferences.modeId);
    const settings = getModeSettings(preferences, mode.id);
    if (mode.id !== "fingers" || !(Number(settings.autoStartSeconds) > 0) || settings.countdownSound !== "on") return;
    if (!window.AudioContext) return;

    // Resume from the click that opens the picker or returns from settings.
    try {
      const audio = countdownAudio.current ?? new window.AudioContext();
      countdownAudio.current = audio;
      if (audio.state !== "running") void audio.resume().catch(() => {});
    } catch {
      // The countdown still works when audio is unavailable.
    }
  }, [preferences]);

  const playCountdownTone = useCallback(() => {
    const audio = countdownAudio.current;
    if (audio?.state !== "running") return;

    const start = audio.currentTime;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 659.25;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.045, start + 0.012);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
    tone.connect(volume).connect(audio.destination);
    tone.onended = () => volume.disconnect();
    tone.start(start);
    tone.stop(start + 0.15);
  }, []);

  const openPicker = useCallback(() => {
    prepareCountdownAudio();
    setIsOpen(true);
  }, [prepareCountdownAudio]);

  const releaseCountdownAudio = useCallback(() => {
    const audio = countdownAudio.current;
    countdownAudio.current = null;
    if (audio) void audio.close().catch(() => {});
  }, []);

  useEffect(() => releaseCountdownAudio, [releaseCountdownAudio]);

  const closePicker = useCallback(() => {
    releaseCountdownAudio();
    setIsOpen(false);
  }, [releaseCountdownAudio]);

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
    prepareCountdownAudio,
    playCountdownTone,
    setModeId,
    setModeSetting,
    setPlayerNames,
  }), [isOpen, preferences, playerNames, openPicker, closePicker, prepareCountdownAudio, playCountdownTone, setModeId, setModeSetting]);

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
