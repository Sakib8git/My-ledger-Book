import { getApp } from 'firebase/app';
import { deleteObject, getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';

/**
 * Cloud Storage for future profile images and attachments.
 *
 * Not active yet: new Firebase Storage buckets require the Blaze (pay-as-you-go) plan.
 * Once the project is upgraded and the bucket exists, deploy `storage.rules`
 * (`npx firebase deploy --only storage`). The rules only let a user touch files
 * under users/<their uid>/, images or PDFs, at most 5 MB.
 *
 * Nothing imports this module today, so it adds nothing to the app bundle.
 */

const MAX_BYTES = 5 * 1024 * 1024;

export async function uploadProfileImage(uid: string, file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  if (file.size > MAX_BYTES) throw new Error('Images must be smaller than 5 MB.');
  const objectRef = ref(getStorage(getApp()), `users/${uid}/profile/avatar`);
  await uploadBytes(objectRef, file, { contentType: file.type, cacheControl: 'private, max-age=3600' });
  return getDownloadURL(objectRef);
}

export async function deleteProfileImage(uid: string): Promise<void> {
  await deleteObject(ref(getStorage(getApp()), `users/${uid}/profile/avatar`));
}
