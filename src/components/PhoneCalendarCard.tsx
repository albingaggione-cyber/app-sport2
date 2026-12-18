import React, { useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { calendarSupported, clearPhoneCalendar, PickableCalendar, writableCalendars } from '../lib/phoneCalendar';
import { useStore } from '../lib/store';
import { Button, Card, COLORS, Icon, Muted } from './ui';

/** Choix de l'agenda (Google Agenda) qui reçoit les séances */
export function PhoneCalendarCard() {
  const { data, update } = useStore();
  const pc = data.phoneCalendar;
  const [list, setList] = useState<PickableCalendar[] | null>(null);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    if (!calendarSupported) return;
    writableCalendars()
      .then((l) => {
        setList(l);
        setDenied(!l.length);
      })
      .catch(() => setDenied(true));
  }, []);

  if (!calendarSupported) return <Muted>Disponible dans l'app sur le téléphone.</Muted>;

  const choose = (c: PickableCalendar) =>
    update((d) => ({
      ...d,
      // Changement d'agenda : on repart de zéro (les événements de l'ancien sont retirés plus bas)
      phoneCalendar: { calendarId: c.id, calendarName: c.account && c.account !== c.title ? `${c.title} · ${c.account}` : c.title, events: {}, hashes: {} },
    }));

  return (
    <>
      <Card>
        <Muted style={{ lineHeight: 19 }}>
          Tes séances partent dans l'agenda choisi, et suivent chaque changement. Choisis celui de ton compte Google pour les voir dans Google Agenda.
        </Muted>
      </Card>
      {denied ? (
        <Card>
          <Muted style={{ marginBottom: 10 }}>AT coach n'a pas accès à ton agenda.</Muted>
          <Button label="Ouvrir les réglages d'Android" variant="secondary" onPress={() => Linking.openSettings()} />
        </Card>
      ) : null}
      {list?.length ? (
        <View style={{ backgroundColor: COLORS.card, borderRadius: 16, paddingHorizontal: 14, marginBottom: 12 }}>
          {list.map((c, i) => {
            const on = pc?.calendarId === c.id;
            return (
              <Pressable
                key={c.id}
                onPress={async () => {
                  if (on) return;
                  await clearPhoneCalendar(pc);
                  choose(c);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, borderTopWidth: i ? 1 : 0, borderTopColor: COLORS.line }}
              >
                <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.color ?? COLORS.muted }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: COLORS.text, fontWeight: '600', fontSize: 15 }} numberOfLines={1}>
                    {c.title}
                  </Text>
                  {c.account && c.account !== c.title ? (
                    <Muted style={{ fontSize: 12 }} numberOfLines={1}>
                      {c.account}
                    </Muted>
                  ) : null}
                </View>
                {on ? <Icon name="check" size={18} color={COLORS.accentText} stroke={3} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {pc ? (
        <Button
          label="Arrêter l'envoi et retirer les séances"
          variant="ghost"
          onPress={async () => {
            await clearPhoneCalendar(pc);
            update((d) => ({ ...d, phoneCalendar: undefined }));
          }}
        />
      ) : null}
    </>
  );
}
