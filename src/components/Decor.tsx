import React, { useId } from 'react';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { goBack } from '../lib/nav';
import type { Sport } from '../lib/types';
import { Tap } from './motion';
import { COLORS, Icon } from './ui';

// Les fonds photo. Le dépôt et le web ont des photos libres (assets/fonds/CREDITS.md) ; l'APK construit avec
// la clé pose à la place les photos Adobe Stock, chiffrées dans assets/fonds.enc (voir scripts/fonds.sh).
export const FONDS = {
  course: require('../../assets/fonds/course.webp'),
  piste: require('../../assets/fonds/piste.webp'),
  velo: require('../../assets/fonds/velo.webp'),
  nage: require('../../assets/fonds/nage.webp'),
  renfo: require('../../assets/fonds/renfo.webp'),
  moi: require('../../assets/fonds/moi.webp'),
  coach: require('../../assets/fonds/coach.webp'),
  tri: require('../../assets/fonds/tri.webp'),
  autre: require('../../assets/fonds/autre.webp'),
};

export const fondDuSport = (sport: Sport): number =>
  ({ run: FONDS.course, bike: FONDS.velo, swim: FONDS.nage, strength: FONDS.renfo, other: FONDS.autre })[sport];

/** Photos du calendrier : l'affiche de la vue Jour (390 × 700), sa vignette, et les bandes de la semaine */
export const SPORT_PHOTOS: Record<Sport, { affiche: number; vignette: number; petite: number; grande: number }> = {
  run: {
    affiche: require('../../assets/fonds/a-course.webp'),
    vignette: require('../../assets/fonds/v-course.webp'),
    petite: require('../../assets/fonds/p-course.webp'),
    grande: require('../../assets/fonds/g-course.webp'),
  },
  bike: {
    affiche: require('../../assets/fonds/a-velo.webp'),
    vignette: require('../../assets/fonds/v-velo.webp'),
    petite: require('../../assets/fonds/p-velo.webp'),
    grande: require('../../assets/fonds/g-velo.webp'),
  },
  swim: {
    affiche: require('../../assets/fonds/a-nage.webp'),
    vignette: require('../../assets/fonds/v-nage.webp'),
    petite: require('../../assets/fonds/p-nage.webp'),
    grande: require('../../assets/fonds/g-nage.webp'),
  },
  strength: {
    affiche: require('../../assets/fonds/a-renfo.webp'),
    vignette: require('../../assets/fonds/v-renfo.webp'),
    petite: require('../../assets/fonds/p-renfo.webp'),
    grande: require('../../assets/fonds/g-renfo.webp'),
  },
  other: {
    affiche: require('../../assets/fonds/a-autre.webp'),
    vignette: require('../../assets/fonds/v-autre.webp'),
    petite: require('../../assets/fonds/p-autre.webp'),
    grande: require('../../assets/fonds/g-autre.webp'),
  },
};

/** Photo de séance, 390 × 760, dessinée pour que le titre se pose à 190 du haut */
const TITLE_AT = 190;
/** `top` : hauteur de l'écran où commence le titre */
export function FondSeance({ source, top, dim = 0 }: { source: number; top: number; dim?: number }) {
  const { width } = useWindowDimensions();
  const k = width / 390;
  const place = { position: 'absolute', left: 0, top: top - TITLE_AT * k, width, height: 760 * k } as const;
  return (
    <>
      <Image source={source} style={place} accessibilityIgnoresInvertColors />
      {dim ? <View pointerEvents="none" style={[place, { backgroundColor: COLORS.bg, opacity: dim }]} /> : null}
    </>
  );
}

/** Lueur bleue derrière un titre */
export function Halo({ top = 0, height = 420, x = '82%', y = '50%' }: { top?: number; height?: number; x?: string; y?: string }) {
  const id = useId().replace(/\W/g, '');
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top, height }}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={id} cx={x} cy={y} rx="78%" ry="50%" fx={x} fy={y}>
            <Stop offset="0" stopColor={COLORS.halo} stopOpacity={0.85} />
            <Stop offset="1" stopColor={COLORS.halo} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** Fond sous l'heure et la batterie, pour les lire quand le contenu défile dessous */
export function VoileHeure() {
  const { top } = useSafeAreaInsets();
  const id = useId().replace(/\W/g, '');
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: top * 1.4 }}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.45" stopColor={COLORS.bg} stopOpacity={0.88} />
            <Stop offset="1" stopColor={COLORS.bg} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** Retour, et une action à droite, posés sur la photo : ils restent en place quand on défile */
export function TopBar({ right }: { right?: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.bar, { top: insets.top + 6 }]}>
      <RoundIcon name="chevronLeft" label="Retour" onPress={goBack} />
      {right}
    </View>
  );
}

export function RoundIcon({ name, label, onPress }: { name: React.ComponentProps<typeof Icon>['name']; label: string; onPress: () => void }) {
  return (
    <Tap onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={styles.round}>
      <Icon name={name} size={22} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: 10, right: 10, flexDirection: 'row', justifyContent: 'space-between' },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(10,17,48,0.62)' },
});
