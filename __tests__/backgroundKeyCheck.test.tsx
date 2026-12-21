import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { Alert, PermissionsAndroid, Platform } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import NativeKeyWatch from '../specs/NativeKeyWatch';
import { requestNotifications, useBackgroundKeyCheck } from '../src/backgroundKeyCheck';
import type { KeyStatus } from '../src/keyMonitor';

jest.mock('../specs/NativeKeyWatch', () => ({
  __esModule: true,
  default: { configure: jest.fn(), reportKeyStatus: jest.fn(), notificationsEnabled: jest.fn() },
}));

const native = NativeKeyWatch as unknown as {
  configure: jest.Mock;
  reportKeyStatus: jest.Mock;
  notificationsEnabled: jest.Mock;
};

interface ProbeProps {
  apiKey: string;
  status: KeyStatus;
  ready?: boolean;
}

function Probe({ apiKey, status, ready = true }: ProbeProps) {
  useBackgroundKeyCheck(apiKey, 'test/model', status, ready);
  return null;
}

async function mount(props: ProbeProps) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Probe {...props} />);
  });
  return {
    update: (next: ProbeProps) => ReactTestRenderer.act(async () => renderer.update(<Probe {...next} />)),
    unmount: () => ReactTestRenderer.act(async () => renderer.unmount()),
  };
}

let alertSpy: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  native.notificationsEnabled.mockReturnValue(false);
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await AsyncStorage.clear();
});
afterEach(() => jest.restoreAllMocks());

describe('useBackgroundKeyCheck', () => {
  it('tells the background check which key and model to use once the app is ready', async () => {
    const r = await mount({ apiKey: 'key-1', status: 'unchecked', ready: false });
    expect(native.configure).not.toHaveBeenCalled();
    await r.update({ apiKey: 'key-1', status: 'unchecked' });
    expect(native.configure).toHaveBeenLastCalledWith('key-1', 'test/model');
    await r.update({ apiKey: 'key-2', status: 'unchecked' });
    expect(native.configure).toHaveBeenLastCalledWith('key-2', 'test/model');
    await r.unmount();
  });

  it('passes on what the app found, so the user is not told twice', async () => {
    const r = await mount({ apiKey: 'k', status: 'checking' });
    expect(native.reportKeyStatus).not.toHaveBeenCalled();
    await r.update({ apiKey: 'k', status: 'rejected' });
    expect(native.reportKeyStatus).toHaveBeenLastCalledWith('rejected');
    await r.update({ apiKey: 'k', status: 'valid' });
    expect(native.reportKeyStatus).toHaveBeenLastCalledWith('valid');
    await r.unmount();
  });

  it('offers notifications once, after the key is known to work', async () => {
    let r = await mount({ apiKey: 'k', status: 'valid' });
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0][0]).toBe('Get notified if your key stops working?');
    await r.unmount();

    r = await mount({ apiKey: 'k', status: 'valid' });
    expect(alertSpy).toHaveBeenCalledTimes(1);
    await r.unmount();
  });

  it("doesn't offer notifications while the key is rejected, or when they are already on", async () => {
    let r = await mount({ apiKey: 'k', status: 'rejected' });
    await r.unmount();
    native.notificationsEnabled.mockReturnValue(true);
    r = await mount({ apiKey: 'k', status: 'valid' });
    await r.unmount();
    expect(alertSpy).not.toHaveBeenCalled();
  });
});

describe('requestNotifications', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android');
  });

  it('asks Android on version 13 and later', async () => {
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue(34);
    const ask = jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('granted');
    await expect(requestNotifications()).resolves.toBe('granted');
    expect(ask).toHaveBeenCalledWith(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  });

  it('reports when only Android settings can turn notifications on', async () => {
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue(34);
    jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('never_ask_again');
    await expect(requestNotifications()).resolves.toBe('blocked');
  });

  it("doesn't prompt before Android 13, where there is no permission to ask for", async () => {
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue(31);
    const ask = jest.spyOn(PermissionsAndroid, 'request');
    await expect(requestNotifications()).resolves.toBe('blocked');
    expect(ask).not.toHaveBeenCalled();
  });
});
