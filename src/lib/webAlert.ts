import { Alert, AlertButton, Platform } from 'react-native';

// Sur le web, Alert.alert de react-native-web n'affiche rien : les confirmations (supprimer, remplacer…)
// ne marcheraient pas. On les fait passer par window.alert / window.confirm.
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
    const text = [title, message].filter(Boolean).join('\n\n');
    const actions = (buttons ?? []).filter((b) => b.style !== 'cancel');
    const cancel = buttons?.find((b) => b.style === 'cancel');
    if (actions.length <= 1 && !cancel) {
      window.alert(text);
      actions[0]?.onPress?.();
      return;
    }
    // shortcut: au plus 2 choix (annuler / l'action principale), assez pour les confirmations de l'app
    if (window.confirm(text)) actions[actions.length - 1]?.onPress?.();
    else cancel?.onPress?.();
  };
}
