import React from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { sportInfo } from '../lib/sports';
import type { Sport } from '../lib/types';

// Thème sombre, style sportif
export const COLORS = {
  // Couleurs d'Angers Triathlon (site du club) en thème sombre
  bg: '#141C36',
  card: '#23315F',
  cardAlt: '#2A3767',
  text: '#F5F7FC',
  textSoft: '#DDE2F2',
  muted: '#AEB7D5',
  faint: '#98A2C8', // 4,5:1 au moins, même sur cardAlt
  border: '#3A4880',
  line: '#2C3A6B',
  accent: '#E75D0D', // orange du club : boutons, aujourd'hui, actions
  accentText: '#F58A4E', // orange éclairci pour les textes sur le marine (lisibilité)
  onAccent: '#141C36',
  danger: '#FF5A5F',
  success: '#4ADE80',
  warning: '#F58A4E',
  info: '#38BDF8',
  // Mannequin du renfo
  figure: '#DDE2F2',
  figureFar: '#5F6A98',
  muscle: '#C084FC',
  prop: '#3E4A7E',
  band: '#FB923C',
};

// Titres : Bebas Neue (comme les maquettes AT coach)
export const TITLE_FONT = 'BebasNeue_400Regular';
export const FONT_TITLE = { fontFamily: TITLE_FONT, fontWeight: '400' as const, letterSpacing: 0.6 };

type IconName =
  | 'info'
  | 'calendar'
  | 'chat'
  | 'trophy'
  | 'user'
  | 'lock'
  | 'mail'
  | 'key'
  | 'check'
  | 'spark'
  | 'send'
  | 'plus'
  | 'image'
  | 'x'
  | 'chevronLeft'
  | 'chevronUp'
  | 'chevronDown'
  | 'chevronRight'
  | 'trash'
  | 'link'
  | 'pulse'
  | 'refresh'
  | 'watch'
  | 'play'
  | 'file'
  | 'menu'
  | 'gear'
  | 'chart'
  | 'dumbbell'
  | 'home'
  | 'help'
  | 'list'
  | 'columns'
  | 'pencil';

