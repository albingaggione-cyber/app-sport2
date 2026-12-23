import { useLocalSearchParams } from 'expo-router';
import { ConnexionMail, ModeConnexion } from '../components/ConnexionMail';

export default function Connexion() {
  const { mode } = useLocalSearchParams<{ mode?: ModeConnexion }>();
  return <ConnexionMail mode={mode === 'creer' || mode === 'ajouter' ? mode : 'entrer'} />;
}
