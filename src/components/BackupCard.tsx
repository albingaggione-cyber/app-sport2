import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import React, { useState } from 'react';
import { Alert, Platform, Text } from 'react-native';
import { todayISO } from '../lib/dates';
import { shareTextFile } from '../lib/saveFile';
import { useStore } from '../lib/store';
import { AppData } from '../lib/types';
import { Button, Card, COLORS, Muted, Title } from './ui';

// Sauvegarde de toutes les données dans un fichier, et restauration (nouveau téléphone, app réinstallée,
// version web effacée par l'iPhone). Les clés (coach, Intervals.icu) n'y sont pas : à remettre après.

const KIND = 'at-coach-sauvegarde';

/** Lit une sauvegarde ; null si le fichier n'en est pas une */
export function readBackup(text: string): AppData | null {
  try {
    const b = JSON.parse(text);
    const d = b?.kind === KIND ? b.data : null;
    return d && typeof d.profile === 'object' && Array.isArray(d.sessions) && Array.isArray(d.goals) ? (d as AppData) : null;
  } catch {
    return null;
  }
}

async function pickText(): Promise<string | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  const a = res.canceled ? null : res.assets[0];
  if (!a) return null;
  if (Platform.OS === 'web') return a.file ? a.file.text() : (await fetch(a.uri)).text();
  return new File(a.uri).text();
}

export function BackupCard({ restoreOnly, onRestored }: { restoreOnly?: boolean; onRestored?: () => void }) {
  const { data, update } = useStore();
  const [msg, setMsg] = useState<string | null>(null);

  const save = async () => {
    const ok = await shareTextFile(`at-coach-${todayISO()}.json`, JSON.stringify({ kind: KIND, savedAt: new Date().toISOString(), data: { ...data, compte: undefined } }), 'application/json', 'Enregistrer ma sauvegarde AT coach');
    setMsg(ok ? null : "Ce téléphone ne permet pas d'enregistrer le fichier.");
  };

  const restore = async () => {
    const text = await pickText().catch(() => null);
    if (text === null) return;
    const backup = readBackup(text);
    if (!backup) {
      setMsg("Ce fichier n'est pas une sauvegarde AT coach.");
      return;
    }
    const apply = () => {
      // La connexion à la montre de ce téléphone est gardée : seules les données changent.
      update((d) => ({ ...backup, compte: d.compte, onboarded: true, sync: { ...backup.sync, lastSync: undefined, historyLoaded: false, pushed: d.sync.pushed } }));
      setMsg(`Sauvegarde restaurée : ${backup.sessions.length} séances.`);
      onRestored?.();
    };
    if (restoreOnly) return apply();
    Alert.alert('Remplacer tes données ?', `Tout ce qui est dans l'app sera remplacé par la sauvegarde (${backup.sessions.length} séances).`, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Remplacer', style: 'destructive', onPress: apply },
    ]);
  };

  return (
    <Card>
      <Title>{restoreOnly ? 'Déjà une sauvegarde ?' : 'Sauvegarde'}</Title>
      {!restoreOnly ? <Muted style={{ marginBottom: 10 }}>Toutes tes données dans un fichier, à garder au cas où. Les codes d'accès n'y sont pas.</Muted> : null}
      {!restoreOnly ? <Button label="Enregistrer une sauvegarde" variant="secondary" onPress={save} /> : null}
      <Button label="Restaurer une sauvegarde" variant="ghost" onPress={restore} />
      {msg ? <Text style={{ color: COLORS.muted, fontSize: 13, marginTop: 6 }}>{msg}</Text> : null}
    </Card>
  );
}
