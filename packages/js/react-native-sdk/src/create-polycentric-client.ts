import 'react-native-get-random-values';
import { PolycentricClient } from '@polycentric/js-sdk';
import {
  type CreatePolycentricClientConfig,
  createBatchingLogSink,
  normalizeDatabaseName,
} from './create-polycentric-client.shared';
import { createExpoSecureStorage } from './datastore/expo-secure-storage/secure-storage';
import { createReactNativeStorageDriver } from './datastore/expo-sqlite';
import { createReactNativeFileStoreDriver } from './filestore/expo-file-system';
import { PolycentricCore, setLogger } from './generated/rn/polycentric_core';

let loggerInstalled = false;
function installConsoleLogger() {
  if (loggerInstalled) return;
  loggerInstalled = true;
  setLogger(createBatchingLogSink());
}

export async function createPolycentricClient(
  config: CreatePolycentricClientConfig = {},
): Promise<PolycentricClient> {
  installConsoleLogger();

  const databaseName = normalizeDatabaseName(config.databaseName);

  return PolycentricClient.create({
    core: new PolycentricCore(),
    storageDriver: await createReactNativeStorageDriver(databaseName),
    filestoreDriver: await createReactNativeFileStoreDriver(
      `${databaseName}-blobs`,
    ),
    secureStorage: await createExpoSecureStorage(),
    seedServers: config.seedServers,
    application: config.application,
  });
}
