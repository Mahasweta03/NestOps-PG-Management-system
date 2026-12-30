declare global {
  interface Window {
    /** Added by the NestOps Android app, which shows this site. A browser does not have it. */
    NestOpsApp?: { openFile: (base64: string, mimeType: string, name: string, share: boolean) => void };
  }
}

/** True inside the Android app, which cannot open tabs or download files by itself. */
export const inAndroidApp = () => typeof window !== "undefined" && Boolean(window.NestOpsApp);

/** Hands a file to the phone: opens it in a viewer, or offers to share it. */
export async function giveFileToApp(file: Blob, name: string, share = false) {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  window.NestOpsApp!.openFile(url.slice(url.indexOf(",") + 1), file.type, name, share);
}
