import { ScrollView, StyleSheet, Text } from 'react-native';

import { CheckList } from './src/components/check-list';
import { Converter } from './src/components/converter';

export default function App() {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>GIF to video</Text>
      <Converter />
      <CheckList />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, paddingTop: 80, gap: 24 },
  title: { fontSize: 24, fontWeight: '600' },
});
