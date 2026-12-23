import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { api, quand } from '../lib/compte';
import { Remark, remarques } from '../lib/remarques';
import { Card, COLORS, Group, GroupLabel, Icon, Muted, Row, Segmented } from './ui';

export interface Souci {
  id: number;
  date: string;
  type: 'connexion' | 'synchro' | 'coach' | 'app' | 'serveur';
  texte: string;
  /** Vide = pas de compte : `qui` donne alors le début de son adresse */
  personne: string;
  qui: string;
  fois: number;
}

const TYPES: Record<Souci['type'], [string, string]> = {
  connexion: ['Connexion', COLORS.warning],
  synchro: ['Synchro', COLORS.info],
  coach: ['Coach IA', COLORS.muscle],
  app: ["L'app a planté", COLORS.danger],
  serveur: ['Serveur', COLORS.danger],
};

/** Le journal et les remarques, relus toutes les minutes tant que l'écran est ouvert */
export function useSoucis() {
  const [soucis, setSoucis] = useState<Souci[] | null>(null);
  const [retours, setRetours] = useState<Remark[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const relire = useCallback(async () => {
    try {
      const [j, r] = await Promise.all([api<Souci[]>('GET', 'journal'), remarques<Remark[]>()]);
      setSoucis(j);
      setRetours(r);
      setErreur(null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      relire();
      const t = setInterval(relire, 60_000);
      return () => clearInterval(t);
    }, [relire]),
  );
  const faire = (f: () => Promise<unknown>) => f().then(relire, (e) => setErreur(e instanceof Error ? e.message : String(e)));
  return {
    soucis,
    retours,
    erreur,
    regler: (s: Souci) => faire(() => api('DELETE', `journal/${s.id}`)),
    cocher: (r: Remark) => faire(() => remarques({ method: 'PUT', body: JSON.stringify({ nom: r.nom, date: r.date, faite: !r.faite }) })),
  };
}
export type Soucis = ReturnType<typeof useSoucis>;

function Ligne({ etiquette, couleur, tete, texte, action, fait, onPress, onFait }: { etiquette: string; couleur: string; tete: string; texte: string; action: string; fait?: boolean; onPress?: () => void; onFait: () => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: COLORS.line, opacity: fait ? 0.6 : 1 }}>
      <Pressable style={{ flex: 1 }} disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined}>
        <Text style={{ color: COLORS.muted, fontSize: 13, lineHeight: 19 }}>
          <Text style={{ color: couleur, fontWeight: '700' }}>{etiquette}</Text> · {tete}
        </Text>
        <Text selectable={!onPress} style={{ color: COLORS.text, fontSize: 15, lineHeight: 21, marginTop: 2 }}>
          {texte}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${action} : ${texte}`}
        onPress={onFait}
        style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: fait ? COLORS.success : COLORS.border, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name="check" size={18} color={fait ? COLORS.success : COLORS.muted} />
      </Pressable>
    </View>
  );
}

/** Les soucis d'une personne (sa fiche) ou de tout le monde */
export function ListeSoucis({ s, nomDe, id, ouvrir }: { s: Soucis; nomDe: (id: string) => string | undefined; id?: string; ouvrir?: (id: string) => void }) {
  const liste = s.soucis?.filter((x) => !id || x.personne === id) ?? [];
  if (id && !liste.length) return null;
  return (
    <Card>
      <Muted>{liste.length ? 'La coche retire la ligne, elle revient si le souci se reproduit.' : s.soucis ? 'Rien à régler.' : 'Lecture…'}</Muted>
      <View style={{ height: 8 }} />
      {liste.map((x) => (
        <Ligne
          key={x.id}
          etiquette={TYPES[x.type]?.[0] ?? x.type}
          couleur={TYPES[x.type]?.[1] ?? COLORS.text}
          tete={[!id && (nomDe(x.personne) ?? (x.qui ? `sans compte (${x.qui})` : '')), quand(x.date), x.fois > 1 && `${x.fois} fois`].filter(Boolean).join(' · ')}
          texte={x.texte}
          action="Réglé"
          onPress={ouvrir && x.personne ? () => ouvrir(x.personne) : undefined}
          onFait={() => s.regler(x)}
        />
      ))}
    </Card>
  );
}

export function ListeRemarques({ s }: { s: Soucis }) {
  const [vue, setVue] = useState<'nouvelles' | 'faites'>('nouvelles');
  const liste = s.retours?.filter((r) => !!r.faite === (vue === 'faites')) ?? [];
  return (
    <Card>
      <Segmented options={[{ key: 'nouvelles', label: 'À lire' }, { key: 'faites', label: 'Faites' }]} value={vue} onChange={setVue} />
      <View style={{ height: 12 }} />
      {!liste.length ? <Muted>{s.retours ? 'Aucune remarque ici.' : 'Lecture…'}</Muted> : null}
      {liste.map((r) => (
        <Ligne key={r.date + r.nom} etiquette={r.nom} couleur={COLORS.accentText} tete={`${quand(r.date)} · v${r.version}`} texte={r.texte} fait={r.faite} action={r.faite ? 'Remettre à lire' : 'Faite'} onFait={() => s.cocher(r)} />
      ))}
    </Card>
  );
}

/** Les tableaux de bord que l'app ne remplace pas */
export function Ailleurs() {
  const lien = (url: string) => () => Linking.openURL(url);
  return (
    <>
      <GroupLabel>Ailleurs</GroupLabel>
      <Group>
        <Row title="Cloudflare" sub="Le serveur : pannes, nombre de demandes" onPress={lien('https://dash.cloudflare.com')} />
        <Row title="Claude" sub="Crédit restant pour le coach IA" onPress={lien('https://platform.claude.com')} />
        <Row title="Brevo" sub="Les mails de connexion : partis, arrivés, refusés" onPress={lien('https://app.brevo.com')} />
      </Group>
    </>
  );
}
