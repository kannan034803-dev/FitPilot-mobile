import { launchCamera, launchImageLibrary } from 'react-native-image-picker';

import { pickFoodPhoto } from '../src/foodPhoto';

describe('pickFoodPhoto', () => {
  it('returns the chosen photo, without loading its data', async () => {
    (launchImageLibrary as jest.Mock).mockResolvedValueOnce({ assets: [{ uri: 'file:///a.png', type: 'image/png' }] });
    await expect(pickFoodPhoto('library')).resolves.toEqual({ uri: 'file:///a.png' });
    const options = (launchImageLibrary as jest.Mock).mock.calls[0][0];
    expect(options).toMatchObject({ mediaType: 'photo', maxWidth: 1280, maxHeight: 1280, selectionLimit: 1 });
    expect(options.includeBase64).toBeFalsy();
  });

  it('returns null when the user backs out', async () => {
    (launchCamera as jest.Mock).mockResolvedValueOnce({ didCancel: true });
    await expect(pickFoodPhoto('camera')).resolves.toBeNull();
  });

  it('explains a missing camera', async () => {
    (launchCamera as jest.Mock).mockResolvedValueOnce({ errorCode: 'camera_unavailable' });
    await expect(pickFoodPhoto('camera')).rejects.toThrow(/No camera/);
  });

  it('explains a missing camera permission', async () => {
    (launchCamera as jest.Mock).mockResolvedValueOnce({ errorCode: 'permission' });
    await expect(pickFoodPhoto('camera')).rejects.toThrow(/isn't allowed to use the camera/);
  });
});
