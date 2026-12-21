import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAppState } from '../AppState';
import { builtInFeedback, getDailyFeedback } from '../coach';
import { resolveApiKey } from '../config';
import { dateKey, lastNDays, prettyDate } from '../dates';
import { isKeyRejected } from '../nvidia';
import { CoachFeedback } from '../types';
import { Button, Card, CardTitle, colors, DayPicker, Muted, Screen, Working } from '../ui';

export default function CoachScreen() {
  const { profile, days, getDay, saveFeedback, keyStatus, reportKeyRejected, reportKeyValid } = useAppState();
  const [date, setDate] = useState(dateKey());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const day = getDay(date);
  const hasData = day.meals.length > 0 || Object.keys(day.checkIn).length > 0;
  const hasKey = resolveApiKey(profile).length > 0;

  const ask = async () => {
    setLoading(true);
    setError(undefined);
    try {
      const recentWeights = lastNDays(14).flatMap(d => {
        const w = days[d]?.checkIn.weightKg;
        return w !== undefined ? [{ date: d, weightKg: w }] : [];
      });
      const feedback = await getDailyFeedback(profile, date, day, recentWeights);
      if (feedback.source === 'ai') {
        reportKeyValid();
      }
      saveFeedback(date, feedback);
    } catch (e) {
      if (isKeyRejected(e)) {
        // Still give the user something useful, and raise the key alert/banner.
        reportKeyRejected();
        saveFeedback(date, builtInFeedback(profile, day));
        setError('Your NVIDIA key was rejected, so these are built-in tips for now.');
      } else {
        setError(e instanceof Error ? e.message : 'Something went wrong.');
      }
    } finally {
      setLoading(false);
    }
  };

  const intro = !hasKey
    ? 'Built-in tips are on. Add FITPILOT_NVIDIA_API_KEY to the .env file (or a key on the Profile tab) to get personal feedback from the AI coach.'
    : keyStatus === 'rejected'
    ? "Your NVIDIA key isn't working, so the coach can only give built-in tips until it's replaced."
    : 'The AI coach looks at your food and check-in for the day and tells you what went well and what to try next.';

  return (
    <Screen>
      <DayPicker
        date={date}
        onChange={d => {
          setDate(d);
          setError(undefined);
        }}
      />

      <Card>
        <CardTitle>Your coach</CardTitle>
        <Muted style={styles.intro}>{intro}</Muted>
        {!hasData ? <Muted style={styles.intro}>Log some food or a check-in first for better feedback.</Muted> : null}
        <Button
          title={day.feedback ? 'Refresh feedback' : `Get feedback for ${prettyDate(date).toLowerCase()}`}
          onPress={ask}
          loading={loading}
          loadingTitle="Asking your coach…"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </Card>

      {loading ? (
        <Card>
          <Working
            message="Your coach is reviewing your day…"
            hint="This usually takes a few seconds, sometimes up to a minute."
          />
        </Card>
      ) : day.feedback ? (
        <FeedbackView feedback={day.feedback} />
      ) : null}
    </Screen>
  );
}

function FeedbackView({ feedback }: { feedback: CoachFeedback }) {
  return (
    <>
      <Card>
        <View style={styles.badgeRow}>
          <Text style={styles.badge}>{feedback.source === 'ai' ? 'AI coach' : 'Built-in tips'}</Text>
        </View>
        <Text style={styles.summary}>{feedback.summary}</Text>
      </Card>

      {feedback.wins.length > 0 ? (
        <Card style={styles.winsCard}>
          <CardTitle>What went well</CardTitle>
          {feedback.wins.map((w, i) => (
            <Bullet key={i} text={w} mark="✓" color={colors.primaryDark} />
          ))}
        </Card>
      ) : null}

      {feedback.improvements.length > 0 ? (
        <Card style={styles.improveCard}>
          <CardTitle>What to improve</CardTitle>
          {feedback.improvements.map((w, i) => (
            <Bullet key={i} text={w} mark="→" color={colors.accent} />
          ))}
        </Card>
      ) : null}

      {feedback.tomorrowTip ? (
        <Card>
          <CardTitle>Tip for tomorrow</CardTitle>
          <Text style={styles.body}>{feedback.tomorrowTip}</Text>
        </Card>
      ) : null}
    </>
  );
}

function Bullet({ text, mark, color }: { text: string; mark: string; color: string }) {
  return (
    <View style={styles.bullet}>
      <Text style={[styles.mark, { color }]}>{mark}</Text>
      <Text style={styles.body}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { marginBottom: 14 },
  error: { color: colors.danger, marginTop: 12, fontSize: 14, lineHeight: 20 },
  badgeRow: { flexDirection: 'row', marginBottom: 10 },
  badge: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  summary: { fontSize: 16, lineHeight: 24, color: colors.text },
  winsCard: { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft },
  improveCard: { backgroundColor: colors.accentSoft, borderColor: colors.accentSoft },
  bullet: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  mark: { fontSize: 16, fontWeight: '700', width: 16 },
  body: { flex: 1, fontSize: 15, lineHeight: 22, color: colors.text },
});