export function Icon({ name, size = 22, color = COLORS.text, stroke = 2 }: { name: IconName; size?: number; color?: string; stroke?: number }) {
  const p = { stroke: color, strokeWidth: stroke, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'pulse' && <Path d="M3 12h4l3-8 4 16 3-8h4" {...p} />}
      {name === 'refresh' && <Path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" {...p} />}
      {name === 'watch' && (
        <>
          <Rect x={6} y={6} width={12} height={12} rx={3} {...p} />
          <Path d="M9 6l1-3h4l1 3M9 18l1 3h4l1-3M12 10v2.5l1.5 1" {...p} />
        </>
      )}
      {name === 'calendar' && (
        <>
          <Rect x={3} y={5} width={18} height={16} rx={2} {...p} />
          <Path d="M3 10h18M8 3v4M16 3v4" {...p} />
        </>
      )}
      {name === 'chat' && <Path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" {...p} />}
      {name === 'trophy' && <Path d="M8 4h8v6a4 4 0 0 1-8 0V4zM8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 14v4M8 20h8" {...p} />}
      {name === 'user' && (
        <>
          <Circle cx={12} cy={8} r={4} {...p} />
          <Path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" {...p} />
        </>
      )}
      {name === 'lock' && (
        <>
          <Rect x={5} y={11} width={14} height={10} rx={2} {...p} />
          <Path d="M8 11V7a4 4 0 0 1 8 0v4" {...p} />
        </>
      )}
      {name === 'mail' && (
        <>
          <Rect x={3} y={5} width={18} height={14} rx={2} {...p} />
          <Path d="M3.5 7l8.5 6 8.5-6" {...p} />
        </>
      )}
      {name === 'key' && (
        <>
          <Circle cx={8} cy={15} r={4} {...p} />
          <Path d="M11 12l9-9M16 7l3 3" {...p} />
        </>
      )}
      {name === 'check' && <Path d="M4 12l5 5L20 6" {...p} />}
      {name === 'play' && <Path d="M7 4.5l12 7.5-12 7.5z" {...p} fill={color} />}
      {name === 'spark' && <Path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" {...p} />}
      {name === 'send' && <Path d="M5 12h14M13 6l6 6-6 6" {...p} />}
      {name === 'plus' && <Path d="M12 5v14M5 12h14" {...p} />}
      {name === 'x' && <Path d="M6 6l12 12M18 6L6 18" {...p} />}
      {name === 'chevronLeft' && <Path d="M15 5l-7 7 7 7" {...p} />}
      {name === 'chevronUp' && <Path d="M5 15l7-7 7 7" {...p} />}
      {name === 'chevronDown' && <Path d="M5 9l7 7 7-7" {...p} />}
      {name === 'chevronRight' && <Path d="M9 5l7 7-7 7" {...p} />}
      {name === 'trash' && <Path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" {...p} />}
      {name === 'link' && <Path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" {...p} />}
      {name === 'file' && (
        <>
          <Path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" {...p} />
          <Path d="M14 3v5h5M9 13h6M9 17h4" {...p} />
        </>
      )}
      {name === 'list' && (
        <>
          <Path d="M9 6h11M9 12h11M9 18h11" {...p} />
          <Path d="M4 6h.01M4 12h.01M4 18h.01" {...p} strokeWidth={3} />
        </>
      )}
      {name === 'columns' && (
        <>
          <Rect x={3} y={4} width={18} height={16} rx={2} {...p} />
          <Path d="M9 4v16M15 4v16" {...p} />
        </>
      )}
      {name === 'pencil' && <Path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" {...p} />}
      {name === 'menu' && <Path d="M4 7h16M4 12h16M4 17h16" {...p} />}
      {name === 'chart' && <Path d="M4 19V9M10 19V5M16 19v-7M22 19H2" {...p} />}
      {name === 'dumbbell' && <Path d="M6 6v12M18 6v12M3 9v6M21 9v6M6 12h12" {...p} />}
      {name === 'home' && <Path d="M3 21h18M5 21V10l7-5 7 5v11" {...p} />}
      {name === 'help' && (
        <>
          <Circle cx={12} cy={12} r={9} {...p} />
          <Path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6M12 17h.01" {...p} />
        </>
      )}
      {name === 'gear' && (
        <>
          <Circle cx={12} cy={12} r={3} {...p} />
          <Path
            d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7.1 19.7l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
            {...p}
          />
        </>
      )}
      {name === 'info' && (
        <>
          <Circle cx={12} cy={12} r={9} {...p} />
          <Path d="M12 11v6M12 7.5v.5" {...p} />
        </>
      )}
      {name === 'image' && (
        <>
          <Rect x={3} y={4} width={18} height={16} rx={2} {...p} />
          <Circle cx={9} cy={10} r={2} {...p} />
          <Path d="M21 17l-5-5-9 8" {...p} />
        </>
      )}
    </Svg>
  );
}

const GLYPH: Record<Sport, React.ReactNode> = {
  swim: (
    <>
      <Circle cx={17.5} cy={8.5} r={2} />
      <Path d="M6 12.5l5-5 5 5.5M3 16.5c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 3-1.3 4.5 0 3 1.3 4.5 0M3 20.5c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 3-1.3 4.5 0 3 1.3 4.5 0" />
    </>
  ),
  bike: (
    <>
      <Circle cx={6} cy={16} r={3.8} />
      <Circle cx={18} cy={16} r={3.8} />
      <Path d="M6 16l3.5-7.5h6L18 16M9.5 8.5L12.5 16H6M12.5 16l3-7.5L14.5 5.5H17M8 8.5h3" />
    </>
  ),
  run: (
    <>
      <Circle cx={15} cy={4.5} r={1.9} />
      <Path d="M7 10.5l3.5-2.5 3.5 1.5-2.5 5 3.5 2.5v4.5M11.3 15l-2 3.5H5M14 9.5l2 2.5h3" />
    </>
  ),
  strength: <Path d="M7 7v10M17 7v10M3.5 9.5v5M20.5 9.5v5M7 12h10" />,
  other: <Path d="M3 12h4l3-8 4 16 3-8h4" />,
};

/** Pictogramme du sport dans sa couleur : le sport se reconnaît à la forme, pas seulement à la couleur */
export function SportBadge({ sport, size = 38 }: { sport: Sport; size?: number }) {
  const { color } = sportInfo(sport);
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: color + '26', alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        {GLYPH[sport] ?? GLYPH.other}
      </Svg>
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle | ViewStyle[] }) {
  return <View style={[styles.card, style as ViewStyle]}>{children}</View>;
}

export function Title({ children, style }: { children: React.ReactNode; style?: object }) {
  return <Text style={[styles.title, style]}>{children}</Text>;
}

export function H1({ children }: { children: React.ReactNode }) {
  return <Text style={styles.h1}>{children}</Text>;
}

export function Muted({ children, style, numberOfLines }: { children: React.ReactNode; style?: object; numberOfLines?: number }) {
  return (
    <Text style={[styles.muted, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}

export function Body({ children, style, selectable }: { children: React.ReactNode; style?: object; selectable?: boolean }) {
  return (
    <Text selectable={selectable} style={[styles.body, style]}>
      {children}
    </Text>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const bg = variant === 'primary' ? COLORS.accent : variant === 'danger' ? COLORS.danger : variant === 'secondary' ? COLORS.cardAlt : 'transparent';
  const fg = variant === 'primary' ? COLORS.onAccent : variant === 'danger' ? '#fff' : variant === 'ghost' ? COLORS.accentText : COLORS.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        variant === 'secondary' && { borderWidth: 1, borderColor: COLORS.border },
        style,
      ]}
    >
      <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, selected, onPress, color }: { label: string; selected: boolean; onPress: () => void; color?: string }) {
  const c = color ?? COLORS.accent;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.chip, { borderColor: selected ? c : COLORS.border, backgroundColor: selected ? c : COLORS.card }]}
    >
      <Text style={{ color: selected ? COLORS.onAccent : COLORS.textSoft, fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: { label: string } & TextInputProps) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={COLORS.faint}
        accessibilityLabel={label}
        {...props}
        style={[styles.input, props.multiline ? { minHeight: 80, textAlignVertical: 'top' } : null]}
      />
    </View>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  stretch,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  /** Prend toute la largeur, segments de même taille */
  stretch?: boolean;
}) {
  return (
    <View style={[styles.segmented, stretch && { flex: 1 }]}>
      {options.map((o) => (
        <Pressable
          key={o.key}
          onPress={() => onChange(o.key)}
          accessibilityRole="button"
          accessibilityState={{ selected: value === o.key }}
          style={[styles.segment, stretch && { flex: 1 }, value === o.key && styles.segmentActive]}
        >
          <Text style={[styles.segmentText, value === o.key && styles.segmentTextActive]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// Sur le web, la pastille activée a sa propre couleur (sarcelle par défaut)
const WEB_THUMB = { activeThumbColor: COLORS.text } as object;

function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return <Switch value={value} onValueChange={onChange} trackColor={{ true: COLORS.accent, false: COLORS.border }} thumbColor={COLORS.text} accessibilityLabel={label} {...WEB_THUMB} />;
}

/** Ligne de réglage avec un interrupteur */
export function ToggleRow({ title, sub, value, onChange }: { title: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: COLORS.text, fontWeight: '600' }}>{title}</Text>
        {sub ? <Text style={styles.muted}>{sub}</Text> : null}
      </View>
      <Toggle value={value} onChange={onChange} label={title} />
    </View>
  );
}

/** Ligne cliquable qui ouvre un autre écran */
export function LinkRow({ title, sub, onPress }: { title: string; sub?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: COLORS.text, fontWeight: '600' }}>{title}</Text>
        {sub ? <Text style={styles.muted}>{sub}</Text> : null}
      </View>
      <Icon name="chevronRight" size={18} color={COLORS.muted} />
    </Pressable>
  );
}

/** Petit titre de groupe, en capitales, au-dessus d'une liste de réglages */
export function GroupLabel({ children }: { children: React.ReactNode }) {
  return <Text style={styles.groupLabel}>{children}</Text>;
}

/** Liste de lignes groupées dans une carte (séparateurs fins entre les lignes) */
export function Group({ children }: { children: React.ReactNode }) {
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={styles.group}>
      {rows.map((r, i) => (
        <View key={i} style={i ? styles.groupSep : undefined}>
          {r}
        </View>
      ))}
    </View>
  );
}

/** Ligne d'une liste groupée : titre, valeur à droite, chevron si elle ouvre un écran, ou un élément à droite (interrupteur) */
export function Row({
  title,
  sub,
  value,
  valueColor,
  onPress,
  right,
  titleColor,
}: {
  title: string;
  titleColor?: string;
  sub?: string;
  value?: string;
  valueColor?: string;
  onPress?: () => void;
  right?: React.ReactNode;
}) {
  const body = (
    <>
      <View style={{ flex: 1 }}>
        <Text style={{ color: titleColor ?? COLORS.text, fontWeight: '600', fontSize: 15 }}>{title}</Text>
        {sub ? <Text style={[styles.muted, { fontSize: 12, marginTop: 1 }]}>{sub}</Text> : null}
      </View>
      {value ? (
        <Text style={{ color: valueColor ?? COLORS.muted, fontSize: 13, fontWeight: valueColor ? '700' : '400', maxWidth: '50%' }} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {right}
      {onPress ? <Icon name="chevronRight" size={18} color={COLORS.muted} /> : null}
    </>
  );
  if (!onPress) return <View style={styles.row}>{body}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={value ? `${title}, ${value}` : title} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      {body}
    </Pressable>
  );
}

/** Ligne d'une liste groupée avec un interrupteur */
export function SwitchRow({ title, sub, value, onChange }: { title: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row
      title={title}
      sub={sub}
      right={<Toggle value={value} onChange={onChange} label={title} />}
    />
  );
}

const styles = StyleSheet.create({
  groupLabel: { color: COLORS.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', marginTop: 8, marginBottom: 8, marginLeft: 4 },
  group: { backgroundColor: COLORS.card, borderRadius: 16, paddingHorizontal: 14, marginBottom: 12 },
  groupSep: { borderTopWidth: 1, borderTopColor: COLORS.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 10 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  h1: { fontSize: 34, lineHeight: 38, color: COLORS.text, ...FONT_TITLE },
  title: { fontSize: 21, lineHeight: 24, color: COLORS.text, marginBottom: 8, ...FONT_TITLE },
  muted: { color: COLORS.muted, fontSize: 13 },
  body: { color: COLORS.textSoft, fontSize: 15, lineHeight: 22 },
  button: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12, alignItems: 'center', marginVertical: 4, minHeight: 44, justifyContent: 'center' },
  buttonText: { fontWeight: '700', fontSize: 15 },
  chip: { borderWidth: 1, borderRadius: 20, paddingVertical: 7, paddingHorizontal: 12, marginRight: 8, marginBottom: 8 },
  label: { fontSize: 12, fontWeight: '600', color: COLORS.muted, marginBottom: 5 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  segmented: { flexDirection: 'row', backgroundColor: COLORS.card, borderRadius: 10, padding: 3 },
  segment: { paddingVertical: 7, paddingHorizontal: 12, alignItems: 'center', borderRadius: 8 },
  segmentActive: { backgroundColor: '#33427A' },
  segmentText: { color: COLORS.muted, fontWeight: '600', fontSize: 13 },
  segmentTextActive: { color: COLORS.text, fontWeight: '700' },
});
