import React from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardTypeOptions,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';

import { useAppState } from './AppState';
import { addDays, dateKey, prettyDate } from './dates';
import { KEY_REJECTED_HELP, KEY_REJECTED_TITLE } from './keyMonitor';

export const colors = {
  bg: '#F4F6F5',
  card: '#FFFFFF',
  text: '#14201B',
  muted: '#5F6E67',
  faint: '#9AA6A0',
  border: '#E1E7E4',
  track: '#E8EEEB',
  primary: '#1F8A5B',
  primaryDark: '#176B47',
  primarySoft: '#E4F3EB',
  accent: '#B45309',
  accentSoft: '#FDF0E1',
  danger: '#B42318',
  dangerSoft: '#FDECEA',
};

export function Screen({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.screenContent}
      keyboardShouldPersistTaps="handled">
      <KeyProblemBanner />
      {children}
    </ScrollView>
  );
}

/** Shown on every tab while NVIDIA is refusing the API key (for example after it expires). */
function KeyProblemBanner() {
  const { keyStatus, checkKey } = useAppState();
  if (keyStatus !== 'rejected') {
    return null;
  }
  return (
    <View style={styles.banner} accessibilityRole="alert">
      <Text style={styles.bannerTitle}>⚠ {KEY_REJECTED_TITLE}</Text>
      <Text style={styles.bannerText}>
        Your NVIDIA API key was rejected and may have expired. AI coaching is paused.
      </Text>
      <View style={styles.bannerActions}>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => Alert.alert(KEY_REJECTED_TITLE, KEY_REJECTED_HELP)}>
          <Text style={styles.bannerLink}>How to fix</Text>
        </Pressable>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={checkKey}>
          <Text style={styles.bannerLink}>Check again</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function CardTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={styles.cardTitleRow}>
      <Text style={styles.cardTitle}>{children}</Text>
      {right}
    </View>
  );
}

export function Muted({ children, style }: { children: React.ReactNode; style?: object }) {
  return <Text style={[styles.muted, style]}>{children}</Text>;
}

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  /** Text shown next to the spinner while loading, e.g. "Asking your coach…". */
  loadingTitle?: string;
  style?: ViewStyle;
}

export function Button({ title, onPress, variant = 'primary', disabled, loading, loadingTitle, style }: ButtonProps) {
  const isPrimary = variant === 'primary';
  const textColor = isPrimary ? '#fff' : variant === 'danger' ? colors.danger : colors.primaryDark;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        isPrimary ? styles.buttonPrimary : styles.buttonSecondary,
        // While loading, keep the button at full strength so the spinner is easy to see.
        loading && isPrimary && styles.buttonPrimaryBusy,
        disabled && !loading && styles.buttonDisabled,
        pressed && styles.buttonPressed,
        style,
      ]}>
      {loading ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={textColor} />
          <Text style={[styles.buttonText, { color: textColor }]}>{loadingTitle ?? 'Please wait…'}</Text>
        </View>
      ) : (
        <Text style={[styles.buttonText, { color: textColor }]}>{title}</Text>
      )}
    </Pressable>
  );
}

/** A clear "working on it" block: big spinner, a message, and an optional hint below. */
export function Working({ message, hint }: { message: string; hint?: string }) {
  return (
    <View style={styles.working} accessibilityRole="progressbar" accessibilityLabel={message}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.workingText}>{message}</Text>
      {hint ? <Text style={styles.workingHint}>{hint}</Text> : null}
    </View>
  );
}

interface FieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  suffix?: string;
  multiline?: boolean;
  autoCapitalize?: 'none' | 'sentences';
  secureTextEntry?: boolean;
}

export function Field({ label, suffix, multiline, ...input }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          {...input}
          multiline={multiline}
          placeholderTextColor={colors.faint}
          style={[styles.input, multiline && styles.inputMultiline]}
        />
        {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
      </View>
    </View>
  );
}

export function Chips<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T | undefined;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.chips}>
      {options.map(o => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[styles.chip, selected && styles.chipSelected]}>
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ProgressBar({ value, max, color = colors.primary }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.min(value / max, 1) : 0;
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

export function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>
        {value}
        {unit ? <Text style={styles.statUnit}> {unit}</Text> : null}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

/** ‹ Today › selector. Can't move past today. */
export function DayPicker({ date, onChange }: { date: string; onChange: (date: string) => void }) {
  const isToday = date === dateKey();
  return (
    <View style={styles.dayPicker}>
      <Pressable
        accessibilityLabel="Previous day"
        hitSlop={12}
        onPress={() => onChange(addDays(date, -1))}
        style={styles.dayArrow}>
        <Text style={styles.dayArrowText}>‹</Text>
      </Pressable>
      <Text style={styles.dayLabel}>{prettyDate(date)}</Text>
      <Pressable
        accessibilityLabel="Next day"
        hitSlop={12}
        disabled={isToday}
        onPress={() => onChange(addDays(date, 1))}
        style={[styles.dayArrow, isToday && styles.dayArrowDisabled]}>
        <Text style={styles.dayArrowText}>›</Text>
      </Pressable>
    </View>
  );
}

/** Parse a numeric text field; empty or invalid gives undefined. Accepts "," as decimal separator. */
export function toNumber(text: string): number | undefined {
  const n = parseFloat(text.replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

export function toText(n: number | undefined): string {
  return n === undefined ? '' : String(n);
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  screenContent: { padding: 16, paddingBottom: 32, gap: 14 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  muted: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  button: { height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  buttonPrimary: { backgroundColor: colors.primary },
  buttonPrimaryBusy: { backgroundColor: colors.primaryDark },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  working: { alignItems: 'center', paddingVertical: 24, gap: 10 },
  workingText: { fontSize: 16, fontWeight: '600', color: colors.text, textAlign: 'center' },
  workingHint: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  banner: {
    backgroundColor: colors.dangerSoft,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#F5C2BC',
    gap: 6,
  },
  bannerTitle: { fontSize: 15, fontWeight: '700', color: colors.danger },
  bannerText: { fontSize: 14, lineHeight: 20, color: colors.text },
  bannerActions: { flexDirection: 'row', gap: 20, marginTop: 2 },
  bannerLink: { fontSize: 14, fontWeight: '700', color: colors.danger, textDecorationLine: 'underline' },
  buttonSecondary: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  buttonDisabled: { opacity: 0.5 },
  buttonPressed: { opacity: 0.85 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  field: { marginBottom: 12 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 6 },
  inputRow: { flexDirection: 'row', alignItems: 'center' },
  input: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 16,
    color: colors.text,
    backgroundColor: '#FAFBFA',
  },
  inputMultiline: { minHeight: 80, paddingTop: 10, textAlignVertical: 'top' },
  suffix: { marginLeft: 8, fontSize: 15, color: colors.muted, minWidth: 32 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipSelected: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { fontSize: 14, color: colors.text },
  chipTextSelected: { color: colors.primaryDark, fontWeight: '600' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.track, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  stat: { flex: 1 },
  statValue: { fontSize: 22, fontWeight: '700', color: colors.text },
  statUnit: { fontSize: 14, fontWeight: '500', color: colors.muted },
  statLabel: { fontSize: 13, color: colors.muted, marginTop: 2 },
  dayPicker: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20 },
  dayArrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dayArrowDisabled: { opacity: 0.3 },
  dayArrowText: { fontSize: 22, lineHeight: 24, color: colors.text },
  dayLabel: { fontSize: 17, fontWeight: '600', color: colors.text, minWidth: 130, textAlign: 'center' },
});
