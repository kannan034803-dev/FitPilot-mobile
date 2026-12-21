import { CameraOptions, ImageLibraryOptions, ImagePickerResponse, launchCamera, launchImageLibrary } from 'react-native-image-picker';

/** A photo the user took or picked, stored in the app's cache. It is read on the phone and never uploaded. */
export interface FoodPhoto {
  uri: string;
}

export type PhotoSource = 'camera' | 'library';

// Photos are shrunk to at most 1280 px: plenty to recognise a dish, and sharp enough for barcodes.
const PHOTO_OPTIONS = {
  mediaType: 'photo',
  maxWidth: 1280,
  maxHeight: 1280,
  quality: 0.8,
} as const;

/** Opens the camera or the photo picker. Resolves null if the user backs out. */
export async function pickFoodPhoto(source: PhotoSource): Promise<FoodPhoto | null> {
  let result: ImagePickerResponse;
  if (source === 'camera') {
    const options: CameraOptions = { ...PHOTO_OPTIONS, cameraType: 'back', saveToPhotos: false };
    result = await launchCamera(options);
  } else {
    const options: ImageLibraryOptions = { ...PHOTO_OPTIONS, selectionLimit: 1 };
    result = await launchImageLibrary(options);
  }

  if (result.didCancel) {
    return null;
  }
  if (result.errorCode) {
    switch (result.errorCode) {
      case 'camera_unavailable':
        throw new Error('No camera is available on this device. Choose a photo instead.');
      case 'permission':
        throw new Error("FitPilot isn't allowed to use the camera. You can allow it in Android settings.");
      default:
        throw new Error(result.errorMessage || "The photo couldn't be opened. Try another one.");
    }
  }
  const uri = result.assets?.[0]?.uri;
  if (!uri) {
    throw new Error("The photo couldn't be opened. Try another one.");
  }
  return { uri };
}
