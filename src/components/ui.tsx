import React from 'react';
import { Pressable, StyleProp, StyleSheet, Switch, Text, TextInput, TextInputProps, TextStyle, View, ViewStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { sportInfo } from '../lib/sports';
import type { Sport } from '../lib/types';
import { Glider, Tap, useBoxes } from './motion';

// Thème sombre, style sportif
export const COLORS = {
  // « Le Relief » : la nuit marine d'Angers Triathlon, l'orange en touche, le blanc pour agir
  bg: '#0A1130',
  card: '#141F4B',
  cardAlt: '#22306A',
  text: '#F7F9FF',
  textSoft: '#DDE2F2',
  muted: '#B4BEE3',
  faint: '#A3AED6', // 4,5:1 au moins, même sur cardAlt
  border: '#5665A6',
  line: '#26346E',
  accent: '#FF6B1A', // l'orange : aujourd'hui, clé, effort dur, ajouter, envoyer
  accentText: '#FF9152', // orange éclairci pour les textes sur le marine (lisibilité)
  onAccent: '#14100C',
  action: '#F7F9FF', // le bouton principal
  onAction: '#101A42',
  bar: '#4A5FB4', // barres des graphiques
  halo: '#3550B8',
  danger: '#FF5A5F',
  success: '#5BE08A',
  warning: '#FF9152',
  info: '#4CC9F0',
  muscle: '#C99BFF', // le renfo, comme dans sports.ts
};

// Titres : Archivo, italique, noir, étroit (licence OFL, assets/fonts)
export const TITLE_FONT = 'ArchivoTitre';
export const FONT_TITLE = { fontFamily: TITLE_FONT, fontWeight: '400' as const, letterSpacing: 0 };

/** Grand titre ou grand chiffre. La marge à droite évite qu'Android coupe la dernière lettre penchée. */
export function Big({ size, children, style, numberOfLines, tight }: { size: number; tight?: boolean; children: React.ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  return (
    <Text numberOfLines={numberOfLines} maxFontSizeMultiplier={1.3} style={[{ color: COLORS.text, fontSize: size, lineHeight: Math.round(size * (tight ? 0.92 : 1.02)), paddingRight: Math.ceil(size * 0.08), ...FONT_TITLE }, style]}>
      {children}
    </Text>
  );
}

/** Garde « 3 × 8 min » d'un seul tenant quand un grand titre passe à la ligne */
export const glue = (text: string) => text.replace(/(\d+)\s*[x×]\s*(\d+)/g, '$1\u00a0×\u00a0$2').replace(/(\d)\s+(min|km|m|s|h)(?![a-zà-ÿ])/gi, '$1\u00a0$2').replace(/\s+([:?!])/g, '\u00a0$1');

/** Taille d'un grand titre pour qu'il tienne dans `width` sans couper un mot, sur `lines` lignes au plus */
export function fitTitle(text: string, width: number, max: number, lines = 3, min = 26): number {
  const words = text.split(/[ \n]+/);
  const longest = Math.max(1, ...words.map((w) => w.length));
  // Archivo étroit : une lettre fait environ 0,45 fois la taille
  for (let size = max; size > min; size -= 2) {
    const perLine = (width - size * 0.08) / (size * 0.45);
    if (longest > perLine) continue;
    let used = 1;
    let at = 0;
    for (const w of words) {
      if (at && at + 1 + w.length > perLine) {
        used++;
        at = 0;
      }
      at += (at ? 1 : 0) + w.length;
    }
    if (used <= lines) return size;
  }
  return min;
}

type IconName =
  | 'info'
  | 'calendar'
  | 'chat'
  | 'trophy'
  | 'user'
  | 'lock'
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
  const primary = variant === 'primary';
  const fg = primary ? COLORS.onAction : variant === 'danger' ? '#fff' : COLORS.text;
  return (
    <Tap
      wide
      faded={disabled}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={[
        styles.button,
        primary && { minHeight: 54 },
        variant === 'danger' && { backgroundColor: COLORS.danger },
        variant === 'secondary' && { borderWidth: 1, borderColor: COLORS.muted },
        style,
      ]}
    >
      {primary ? <View style={styles.slant} /> : null}
      <Text style={[primary ? styles.buttonMain : styles.buttonText, { color: fg }]}>{label}</Text>
    </Tap>
  );
}

export function Chip({ label, selected, onPress, color }: { label: string; selected: boolean; onPress: () => void; color?: string }) {
  const c = color ?? COLORS.action;
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.chip, { borderColor: selected ? c : COLORS.border, backgroundColor: selected ? c : 'transparent' }]}
    >
      <Text style={{ color: selected ? COLORS.onAction : COLORS.textSoft, fontWeight: '600', fontSize: 14 }}>{label}</Text>
    </Tap>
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
  const { boxes, measure } = useBoxes();
  return (
    <View style={[styles.segmented, stretch && { flex: 1 }]}>
      <Glider box={boxes[value]} style={styles.segmentActive} />
      {options.map((o) => (
        <Pressable
          key={o.key}
          onLayout={measure(o.key)}
          onPress={() => onChange(o.key)}
          accessibilityRole="button"
          accessibilityState={{ selected: value === o.key }}
          style={[styles.segment, stretch && { flex: 1 }]}
        >
          <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.segmentText, value === o.key && styles.segmentTextActive]}>{o.label}</Text>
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
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingVertical: 8, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: COLORS.text, fontWeight: '600' }}>{title}</Text>
        {sub ? <Text style={styles.muted}>{sub}</Text> : null}
      </View>
      <Icon name="chevronRight" size={18} color={COLORS.muted} />
    </Pressable>
  );
}

