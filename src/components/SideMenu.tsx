import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { renfoSettings } from '../lib/renfo/plan';
import { seasonSummary } from '../lib/season';
import { sportInfo } from '../lib/sports';
import { useStore } from '../lib/store';
import { COLORS, FONT_TITLE, Icon } from './ui';

const DAY_SHORT = ['', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.', 'Dim.'];
const hour = (hhmm: string) => hhmm.replace(/^0?(\d{1,2}):(\d{2})$/, (_, h, m) => (m === '00' ? `${h} h` : `${h} h ${m}`));

type IconName = React.ComponentProps<typeof Icon>['name'];

// Le menu latéral du Calendrier : ce qu'on n'ouvre pas tous les jours (plan de saison, renfo, aide, réglages).
export function SideMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useStore();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const panelW = Math.min(320, Math.round(width * 0.82));
  const x = useRef(new Animated.Value(-panelW)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const [visible, setVisible] = useState(open);

  useEffect(() => {
    if (open) {
      setVisible(true);
      Animated.parallel([
        Animated.timing(x, { toValue: 0, duration: 200, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();
    } else if (visible) {
      Animated.parallel([
        Animated.timing(x, { toValue: -panelW, duration: 160, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 0, duration: 160, useNativeDriver: true }),
      ]).start(() => setVisible(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const go = (path: Parameters<typeof router.push>[0]) => {
    onClose();
    router.push(path);
  };

  const s = renfoSettings(data);
  const gym = s.clubGym ? `${DAY_SHORT[s.clubGymDay] ?? ''} ${hour(s.clubGymFrom)}`.trim() : undefined;
  const renfo = sportInfo('strength').color;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(5,8,20,0.6)', opacity: fade }]}>
        <Pressable accessibilityRole="button" style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Fermer le menu" />
      </Animated.View>
      <Animated.View
        style={[styles.panel, { width: panelW, paddingTop: insets.top + 14, paddingBottom: insets.bottom + 10, transform: [{ translateX: x }] }]}
        accessibilityViewIsModal
      >
        <View style={styles.head}>
          <Image source={require('../../assets/icon.png')} style={styles.logo} accessibilityIgnoresInvertColors />
          <View style={{ flex: 1 }}>
            <Text style={styles.brand}>AT coach</Text>
            <Text style={styles.club}>Angers Triathlon</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={10} accessibilityLabel="Fermer le menu" style={{ padding: 6 }}>
            <Icon name="x" color={COLORS.textSoft} />
          </Pressable>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 }}>
          <Section label="Entraînement" />
          <Item icon="chart" color={COLORS.accentText} label="Plan de saison" value={data.season ? seasonSummary(data.season) : 'À faire'} onPress={() => go('/saison')} />
          <Section label="Renfo" />
          <Item icon="play" color={renfo} label="Lancer une séance type" onPress={() => go('/renfo/exercices?voir=seances')} />
          <Item icon="dumbbell" color={renfo} label="Exercices" onPress={() => go('/renfo/exercices?voir=exos')} />
          <Item icon="plus" color={renfo} label="J'ai fait une séance ailleurs" onPress={() => go('/renfo/faite')} />
          <Item icon="home" color={renfo} label="Salle et matériel" value={gym} onPress={() => go('/renfo/reglages')} />
          <Section label="Coach" />
          <Item icon="help" color={COLORS.info} label="Bien se servir du coach" onPress={() => go('/coach-aide')} />
          <Section label="L'app" />
          <Item icon="chat" color={COLORS.accentText} label="Une remarque, une idée ?" onPress={() => go('/remarque')} />
        </ScrollView>

        <View style={styles.foot}>
          <Item icon="gear" color={COLORS.textSoft} label="Réglages" onPress={() => go('/reglages')} />
          <Pressable onPress={() => go('/moi')} accessibilityRole="button" style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
            <View style={styles.avatar}>
              <Text style={{ color: COLORS.onAccent, fontWeight: '800', fontSize: 13 }}>{(data.profile.name || '?').charAt(0).toUpperCase()}</Text>
            </View>
            <Text style={styles.itemText}>Moi</Text>
          </Pressable>
        </View>
      </Animated.View>
    </Modal>
  );
}

function Section({ label }: { label: string }) {
  return <Text style={styles.section}>{label}</Text>;
}

function Item({ icon, color, label, value, onPress }: { icon: IconName; color: string; label: string; value?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
      <Icon name={icon} color={color} size={21} />
      <Text style={styles.itemText} numberOfLines={1}>
        {label}
      </Text>
      {value ? (
        <Text style={styles.value} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: COLORS.card,
    borderTopRightRadius: 22,
    borderBottomRightRadius: 22,
    paddingHorizontal: 12,
    elevation: 12,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, marginBottom: 14 },
  logo: { width: 44, height: 44, borderRadius: 11 },
  brand: { color: COLORS.text, fontSize: 26, lineHeight: 28, ...FONT_TITLE },
  club: { color: COLORS.muted, fontSize: 12 },
  section: { color: COLORS.muted, fontSize: 11, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', marginTop: 14, marginBottom: 4, marginLeft: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 50, paddingHorizontal: 10, borderRadius: 12 },
  pressed: { backgroundColor: COLORS.cardAlt },
  itemText: { color: COLORS.text, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  value: { color: COLORS.muted, fontSize: 12, marginLeft: 'auto', maxWidth: 110 },
  foot: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 8 },
  avatar: { width: 22, height: 22, borderRadius: 7, backgroundColor: COLORS.accent, alignItems: 'center', justifyContent: 'center' },
});
