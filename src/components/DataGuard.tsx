import React, { useEffect } from 'react';
import { Alert, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { BackupCard } from './BackupCard';
import { Button, Card, COLORS, Muted, Title } from './ui';

/** Affiché à la place de l'app quand les données enregistrées n'ont pas pu être lues : rien n'est écrasé sans accord */
export function LoadFailed() {
  const { retryLoad, startOver } = useStore();
  const insets = useSafeAreaInsets();
  const start = async () => {
    if (await startOver()) return;
    Alert.alert('Impossible de garder une copie', 'Les anciennes données ne peuvent pas être mises de côté : continuer les efface pour de bon.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Continuer quand même', style: 'destructive', onPress: () => startOver(true) },
    ]);
  };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 24 }}>
      <Card>
        <Title>Tes données n'ont pas pu être lues</Title>
        <Muted style={{ marginBottom: 10 }}>Rien n'a été effacé. Réessaie d'abord ; si ça continue, ferme l'app et rouvre-la.</Muted>
        <Button label="Réessayer" onPress={retryLoad} />
        <Button
          label="Repartir de zéro"
          variant="ghost"
          onPress={() =>
            Alert.alert('Repartir de zéro ?', "L'app s'ouvrira vide. Les anciennes données illisibles sont mises de côté sur cet appareil.", [
              { text: 'Annuler', style: 'cancel' },
              { text: 'Repartir de zéro', style: 'destructive', onPress: start },
            ])
          }
        />
      </Card>
      <BackupCard restoreOnly onRestored={start} />
    </ScrollView>
  );
}

/** Prévient quand un changement n'a pas pu être enregistré (stockage plein…) */
export function SaveFailedAlert() {
  const { saveFailed } = useStore();
  useEffect(() => {
    if (saveFailed)
      Alert.alert('Changement non enregistré', "Le stockage de cet appareil est plein ou refuse d'écrire. Libère de la place, puis fais une sauvegarde dans Réglages > Sauvegarde avant de fermer l'app.");
  }, [saveFailed]);
  return null;
}
