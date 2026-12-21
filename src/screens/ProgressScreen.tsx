import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { totalsFor, useAppState } from '../AppState';
import { dateKey, dayOfMonth, lastNDays, prettyDate, shortWeekday } from '../dates';
import { Card, CardTitle, colors, Muted, Screen, Stat } from '../ui';

const CHART_HEIGHT = 140;

export default function ProgressScreen() {
  const { profile, days } = useAppState();

  const week = lastNDays(7).map(date => {
    const day = days[date];
    const totals = day ? totalsFor(day) : undefined;
    return {
      date,
      logged: !!day && day.meals.length > 0,
      calories: totals ? Math.round(totals.calories) : 0,
      protein: totals ? Math.round(totals.proteinG) : 0,
      sleep: day?.checkIn.sleepHours,
    };
  });
  const loggedDays = week.filter(d => d.logged);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);
  const avgCalories = avg(loggedDays.map(d => d.calories));
  const avgProtein = avg(loggedDays.map(d => d.protein));
  const avgSleep = avg(week.flatMap(d => (d.sleep !== undefined ? [d.sleep] : [])));

  const weighIns = lastNDays(14).map(date => ({ date, weight: days[date]?.checkIn.weightKg }));

  return (
    <Screen>
      <Card>
        <CardTitle>Last 7 days</CardTitle>
        <View style={styles.stats}>
          <Stat label="Days logged" value={`${loggedDays.length}/7`} />
          <Stat label="Avg calories" value={avgCalories ? String(Math.round(avgCalories)) : '–'} unit={avgCalories ? 'kcal' : undefined} />
        </View>
        <View style={[styles.stats, styles.statsGap]}>
          <Stat label="Avg protein" value={avgProtein ? String(Math.round(avgProtein)) : '–'} unit={avgProtein ? 'g' : undefined} />
          <Stat label="Avg sleep" value={avgSleep ? avgSleep.toFixed(1) : '–'} unit={avgSleep ? 'h' : undefined} />
        </View>
      </Card>

      <Card>
        <CardTitle>Calories per day</CardTitle>
        <CaloriesChart data={week} target={profile.calorieTarget} />
      </Card>

      <Card>
        <CardTitle>Weight, last 14 days</CardTitle>
        <WeightChart data={weighIns} />
      </Card>
    </Screen>
  );
}

function CaloriesChart({ data, target }: { data: { date: string; calories: number }[]; target: number }) {
  const [selected, setSelected] = useState(dateKey());
  const max = Math.max(target * 1.2, ...data.map(d => d.calories), 1);
  const targetY = (target / max) * CHART_HEIGHT;
  const sel = data.find(d => d.date === selected) ?? data[data.length - 1];

  return (
    <View>
      <Text style={styles.readout}>
        <Text style={styles.readoutValue}>{sel.calories} kcal</Text>
        <Text style={styles.readoutLabel}>  {prettyDate(sel.date)}</Text>
      </Text>
      <View style={styles.plot}>
        <View style={[styles.targetLine, { bottom: targetY }]} />
        <Text style={[styles.targetLabel, { bottom: targetY + 2 }]}>Target {target}</Text>
        {data.map(d => {
          const h = (d.calories / max) * CHART_HEIGHT;
          const isSel = d.date === sel.date;
          return (
            <Pressable
              key={d.date}
              style={styles.barSlot}
              onPress={() => setSelected(d.date)}
              accessibilityLabel={`${prettyDate(d.date)}: ${d.calories} kcal`}>
              <View
                style={[
                  styles.bar,
                  { height: Math.max(h, d.calories > 0 ? 3 : 0) },
                  !isSel && styles.barDim,
                ]}
              />
            </Pressable>
          );
        })}
      </View>
      <View style={styles.axis}>
        {data.map(d => (
          <Text key={d.date} style={[styles.axisLabel, d.date === sel.date && styles.axisLabelSel]}>
            {shortWeekday(d.date)}
          </Text>
        ))}
      </View>
    </View>
  );
}

