import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AccessibilityInfo } from "react-native";

type TindioAccessibilityPreferences = {
  reduceMotionEnabled: boolean;
  screenReaderEnabled: boolean;
};

const defaultPreferences: TindioAccessibilityPreferences = {
  reduceMotionEnabled: true,
  screenReaderEnabled: false,
};

const TindioAccessibilityContext = createContext<TindioAccessibilityPreferences>(defaultPreferences);

export function TindioAccessibilityProvider({ children }: { children: ReactNode }) {
  // Default to static presentation until the OS preference is known.
  const [reduceMotionEnabled, setReduceMotionEnabled] = useState(true);
  const [screenReaderEnabled, setScreenReaderEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    let motionChanged = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active && !motionChanged) setReduceMotionEnabled(enabled);
    }).catch(() => { /* Keep the conservative static preference. */ });
    void AccessibilityInfo.isScreenReaderEnabled().then((enabled) => {
      if (active) setScreenReaderEnabled(enabled);
    });

    const reduceMotionSubscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      (enabled) => {
        motionChanged = true;
        if (active) setReduceMotionEnabled(enabled);
      },
    );
    const screenReaderSubscription = AccessibilityInfo.addEventListener(
      "screenReaderChanged",
      setScreenReaderEnabled,
    );

    return () => {
      active = false;
      reduceMotionSubscription.remove();
      screenReaderSubscription.remove();
    };
  }, []);

  const value = useMemo(
    () => ({ reduceMotionEnabled, screenReaderEnabled }),
    [reduceMotionEnabled, screenReaderEnabled],
  );

  return (
    <TindioAccessibilityContext.Provider value={value}>
      {children}
    </TindioAccessibilityContext.Provider>
  );
}

export function useTindioAccessibilityPreferences() {
  return useContext(TindioAccessibilityContext);
}
