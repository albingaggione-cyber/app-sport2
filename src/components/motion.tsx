import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Animated, Easing, Modal, PanResponder, Platform, Pressable, PressableProps, StyleProp, StyleSheet, useWindowDimensions, Vibration, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

// Tous les mouvements de l'app. Plus un geste est fréquent, moins il bouge (règles dans DESIGN.md).

// Réglage du téléphone « réduire les animations » : tout reste, sans déplacement
let less = false;
const subs = new Set<() => void>();
const setLess = (v: boolean) => {
  less = v;
  subs.forEach((f) => f());
};
AccessibilityInfo.isReduceMotionEnabled().then(setLess, () => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', setLess);
export const lessMotion = () => less;
export const useLessMotion = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    lessMotion,
    lessMotion,
  );

const OUT = Easing.out(Easing.cubic);
const IN = Easing.in(Easing.quad);

/** Arrive vite, puis se pose */
export const glide = (v: Animated.Value, toValue: number, duration = 200) => Animated.timing(v, { toValue, duration: less ? 0 : duration, easing: OUT, useNativeDriver: true });
/** Part de plus en plus vite */
export const leave = (v: Animated.Value, toValue: number, duration = 160) => Animated.timing(v, { toValue, duration: less ? 0 : duration, easing: IN, useNativeDriver: true });
/** Dépasse un peu sa place avant de s'y poser */
export const settle = (v: Animated.Value, toValue: number, damping = 21) =>
  less ? glide(v, toValue) : Animated.spring(v, { toValue, stiffness: 270, damping, mass: 1, useNativeDriver: true });

const APressable = Animated.createAnimatedComponent(Pressable);

/** Bouton qui s'écrase sous le doigt puis reprend sa forme. `wide` : il s'étale en largeur */
export function Tap({ style, wide, faded, onPressIn, onPressOut, ...props }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; wide?: boolean; faded?: boolean }) {
  const p = useRef(new Animated.Value(0)).current;
  const still = useLessMotion();
  const base = faded ? 0.45 : 1;
  const flat = StyleSheet.flatten(style) ?? {};
  const to = (pressed: number) => p.interpolate({ inputRange: [0, 1], outputRange: [1, pressed] });
  return (
    <APressable
      {...props}
      onPressIn={(e) => {
        Animated.timing(p, { toValue: 1, duration: 60, useNativeDriver: true }).start();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        // Un appui très bref s'écrase quand même
        Animated.sequence([Animated.timing(p, { toValue: 1, duration: 40, useNativeDriver: true }), settle(p, 0, 14)]).start();
        onPressOut?.(e);
      }}
      style={[
        flat,
        { opacity: p.interpolate({ inputRange: [0, 1], outputRange: [base, base * 0.85], extrapolate: 'clamp' }) },
        still ? null : { transform: [...((flat.transform as ViewStyle['transform'] & object[]) ?? []), { scaleX: to(wide ? 1.012 : 0.9) }, { scaleY: to(wide ? 0.92 : 0.9) }] as never },
      ]}
    />
  );
}

/** Repère de l'onglet choisi : il glisse d'un onglet à l'autre */
export function Glider({ box, style, skew }: { box?: { x: number; width: number }; style: StyleProp<ViewStyle>; skew?: string }) {
  const x = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);
  const at = box?.x;
  useLayoutEffect(() => {
    if (at === undefined) return;
    if (placed.current) settle(x, at).start();
    else x.setValue(at);
    placed.current = true;
  }, [at, x]);
  if (!box) return null;
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, width: box.width, transform: [{ translateX: x }, { skewX: skew ?? '0deg' }] }, style]} />;
}

/** Place de chaque onglet, mesurée, pour `Glider` */
export function useBoxes() {
  const [boxes, setBoxes] = useState<Record<string, { x: number; width: number }>>({});
  const measure = (key: string) => (e: { nativeEvent: { layout: { x: number; width: number } } }) => {
    const { x, width } = e.nativeEvent.layout;
    setBoxes((b) => (b[key]?.x === x && b[key]?.width === width ? b : { ...b, [key]: { x, width } }));
  };
  return { boxes, measure };
}

/** Un relief qui se lève depuis sa ligne de base, à `pivot` du haut */
export function Grow({ height, pivot = height, delay = 0, play = true, children }: { height: number; pivot?: number; delay?: number; play?: boolean; children: React.ReactNode }) {
  const s = useRef(new Animated.Value(play && !less ? 0 : 1)).current;
  useEffect(() => {
    if (!play || less) return;
    const a = Animated.sequence([Animated.delay(delay), Animated.spring(s, { toValue: 1, stiffness: 170, damping: 15, mass: 1, useNativeDriver: true })]);
    a.start();
    return () => a.stop();
    // Une seule fois, à l'ouverture
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!play) return <>{children}</>;
  return (
    <Animated.View style={{ height, transform: [{ translateY: s.interpolate({ inputRange: [0, 1], outputRange: [(pivot - height / 2) * 0.9, 0] }) }, { scaleY: s.interpolate({ inputRange: [0, 1], outputRange: [0.1, 1] }) }] }}>
      {children}
    </Animated.View>
  );
}

/** Arrive en fondu, depuis `from` px plus bas (négatif : d'en haut) */
export function Appear({ delay = 0, from = 10, play = true, style, children }: { delay?: number; from?: number; play?: boolean; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(play ? 0 : 1)).current;
  useEffect(() => {
    if (!play) return;
    const a = Animated.timing(v, { toValue: 1, duration: 200, delay: less ? 0 : delay, easing: OUT, useNativeDriver: true });
    a.start();
    return () => a.stop();
    // Une seule fois, à l'arrivée
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: less ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }] }]}>{children}</Animated.View>;
}

