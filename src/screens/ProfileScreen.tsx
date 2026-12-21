import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';

import { useAppState } from '../AppState';
import { backgroundCheckAvailable, useNotificationsEnabled } from '../backgroundKeyCheck';
import { DEFAULT_AI_MODEL, envConfig } from '../config';
import { photoScanAvailable } from '../foodScanner';
import { KeyStatus } from '../keyMonitor';
import { Goal } from '../types';
import { Button, Card, CardTitle, Chips, colors, Field, Muted, Screen, toNumber } from '../ui';

const GOALS: { value: Goal; label: string }[] = [
  { value: 'lose', label: 'Lose weight' },
  { value: 'maintain', label: 'Maintain' },
  { value: 'gain', label: 'Build muscle' },
];

const KEY_STATUS_TEXT: Record<KeyStatus, string> = {
  none: 'No key set. The coach uses built-in tips.',
  checking: 'Checking the key with NVIDIA…',
  unchecked: "Not checked yet (NVIDIA couldn't be reached).",
  valid: '✓ Working',
  rejected: '✕ Rejected. It may have expired or been revoked.',
};

export default function ProfileScreen() {
  const { profile, updateProfile, clearAll, keyStatus, checkKey } = useAppState();
  const [name, setName] = useState(profile.name);
  const [goal, setGoal] = useState<Goal>(profile.goal);
  const [calories, setCalories] = useState(String(profile.calorieTarget));
  const [protein, setProtein] = useState(String(profile.proteinTarget));
  const [apiKey, setApiKey] = useState(profile.apiKey);
  const [aiModel, setAiModel] = useState(profile.aiModel);
  const [saved, setSaved] = useState(false);
  const [checking, setChecking] = useState(false);
  const [notificationsOn, turnOnNotifications] = useNotificationsEnabled();

  // Refresh the form if the profile is replaced (e.g. after clearing data).
  useEffect(() => {
    setName(profile.name);
    setGoal(profile.goal);
    setCalories(String(profile.calorieTarget));
    setProtein(String(profile.proteinTarget));
    setApiKey(profile.apiKey);
    setAiModel(profile.aiModel);
  }, [profile]);

  const recheck = async () => {
    setChecking(true);
    try {
      await checkKey();
    } finally {
      setChecking(false);
    }
  };

  const keySource = profile.apiKey.trim() ? 'key saved on this phone' : 'key from the .env file';

  const edited = (setter: (v: string) => void) => (v: string) => {
    setter(v);
    setSaved(false);
  };

  const save = () => {
    const cal = toNumber(calories);
    const pro = toNumber(protein);
    if (!cal || cal < 800 || cal > 6000) {
      Alert.alert('Check your calorie target', 'Enter a daily target between 800 and 6000 kcal.');
      return;
    }
    if (!pro || pro < 10 || pro > 400) {
      Alert.alert('Check your protein target', 'Enter a daily target between 10 and 400 g.');
      return;
    }
    updateProfile({
      name: name.trim(),
      goal,
      calorieTarget: Math.round(cal),
      proteinTarget: Math.round(pro),
      apiKey: apiKey.trim(),
      aiModel: aiModel.trim(),
    });
    setSaved(true);
  };

  const confirmClear = () =>
    Alert.alert('Delete all data?', 'This removes every meal, check-in and setting from this phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: clearAll },
    ]);

  return (
    <Screen>
      <Card>
        <CardTitle>About you</CardTitle>
        <Field label="Name" value={name} onChangeText={edited(setName)} placeholder="What should the coach call you?" autoCapitalize="sentences" />
        <Text style={styles.label}>Goal</Text>
        <Chips
          options={GOALS}
          value={goal}
          onChange={g => {
            setGoal(g);
            setSaved(false);
          }}
        />
        <Field label="Daily calorie target" value={calories} onChangeText={edited(setCalories)} keyboardType="number-pad" suffix="kcal" />
        <Field label="Daily protein target" value={protein} onChangeText={edited(setProtein)} keyboardType="number-pad" suffix="g" />
      </Card>

      <Card>
        <CardTitle>AI coach</CardTitle>
        <Muted style={styles.help}>
          {envConfig.apiKey
            ? 'Using the NVIDIA API key from the .env file. Enter a key below only to override it on this phone.'
            : 'No key in the .env file. Paste your NVIDIA API key from build.nvidia.com, or leave it empty to use built-in tips.'}
          {' '}When you ask for feedback, that day's food and check-in are sent to NVIDIA.
        </Muted>

        <Text style={styles.label}>Key status</Text>
        <Text style={[styles.status, keyStatus === 'rejected' && styles.statusBad, keyStatus === 'valid' && styles.statusGood]}>
          {KEY_STATUS_TEXT[keyStatus]}
          {keyStatus !== 'none' ? <Text style={styles.statusSource}> ({keySource})</Text> : null}
        </Text>
        {keyStatus !== 'none' ? (
          <Button
            title="Check key"
            variant="secondary"
            onPress={recheck}
            loading={checking}
            loadingTitle="Checking…"
            style={styles.check}
          />
        ) : null}

        {backgroundCheckAvailable && keyStatus !== 'none' ? (
          <>
            <Text style={styles.label}>Key warnings when FitPilot is closed</Text>
            <Muted style={styles.notifyText}>
              {notificationsOn
                ? 'On. FitPilot checks the key every few hours and sends a notification if it stops working.'
                : 'Off. Turn on notifications to be told when the key stops working, even when FitPilot is closed.'}
            </Muted>
            {!notificationsOn ? (
              <Button
                title="Turn on notifications"
                variant="secondary"
                onPress={turnOnNotifications}
                style={styles.check}
              />
            ) : null}
          </>
        ) : null}

        <Field
          label="NVIDIA API key (optional override)"
          value={apiKey}
          onChangeText={edited(setApiKey)}
          placeholder={envConfig.apiKey ? 'Using key from .env' : 'nvapi-...'}
          autoCapitalize="none"
          secureTextEntry
        />
        <Field
          label="Coach model"
          value={aiModel}
          onChangeText={edited(setAiModel)}
          placeholder={envConfig.model || DEFAULT_AI_MODEL}
          autoCapitalize="none"
        />
      </Card>

      <Button title={saved ? 'Saved ✓' : 'Save'} onPress={save} disabled={saved} />
      <Button title="Delete all data" variant="danger" onPress={confirmClear} />

      <Card style={styles.about}>
        <CardTitle>Food photos and barcodes</CardTitle>
        <Muted style={styles.aboutText}>
          {photoScanAvailable
            ? 'Food photos are read on this phone and never uploaded. When a photo shows a barcode, only the ' +
              'barcode number is sent to Open Food Facts to look up the product.'
            : 'Reading food photos is only available in the Android app.'}
        </Muted>
        <Muted style={styles.aboutText}>
          Dish recognition works best on one dish, close up, and knows North American dishes best. The calories it
          fills in are typical values, so check them before you save.
        </Muted>
        <Text style={styles.label}>Data sources</Text>
        <Muted>
          Dish recognition: Google AIY food classifier (Apache License 2.0).{'\n'}
          Nutrition: USDA FoodData Central (public domain).{'\n'}
          Packaged food: Open Food Facts (Open Database License).
        </Muted>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 6 },
  help: { marginBottom: 14 },
  status: { fontSize: 15, fontWeight: '600', color: colors.text, marginBottom: 10 },
  statusGood: { color: colors.primaryDark },
  statusBad: { color: colors.danger },
  statusSource: { fontWeight: '400', color: colors.muted },
  check: { marginBottom: 16 },
  notifyText: { marginBottom: 12 },
  about: { marginTop: 8 },
  aboutText: { marginBottom: 10 },
});
