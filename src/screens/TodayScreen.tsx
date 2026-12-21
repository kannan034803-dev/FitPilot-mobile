import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { totalsFor, useAppState } from '../AppState';
import { dateKey } from '../dates';
import { CheckIn } from '../types';
import {
  Button,
  Card,
  CardTitle,
  Chips,
  colors,
  DayPicker,
  Field,
  Muted,
  ProgressBar,
  Screen,
  toNumber,
  toText,
} from '../ui';

const ENERGY = [1, 2, 3, 4, 5].map(n => ({ value: n, label: ['Very low', 'Low', 'OK', 'Good', 'Great'][n - 1] }));

export default function TodayScreen() {
  const { profile, getDay, saveCheckIn } = useAppState();
  const [date, setDate] = useState(dateKey());
  const day = getDay(date);
  const totals = totalsFor(day);

  const [weight, setWeight] = useState('');
  const [sleep, setSleep] = useState('');
  const [water, setWater] = useState('');
  const [energy, setEnergy] = useState<number | undefined>();
  const [workout, setWorkout] = useState('');
  const [notes, setNotes] = useState('');
  const [saved, setSaved] = useState(false);

  // Load the form whenever the selected day changes.
  useEffect(() => {
    const c = getDay(date).checkIn;
    setWeight(toText(c.weightKg));
    setSleep(toText(c.sleepHours));
    setWater(toText(c.waterLiters));
    setEnergy(c.energy);
    setWorkout(c.workout ?? '');
    setNotes(c.notes ?? '');
    setSaved(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  const edited = (setter: (v: string) => void) => (v: string) => {
    setter(v);
    setSaved(false);
  };

  const addWater = (liters: number) => {
    const next = Math.round(((toNumber(water) ?? 0) + liters) * 100) / 100;
    setWater(String(next));
    setSaved(false);
  };

  const onSave = () => {
    const checkIn: CheckIn = {
      weightKg: toNumber(weight),
      sleepHours: toNumber(sleep),
      waterLiters: toNumber(water),
      energy,
      workout: workout.trim() || undefined,
      notes: notes.trim() || undefined,
    };
    saveCheckIn(date, checkIn);
    setSaved(true);
  };

  const remaining = profile.calorieTarget - Math.round(totals.calories);
  const greeting = profile.name ? `Hi ${profile.name}` : 'Hi there';

  return (
    <Screen>
      <Text style={styles.greeting}>{greeting}</Text>
      <DayPicker date={date} onChange={setDate} />

      <Card>
        <CardTitle>Calories</CardTitle>
        <View style={styles.calRow}>
          <Text style={styles.calBig}>{Math.round(totals.calories)}</Text>
          <Muted> / {profile.calorieTarget} kcal</Muted>
        </View>
        <ProgressBar value={totals.calories} max={profile.calorieTarget} />
        <Muted style={styles.below}>
          {remaining >= 0 ? `${remaining} kcal left` : `${-remaining} kcal over target`}
        </Muted>

        <View style={styles.macros}>
          <Macro label="Protein" value={totals.proteinG} target={profile.proteinTarget} />
          <Macro label="Carbs" value={totals.carbsG} />
          <Macro label="Fat" value={totals.fatG} />
        </View>
      </Card>

      <Card>
        <CardTitle>Daily check-in</CardTitle>
        <View style={styles.row}>
          <View style={styles.half}>
            <Field label="Weight" value={weight} onChangeText={edited(setWeight)} keyboardType="decimal-pad" suffix="kg" placeholder="e.g. 72.5" />
          </View>
          <View style={styles.half}>
            <Field label="Sleep" value={sleep} onChangeText={edited(setSleep)} keyboardType="decimal-pad" suffix="h" placeholder="e.g. 7.5" />
          </View>
        </View>

        <Field label="Water" value={water} onChangeText={edited(setWater)} keyboardType="decimal-pad" suffix="L" placeholder="e.g. 2" />
        <View style={styles.waterButtons}>
          <Button title="+ 250 ml" variant="secondary" onPress={() => addWater(0.25)} style={styles.waterButton} />
          <Button title="+ 500 ml" variant="secondary" onPress={() => addWater(0.5)} style={styles.waterButton} />
        </View>

        <Text style={styles.label}>Energy</Text>
        <Chips
          options={ENERGY}
          value={energy}
          onChange={v => {
            setEnergy(v);
            setSaved(false);
          }}
        />

        <Field label="Workout" value={workout} onChangeText={edited(setWorkout)} placeholder="e.g. 30 min run, upper body" />
        <Field label="Notes" value={notes} onChangeText={edited(setNotes)} placeholder="How did today feel?" multiline />

        <Button title={saved ? 'Saved ✓' : 'Save check-in'} onPress={onSave} disabled={saved} />
      </Card>
    </Screen>
  );
}

function Macro({ label, value, target }: { label: string; value: number; target?: number }) {
  return (
    <View style={styles.macro}>
      <Text style={styles.macroValue}>
        {Math.round(value)}
        <Text style={styles.macroUnit}>{target ? ` / ${target} g` : ' g'}</Text>
      </Text>
      <Text style={styles.macroLabel}>{label}</Text>
      {target ? <ProgressBar value={value} max={target} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  greeting: { fontSize: 24, fontWeight: '700', color: colors.text },
  calRow: { flexDirection: 'row', alignItems: 'baseline', marginBottom: 10 },
  calBig: { fontSize: 34, fontWeight: '800', color: colors.text },
  below: { marginTop: 8 },
  macros: { flexDirection: 'row', gap: 12, marginTop: 16 },
  macro: { flex: 1, gap: 4 },
  macroValue: { fontSize: 17, fontWeight: '700', color: colors.text },
  macroUnit: { fontSize: 13, fontWeight: '500', color: colors.muted },
  macroLabel: { fontSize: 13, color: colors.muted },
  row: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 6 },
  waterButtons: { flexDirection: 'row', gap: 8, marginTop: -4, marginBottom: 14 },
  waterButton: { flex: 1, height: 40 },
});
