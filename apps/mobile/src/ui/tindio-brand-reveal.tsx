import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Image, Platform, StyleSheet } from "react-native";

import { tindioTheme } from "./theme";
import { useTindioAccessibilityPreferences } from "./tindio-accessibility";

/** Decorative sign-in identity. Never controls startup, routing or readiness. */
export function TindioBrandReveal() {
  const { reduceMotionEnabled } = useTindioAccessibilityPreferences();
  const [progress] = useState(() => new Animated.Value(1));
  const played = useRef(false);

  useEffect(() => {
    if (reduceMotionEnabled || played.current) {
      progress.setValue(1);
      return;
    }
    played.current = true;
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: tindioTheme.motion.duration.deliberate,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
      isInteraction: false,
    });
    animation.start();
    return () => {
      animation.stop();
      progress.setValue(1);
    };
  }, [progress, reduceMotionEnabled]);

  return (
    <Animated.View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.frame,
        {
          opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }),
          transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }],
        },
      ]}
    >
      <Image
        accessible={false}
        source={require("../../assets/branding/tindio-icon-v2-1024.png")}
        style={styles.image}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  frame: { width: 72, height: 72 },
  image: { width: 72, height: 72, borderRadius: tindioTheme.radius.md },
});
