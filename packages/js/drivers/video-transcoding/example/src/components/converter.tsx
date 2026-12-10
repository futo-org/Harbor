import {
  TranscodeError,
  type TranscodeResult,
  transcode,
} from '@polycentric/video-transcoding';
import { Asset } from 'expo-asset';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FIXTURES } from '../fixtures';

type Conversion =
  | { status: 'converting' }
  | { status: 'done'; result: TranscodeResult; elapsedMs: number }
  | { status: 'failed'; message: string };

function deleteOutput(result: TranscodeResult) {
  for (const uri of [result.uri, result.thumbnailUri]) {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  }
}

function Video({ uri, aspectRatio }: { uri: string; aspectRatio: number }) {
  const player = useVideoPlayer(uri, (created) => {
    created.loop = true;
    created.muted = true;
    created.play();
  });
  return (
    <VideoView
      player={player}
      nativeControls={false}
      contentFit="contain"
      style={[styles.media, { aspectRatio }]}
    />
  );
}

/** Converts a bundled or picked GIF and shows it next to the video the driver made from it. */
export function Converter() {
  const [sourceUri, setSourceUri] = useState<string>();
  const [conversion, setConversion] = useState<Conversion>();

  const result = conversion?.status === 'done' ? conversion.result : undefined;
  useEffect(() => {
    if (!result) {
      return;
    }
    return () => deleteOutput(result);
  }, [result]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Shows one conversion on launch.
  useEffect(() => {
    void convertFixture(FIXTURES['muybridge-race-horse'] as number);
  }, []);

  async function convert(uri: string) {
    setSourceUri(uri);
    setConversion({ status: 'converting' });
    const started = Date.now();
    try {
      const transcoded = await transcode(uri);
      setConversion({
        status: 'done',
        result: transcoded,
        elapsedMs: Date.now() - started,
      });
    } catch (error) {
      setConversion({
        status: 'failed',
        message:
          error instanceof TranscodeError
            ? `${error.code}: ${error.message}`
            : String(error),
      });
    }
  }

  async function convertFixture(module: number) {
    const asset = Asset.fromModule(module);
    await asset.downloadAsync();
    if (asset.localUri) {
      await convert(asset.localUri);
    }
  }

  async function pickGif() {
    const picked = await DocumentPicker.getDocumentAsync({
      type: 'image/gif',
      copyToCacheDirectory: true,
    });
    const uri = picked.assets?.[0]?.uri;
    if (uri) {
      await convert(uri);
    }
  }

  const busy = conversion?.status === 'converting';

  return (
    <View style={styles.container}>
      <View style={styles.buttons}>
        {Object.entries(FIXTURES).map(([name, module]) => (
          <Pressable
            key={name}
            disabled={busy}
            onPress={() => convertFixture(module)}
            style={styles.button}
          >
            <Text style={styles.buttonText}>{name}</Text>
          </Pressable>
        ))}
        <Pressable
          disabled={busy}
          onPress={pickGif}
          style={[styles.button, styles.primaryButton]}
        >
          <Text style={[styles.buttonText, styles.primaryButtonText]}>
            Pick a GIF
          </Text>
        </Pressable>
      </View>

      {sourceUri && (
        <View>
          <Text style={styles.label}>GIF</Text>
          <Image
            source={{ uri: sourceUri }}
            contentFit="contain"
            style={[
              styles.media,
              { aspectRatio: result ? result.width / result.height : 1.5 },
            ]}
          />
        </View>
      )}

      {conversion?.status === 'converting' && (
        <Text style={styles.label}>Converting</Text>
      )}

      {conversion?.status === 'failed' && (
        <Text style={styles.error}>{conversion.message}</Text>
      )}

      {conversion?.status === 'done' && (
        <View>
          <Text style={styles.label}>Video</Text>
          <Video
            key={conversion.result.uri}
            uri={conversion.result.uri}
            aspectRatio={conversion.result.width / conversion.result.height}
          />
          <Text style={styles.detail}>
            {conversion.result.width}x{conversion.result.height},{' '}
            {conversion.result.frameCount} frames,{' '}
            {conversion.result.durationMs} ms, {conversion.result.byteSize}{' '}
            bytes, converted in {conversion.elapsedMs} ms
          </Text>
          <Text style={styles.label}>Thumbnail</Text>
          <Image
            source={{ uri: conversion.result.thumbnailUri }}
            contentFit="contain"
            style={[
              styles.thumbnail,
              {
                aspectRatio: conversion.result.width / conversion.result.height,
              },
            ]}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 16 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#888',
  },
  primaryButton: { backgroundColor: '#222', borderColor: '#222' },
  buttonText: { fontSize: 14 },
  primaryButtonText: { color: '#fff' },
  label: { fontSize: 12, fontWeight: '600', marginBottom: 4 },
  media: { width: '100%', backgroundColor: '#000' },
  thumbnail: { width: 120, backgroundColor: '#000' },
  detail: { fontSize: 12, marginTop: 4 },
  error: { fontSize: 14, color: '#b00020' },
});
