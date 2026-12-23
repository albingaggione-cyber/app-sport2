import { useVideoPlayer, VideoView } from 'expo-video';
import React, { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { MANNEQUINS } from '../lib/renfo/mannequins';
import { useStore } from '../lib/store';
import { COLORS } from './ui';

/**
 * Le mannequin 3D d'un exercice, femme ou homme selon le profil : départ, arrivée, ou en mouvement.
 * Images et vidéos (4:3, sur fond cardAlt) sont fabriquées par scripts/mannequin3d.
 */
export function Mannequin({ id, width, height, mode = 'anim' }: { id: string; width: number; height: number; mode?: 'anim' | 'depart' | 'arrivee' }) {
  const { data } = useStore();
  const m = MANNEQUINS[id]?.[data.profile.sex === 'F' ? 0 : 1];
  return (
    <View style={{ width, height, backgroundColor: COLORS.cardAlt, overflow: 'hidden' }}>
      {m ? <Image source={mode === 'arrivee' ? m[2] : m[1]} style={{ width, height }} resizeMode="contain" fadeDuration={0} /> : null}
      {m && mode === 'anim' ? <Boucle key={m[0]} source={m[0]} width={width} height={height} /> : null}
    </View>
  );
}

/** La vidéo se pose sur l'image de départ : si le téléphone refuse la lecture automatique, l'image reste */
function Boucle({ source, width, height }: { source: number; width: number; height: number }) {
  const [vue, setVue] = useState(false);
  const player = useVideoPlayer(source, (p) => {
    p.loop = true;
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers'; // ne coupe pas la musique de l'athlète
    p.keepScreenOnWhilePlaying = false;
  });
  // Une fois affichée : sur le web, play() ne fait rien avant
  useEffect(() => player.play(), [player]);
  return (
    <VideoView
      player={player}
      style={{ position: 'absolute', width, height, opacity: vue ? 1 : 0 }}
      nativeControls={false}
      contentFit="contain"
      playsInline
      surfaceType="textureView"
      onFirstFrameRender={() => setVue(true)}
    />
  );
}
