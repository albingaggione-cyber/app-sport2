import { router } from 'expo-router';

/** Écran ouvert directement (page rechargée, notification, retour d'Epeak) : rien derrière, on va au calendrier */
export const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
