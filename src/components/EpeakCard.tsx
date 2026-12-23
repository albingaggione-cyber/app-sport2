import React, { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { connectEpeak, EpeakError } from '../lib/epeak';
import { useCompte } from '../lib/compte';
import { deconnecter } from '../lib/connexions';
import { useStore } from '../lib/store';
import { useSync } from '../lib/sync';
import { Button, Card, COLORS, Icon, Muted, Title } from './ui';

// Séances du club : chacun branche son propre compte Epeak (lecture seule de ses séances cochées)
export function EpeakCard({ showGroupHint = true }: { showGroupHint?: boolean }) {
  const { data } = useStore();
  const sync = useSync();
  const { relire } = useCompte();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async (allSlots = false) => {
    setBusy(true);
    setError(null);
    try {
      if (await connectEpeak(allSlots)) {
        // La connexion part sur le compte, pour les autres appareils
        await relire();
        await sync.refreshConnected();
        sync.syncNow();
      }
    } catch (e) {
      setError(e instanceof EpeakError ? e.message : 'Connexion à Epeak impossible. Réessaie.');
    } finally {
      setBusy(false);
    }
  };

  const last = data.sync.epeakLastSync;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <Icon name="calendar" color={COLORS.accent} size={20} />
        <Title style={{ marginBottom: 0, flex: 1 }}>Séances du club (Epeak)</Title>
        {sync.epeak ? <Text style={{ color: COLORS.success, fontWeight: '700', fontSize: 12 }}>Connecté</Text> : null}
      </View>
      {sync.epeak ? (
        <>
          <Muted style={{ marginBottom: 10 }}>
            {sync.syncing
              ? 'Lecture des séances…'
              : sync.epeakError ??
                [sync.epeakSummary, `Dernière lecture : ${last ? new Date(last).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'jamais'}`]
                  .filter(Boolean)
                  .join(' · ')}
          </Muted>
          {showGroupHint && !data.profile.clubGroup ? (
            <Muted style={{ marginBottom: 10, color: COLORS.warning }}>
              Indique ton groupe au club dans Moi, « Mes infos » : le coach lira la bonne variante des séances.
            </Muted>
          ) : null}
          {error ? <Text style={{ color: COLORS.danger, marginBottom: 8, fontSize: 13 }}>{error}</Text> : null}
          {data.clubPlanning?.slots ? null : (
            <>
              <Muted style={{ marginBottom: 8 }}>Le coach voit seulement tes séances cochées. Montre-lui tout le planning : il te proposera d'abord les créneaux du club, sans rien ajouter à ton calendrier. Réponds « intéressé » sur Epeak à une séance pour qu'il en lise le contenu.</Muted>
              <Button label={busy ? 'Connexion…' : 'Voir tous les créneaux'} disabled={busy} onPress={() => connect(true)} />
            </>
          )}
          <Button label={sync.syncing ? 'Lecture…' : 'Relire maintenant'} variant="secondary" disabled={sync.syncing} onPress={sync.syncNow} />
          <Button
            label="Déconnecter"
            variant="ghost"
            onPress={async () => {
              setError(null);
              try {
                await deconnecter('epeak');
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
              }
              await sync.refreshConnected();
            }}
          />
        </>
      ) : (
        <>
          <Muted style={{ marginBottom: 8, lineHeight: 19 }}>
            Les séances où tu as coché « je participe » sur Epeak, avec leur contenu, arrivent seules dans ton calendrier (3 semaines à
            l'avance). L'app lit seulement tes séances ; elle n'inscrit et ne modifie rien.
          </Muted>
          {error ? <Text style={{ color: COLORS.danger, marginBottom: 8, fontSize: 13 }}>{error}</Text> : null}
          {busy ? <ActivityIndicator color={COLORS.accent} style={{ marginVertical: 10 }} /> : <Button label="Connecter Epeak" onPress={() => connect()} />}
          <Muted style={{ fontSize: 12, marginTop: 4 }}>Tu pourras couper l'accès dans Epeak, Paramètres, « Applications connectées ».</Muted>
        </>
      )}
    </Card>
  );
}
