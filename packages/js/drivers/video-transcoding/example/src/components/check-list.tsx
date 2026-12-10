import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { type Check, runChecks } from '../run-checks';

/** Runs the automated checks on launch. `run.mjs` reads the result file they write. */
export function CheckList() {
  const [checks, setChecks] = useState<Check[]>([]);
  const [status, setStatus] = useState('running');

  useEffect(() => {
    runChecks((check) => setChecks((previous) => [...previous, check])).then(
      (all) => setStatus(all.every((check) => check.ok) ? 'passed' : 'failed'),
      (error: unknown) => setStatus(`failed: ${String(error)}`),
    );
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Automated checks: {status}</Text>
      {checks.map((check) => (
        <Text key={check.name} style={styles.check}>
          {check.ok ? 'PASS' : 'FAIL'} {check.name}
          {'\n'}
          {check.detail}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  title: { fontSize: 14, fontWeight: '600' },
  check: { fontSize: 12, color: '#555' },
});