function WeightChart({ data }: { data: { date: string; weight?: number }[] }) {
  const points = data.filter((d): d is { date: string; weight: number } => d.weight !== undefined);
  const [selected, setSelected] = useState<string | undefined>();

  if (points.length === 0) {
    return <Muted>No weigh-ins yet. Add your weight in the daily check-in on the Today tab.</Muted>;
  }

  const ws = points.map(p => p.weight);
  // Dots, not bars: weight doesn't start from zero, so the scale hugs the data with a little padding.
  const lo = Math.floor(Math.min(...ws) - 1);
  const hi = Math.ceil(Math.max(...ws) + 1);
  const y = (w: number) => ((w - lo) / (hi - lo)) * (CHART_HEIGHT - 12) + 6;

  const first = points[0];
  const last = points[points.length - 1];
  const change = Math.round((last.weight - first.weight) * 10) / 10;
  const sel = points.find(p => p.date === selected) ?? last;

  return (
    <View>
      <Text style={styles.readout}>
        <Text style={styles.readoutValue}>{sel.weight} kg</Text>
        <Text style={styles.readoutLabel}>  {prettyDate(sel.date)}</Text>
      </Text>
      {points.length > 1 ? (
        <Muted style={styles.change}>
          {change === 0 ? 'No change' : `${change > 0 ? '+' : '−'}${Math.abs(change)} kg`} since {prettyDate(first.date)}
        </Muted>
      ) : null}
      <View style={styles.plotRow}>
        <View style={styles.yAxis}>
          <Text style={styles.axisLabel}>{hi}</Text>
          <Text style={styles.axisLabel}>{lo}</Text>
        </View>
        <View style={[styles.plot, styles.flex]}>
          <View style={[styles.gridLine, { bottom: CHART_HEIGHT - 1 }]} />
          <View style={[styles.gridLine, styles.gridBottom]} />
          {data.map(d => (
            <Pressable
              key={d.date}
              style={styles.barSlot}
              disabled={d.weight === undefined}
              onPress={() => setSelected(d.date)}
              accessibilityLabel={d.weight !== undefined ? `${prettyDate(d.date)}: ${d.weight} kg` : undefined}>
              {d.weight !== undefined ? (
                <View
                  style={[
                    styles.dot,
                    { bottom: y(d.weight) - 5 },
                    d.date === sel.date && styles.dotSel,
                  ]}
                />
              ) : null}
            </Pressable>
          ))}
        </View>
      </View>
      <View style={[styles.axis, styles.axisIndent]}>
        {data.map((d, i) => (
          <Text key={d.date} style={styles.axisLabel}>
            {i % 2 === 1 ? dayOfMonth(d.date) : ''}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 12 },
  statsGap: { marginTop: 14 },
  readout: { marginBottom: 10 },
  readoutValue: { fontSize: 18, fontWeight: '700', color: colors.text },
  readoutLabel: { fontSize: 14, color: colors.muted },
  change: { marginTop: -6, marginBottom: 10 },
  plotRow: { flexDirection: 'row' },
  yAxis: { width: 30, height: CHART_HEIGHT, justifyContent: 'space-between' },
  plot: {
    height: CHART_HEIGHT,
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  flex: { flex: 1 },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 4 },
  bar: {
    width: '100%',
    maxWidth: 28,
    backgroundColor: colors.primary,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  barDim: { opacity: 0.55 },
  targetLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.muted,
  },
  targetLabel: { position: 'absolute', right: 0, fontSize: 11, color: colors.muted },
  gridLine: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.track },
  gridBottom: { bottom: 0 },
  dot: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.card,
  },
  dotSel: { width: 14, height: 14, borderRadius: 7, marginBottom: -2, backgroundColor: colors.primaryDark },
  axis: { flexDirection: 'row', marginTop: 6 },
  axisIndent: { marginLeft: 30 },
  axisLabel: { flex: 1, textAlign: 'center', fontSize: 11, color: colors.muted },
  axisLabelSel: { color: colors.text, fontWeight: '700' },
});
