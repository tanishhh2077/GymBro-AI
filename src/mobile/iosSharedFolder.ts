import { Directory, Encoding } from "@capacitor/filesystem";
import { APP_NAME } from "@/core/names";

export const SHARED_FOLDER_NOTE = "About this folder.txt";

const NOTE_TEXT = `${APP_NAME} folder

Files you save here with "Save to Files > On My iPhone > ${APP_NAME}" are kept
on this iPhone. To copy them to a Windows PC by cable, open the Apple Devices
app on the PC, choose Files > ${APP_NAME} and save them to a folder on the PC.

Files in this folder are not uploaded by ${APP_NAME}. But iOS includes this
folder in iCloud Backup when iCloud Backup is on, so delete the files here
once they are on the PC. Deleting the app deletes this folder and everything
in it.
`;

export interface SharedFolderOptions {
  isNative: boolean;
  platform: string;
  fs: {
    stat(options: { path: string; directory: Directory }): Promise<unknown>;
    writeFile(options: { path: string; directory: Directory; data: string; encoding: Encoding }): Promise<unknown>;
  };
  onError?: (message: string) => void;
}

// UIFileSharingEnabled makes Documents user-visible, and iOS backs it up to
// iCloud (Caches is excluded). Capacitor iOS also maps Directory.Data, External,
// ExternalStorage and ExternalCache to Documents, so only this note may write
// there; scripts/ios-video-capture-permissions.test.mjs enforces that.
// Files lists an app's folder under On My iPhone only while its Documents folder
// holds at least one file (Apple DTS, developer forums thread 765329). Without it
// the pilot's "Save to Files" sheet could never offer the app folder.
export async function ensureSharedFolderNote(options: SharedFolderOptions): Promise<void> {
  if (!options.isNative || options.platform !== "ios") return;
  const report = options.onError ?? ((message: string) => console.warn(message));
  try {
    await options.fs.stat({ path: SHARED_FOLDER_NOTE, directory: Directory.Documents });
    return;
  } catch {
    // Missing: write it below.
  }
  try {
    await options.fs.writeFile({ path: SHARED_FOLDER_NOTE, directory: Directory.Documents, data: NOTE_TEXT, encoding: Encoding.UTF8 });
  } catch {
    report(`Could not write the ${APP_NAME} folder note; the folder may not appear in Files until a file is saved there.`);
  }
}