/** Chiffres en grand, trois par ligne, leur nom dessous */
export function Stats({ items, size = 34, style }: { items: { value: string; label: string; note?: string; noteColor?: string }[]; size?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 16 }, style]}>
      {items.map((x) => (
        <View key={x.label} style={{ width: '33.33%', paddingRight: 6 }} accessible accessibilityLabel={`${x.label} : ${x.value}${x.note ? `, ${x.note}` : ''}`}>
          <Big size={x.value.length > 7 ? size - 6 : size} numberOfLines={1}>
            {x.value}
          </Big>
          <Text style={{ color: COLORS.muted, fontSize: 14, lineHeight: 18 }}>{x.label}</Text>
          {x.note ? <Text style={{ color: x.noteColor ?? COLORS.muted, fontSize: 14, lineHeight: 18, fontWeight: '700' }}>{x.note}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** Ressenti de 1 (facile) à 10 (à bloc), en deux rangées de cases larges */
export function RpeGrid({ value, onChange }: { value?: number | null; onChange: (n: number) => void }) {
  return (
    <View style={{ gap: 8, marginVertical: 8 }}>
      {[0, 5].map((from) => (
        <View key={from} style={{ flexDirection: 'row', gap: 8 }}>
          {[1, 2, 3, 4, 5].map((i) => {
            const n = from + i;
            const sel = value === n;
            return (
              <Tap
                key={n}
                onPress={() => onChange(n)}
                accessibilityRole="button"
                accessibilityLabel={`Ressenti ${n} sur 10`}
                accessibilityState={{ selected: sel }}
                style={[styles.rpe, sel && { backgroundColor: COLORS.accent }]}
              >
                <Big size={25} style={{ color: sel ? COLORS.onAccent : COLORS.text }}>
                  {n}
                </Big>
              </Tap>
            );
          })}
        </View>
      ))}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Muted>1 facile</Muted>
        <Muted>10 à bloc</Muted>
      </View>
    </View>
  );
}

/** Titre de groupe, au-dessus d'une liste */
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
        <Text style={{ color: titleColor ?? COLORS.text, fontWeight: '700', fontSize: 16 }}>{title}</Text>
        {sub ? <Text style={[styles.muted, { marginTop: 1 }]}>{sub}</Text> : null}
      </View>
      {value ? (
        <Text style={{ color: valueColor ?? COLORS.muted, fontSize: 14, fontWeight: valueColor ? '700' : '400', maxWidth: '50%' }} numberOfLines={1}>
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
  rpe: { flex: 1, height: 50, borderRadius: 12, backgroundColor: COLORS.cardAlt, alignItems: 'center', justifyContent: 'center' },
  groupLabel: { color: COLORS.text, fontSize: 24, lineHeight: 26, marginTop: 14, marginBottom: 4, ...FONT_TITLE },
  group: { marginBottom: 14 },
  groupSep: { borderTopWidth: 1, borderTopColor: COLORS.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, paddingVertical: 10 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
  },
  h1: { fontSize: 46, lineHeight: 47, paddingRight: 4, color: COLORS.text, ...FONT_TITLE },
  title: { fontSize: 26, lineHeight: 28, paddingRight: 3, color: COLORS.text, marginBottom: 8, ...FONT_TITLE },
  muted: { color: COLORS.muted, fontSize: 14 },
  body: { color: COLORS.textSoft, fontSize: 15, lineHeight: 22 },
  button: { paddingVertical: 11, paddingHorizontal: 18, borderRadius: 24, alignItems: 'center', marginVertical: 4, minHeight: 46, justifyContent: 'center' },
  // Bouton principal penché, comme les titres
  slant: { position: 'absolute', top: 0, bottom: 0, left: 6, right: 6, borderRadius: 2, backgroundColor: COLORS.action, transform: [{ skewX: '-12deg' }] },
  buttonText: { fontWeight: '700', fontSize: 15, textAlign: 'center' },
  buttonMain: { fontSize: 23, lineHeight: 25, paddingHorizontal: 3, textAlign: 'center', ...FONT_TITLE },
  chip: { borderWidth: 1, borderRadius: 22, minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, marginRight: 8, marginBottom: 8 },
  label: { fontSize: 14, fontWeight: '600', color: COLORS.muted, marginBottom: 5 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 46,
    fontSize: 16,
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  segmented: { flexDirection: 'row', backgroundColor: COLORS.card, borderRadius: 14, padding: 4 },
  segment: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, alignItems: 'center', borderRadius: 11 },
  segmentActive: { top: 4, bottom: 4, borderRadius: 11, backgroundColor: COLORS.cardAlt },
  segmentText: { color: COLORS.muted, fontWeight: '600', fontSize: 15 },
  segmentTextActive: { color: COLORS.text, fontWeight: '700' },
});