/** Petit rebond quand `on` change (sauf au premier affichage) ; `null` : rien */
export function Pop({ on, size = 1.12, style, children }: { on: string | number | null; size?: number; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    const skip = first.current || on === null || less;
    first.current = false;
    if (skip) return;
    v.setValue(size);
    settle(v, 1, 16).start();
  }, [on, size, v]);
  return <Animated.View style={[style, { transform: [{ scale: v }] }]}>{children}</Animated.View>;
}

/**
 * Séance terminée : le titre recule, bondit, se pose, pendant qu'une bande orange traverse l'écran.
 * Une seconde (deux bandes pour une séance clé), et rien n'attend la fin : on peut toucher tout de suite.
 */
export function Moment({ play, strong, children }: { play: boolean; strong?: boolean; children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const v = useRef(new Animated.Value(0)).current;
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!play) return;
    // Sur iPhone, une vibration dure toujours une demi-seconde : trop long ici
    if (Platform.OS === 'android') Vibration.vibrate(strong ? [0, 40, 90, 70] : 40);
    if (less) return;
    setOn(true);
    v.setValue(0);
    const a = Animated.timing(v, { toValue: 1, duration: strong ? 1300 : 950, easing: Easing.linear, useNativeDriver: true });
    a.start(() => setOn(false));
    return () => a.stop();
  }, [play, strong, v]);
  // Chaque bande accélère, passe, ralentit : les positions suivent une courbe, jamais une vitesse fixe
  const band = (from: number, to: number) =>
    v.interpolate({ inputRange: [0, from, from + (to - from) * 0.25, from + (to - from) * 0.75, to, 1], outputRange: [-1.6 * width, -1.6 * width, -0.9 * width, 0.9 * width, 1.6 * width, 1.6 * width] });
  const scale = v.interpolate({ inputRange: [0, 0.14, 0.34, 0.5, 0.64, 0.8, 1], outputRange: [1, 0.9, 1.12, 0.97, 1.02, 1, 1] });
  return (
    <View>
      {on ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Animated.View style={[styles.band, { width: width * 1.2, transform: [{ translateX: band(0.08, 0.62) }, { skewX: '-12deg' }] }]} />
          {strong ? <Animated.View style={[styles.band, styles.second, { width: width * 1.2, transform: [{ translateX: band(0.3, 0.86) }, { skewX: '-12deg' }] }]} /> : null}
        </View>
      ) : null}
      <Animated.View style={{ transformOrigin: 'left', transform: [{ scale }] }}>{children}</Animated.View>
    </View>
  );
}

/** Fiche qui monte du bas. On la ferme avec la croix, en touchant à côté, ou en la tirant vers le bas par son en-tête */
export function Sheet({ open, onClose, header, children, color }: { open: boolean; onClose: () => void; header: React.ReactNode; children: React.ReactNode; color: string }) {
  const { height } = useWindowDimensions();
  const y = useRef(new Animated.Value(height)).current;
  const [shown, setShown] = useState(false);
  // Le contenu reste affiché pendant que la fiche descend
  const kept = useRef<{ header: React.ReactNode; children: React.ReactNode }>({ header: null, children: null });
  if (open) kept.current = { header, children };
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (open) {
      setShown(true);
      y.setValue(height * 0.6);
      settle(y, 0, 27).start();
    } else leave(y, height, 180).start(({ finished }) => finished && setShown(false));
  }, [open, height, y]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && g.dy > Math.abs(g.dx),
      onPanResponderMove: (_, g) => y.setValue(Math.max(0, g.dy)),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => (g.dy > 90 || g.vy > 0.5 ? close.current() : settle(y, 0, 27).start()),
      onPanResponderTerminate: () => settle(y, 0, 27).start(),
    }),
  ).current;

  return (
    <Modal visible={open || shown} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(5,8,20,0.6)', opacity: y.interpolate({ inputRange: [0, height * 0.6], outputRange: [1, 0], extrapolate: 'clamp' }) }]} />
      <Pressable accessibilityRole="button" style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Fermer" />
      <Animated.View accessibilityViewIsModal style={{ transform: [{ translateY: y }] }}>
        <SafeAreaView edges={['bottom']} style={[styles.sheet, { backgroundColor: color }]}>
          <View {...pan.panHandlers} style={{ paddingTop: 8 }}>
            <View style={styles.handle} />
            {kept.current.header}
          </View>
          {kept.current.children}
        </SafeAreaView>
        {/* Sous la fiche, pour le petit dépassement à l'arrivée */}
        <View style={{ position: 'absolute', left: 0, right: 0, top: '100%', height: 80, backgroundColor: color }} />
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  band: { position: 'absolute', top: 6, bottom: 0, left: 0, backgroundColor: '#FF6B1A' },
  second: { top: '38%', bottom: '30%', backgroundColor: '#4A5FB4' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 18, paddingBottom: 8 },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: '#8794C8', marginBottom: 12 },
});
