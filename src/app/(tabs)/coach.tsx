import { router } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { SessionCard } from '../../components/SessionCard';
import { Button, Card, Chip, COLORS, Field, Muted, Segmented, Title } from '../../components/ui';
import { analyseGoals, GeneratedPlan, generateSessions } from '../../lib/coach';
import { addDays, formatLong, formatShort, startOfWeek, todayISO } from '../../lib/dates';
import { SPORTS } from '../../lib/sports';
import { sortSessions, useStore } from '../../lib/store';
import { Sport } from '../../lib/types';

type Period = 'thisWeek' | 'nextWeek' | '2weeks' | '4weeks';

function periodRange(p: Period): { from: string; to: string } {
  const today = todayISO();
  const nextMonday = addDays(startOfWeek(today), 7);
  switch (p) {
    case 'thisWeek':
      return { from: today, to: addDays(startOfWeek(today), 6) };
    case 'nextWeek':
      return { from: nextMonday, to: addDays(nextMonday, 6) };
    case '2weeks':
      return { from: today, to: addDays(nextMonday, 6) };
    case '4weeks':
      return { from: today, to: addDays(nextMonday, 20) };
  }
}

export default function CoachScreen() {
  const store = useStore();
  const { data } = store;

  // Analyse
  const [question, setQuestion] = useState('');
  const [analysing, setAnalysing] = useState(false);
  const [analysisError, setAnalysisError] = useState('');

  // Génération
  const [period, setPeriod] = useState<Period>('nextWeek');
  const [sports, setSports] = useState<Sport[]>(['bike']);
  const [instructions, setInstructions] = useState('');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const [plan, setPlan] = useState<(GeneratedPlan & { from: string; to: string }) | null>(null);

  const toggleSport = (s: Sport) => setSports((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));

  const runAnalysis = async () => {
    setAnalysing(true);
    setAnalysisError('');
    try {
      const text = await analyseGoals(data, question);
      store.setLastAnalysis(text, todayISO());
      setQuestion('');
    } catch (e) {
      setAnalysisError(e instanceof Error ? e.message : String(e));
    } finally {
      setAnalysing(false);
    }
  };

  const runGeneration = async () => {
    if (!sports.length) return setGenError('Choisis au moins un sport.');
    const range = periodRange(period);
    setGenerating(true);
    setGenError('');
    setPlan(null);
    try {
      const result = await generateSessions(data, { ...range, sports, instructions });
      setPlan({ ...result, ...range });
    } catch (e) {
      setGenError(e instanceof Error ? e.message : String(e));
    } finally {
      setGenerating(false);
    }
  };

  const acceptPlan = () => {
    if (!plan) return;
    store.replaceAiSessions(plan.from, plan.to, plan.sessions);
    setPlan(null);
    router.navigate('/');
  };

  const range = periodRange(period);

  return (
    <ScrollView style={{ backgroundColor: COLORS.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
        <Title>🚴 Créer mes séances</Title>
        <Muted style={{ marginBottom: 10 }}>
          Le coach place tes séances en autonomie autour des séances du club, en fonction de tes objectifs, de ton profil et de tes
          dernières séances (ressenti compris).
        </Muted>
        <Segmented
          options={[
            { key: 'thisWeek', label: 'Cette sem.' },
            { key: 'nextWeek', label: 'Sem. pro' },
            { key: '2weeks', label: '2 sem.' },
            { key: '4weeks', label: '4 sem.' },
          ]}
          value={period}
          onChange={setPeriod}
        />
        <Muted style={{ marginVertical: 8, fontSize: 12 }}>
          Du {formatShort(range.from)} au {formatShort(range.to)}
        </Muted>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {SPORTS.filter((s) => s.key !== 'other').map((s) => (
            <Chip key={s.key} label={`${s.emoji} ${s.label}`} selected={sports.includes(s.key)} color={s.color} onPress={() => toggleSport(s.key)} />
          ))}
        </View>
        <Field
          label="Consignes pour le coach (facultatif)"
          value={instructions}
          onChangeText={setInstructions}
          multiline
          placeholder="Ex : 2 séances vélo max, home trainer en semaine, sortie longue le dimanche"
        />
        <Button label={generating ? 'Le coach réfléchit…' : 'Proposer des séances'} onPress={runGeneration} disabled={generating} />
        {generating ? <ActivityIndicator style={{ marginTop: 8 }} /> : null}
        {genError ? <Text style={{ color: COLORS.danger, marginTop: 8 }}>{genError}</Text> : null}
        <Muted style={{ fontSize: 12, marginTop: 6 }}>Chaque demande au coach coûte quelques centimes sur ton compte Claude API.</Muted>
      </Card>

      {plan ? (
        <Card style={{ borderColor: COLORS.primary }}>
          <Title>Proposition du coach</Title>
          <Text style={{ color: COLORS.text, lineHeight: 21, marginBottom: 10 }}>{plan.summary}</Text>
          {sortSessions(plan.sessions).map((s) => (
            <View key={s.id}>
              <Muted style={{ fontSize: 12, textTransform: 'capitalize' }}>{formatLong(s.date)}</Muted>
              <SessionCard session={s} showDescription />
            </View>
          ))}
          {!plan.sessions.length ? <Muted>Le coach ne propose aucune séance sur cette période.</Muted> : null}
          <Button label="✅ Ajouter au calendrier" onPress={acceptPlan} disabled={!plan.sessions.length} />
          <Muted style={{ fontSize: 12 }}>
            Les anciennes séances « coach IA » encore à faire sur cette période seront remplacées. Les séances du club ne bougent pas.
          </Muted>
          <Button label="Refuser" variant="ghost" onPress={() => setPlan(null)} />
        </Card>
      ) : null}

      <Card>
        <Title>🧠 Analyse & conseils</Title>
        <Muted style={{ marginBottom: 10 }}>
          Le coach analyse tes objectifs et ton niveau, te dit ce qui est réaliste et quels créneaux privilégier. Tu peux aussi lui
          poser une question précise.
        </Muted>
        <Field
          label="Ta question (facultatif)"
          value={question}
          onChangeText={setQuestion}
          multiline
          placeholder="Ex : quelles séances du club privilégier pour passer sous 10'00 au 3000 m ?"
        />
        <Button label={analysing ? 'Analyse en cours…' : question.trim() ? 'Poser la question' : 'Analyser mes objectifs'} onPress={runAnalysis} disabled={analysing} />
        {analysing ? <ActivityIndicator style={{ marginTop: 8 }} /> : null}
        {analysisError ? <Text style={{ color: COLORS.danger, marginTop: 8 }}>{analysisError}</Text> : null}
      </Card>

      {data.lastAnalysis ? (
        <Card>
          <Muted style={{ marginBottom: 6 }}>Dernière réponse du coach ({formatShort(data.lastAnalysis.date)})</Muted>
          <Text selectable style={{ color: COLORS.text, fontSize: 15, lineHeight: 22 }}>
            {data.lastAnalysis.text}
          </Text>
        </Card>
      ) : null}
    </ScrollView>
  );
}
