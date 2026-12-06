export const CHROME_EXTENSION_ID = 'gkfinimhiikabnogppilgoeadebblfbi';
export const CHROME_NATIVE_HOST = 'app.wavecloud.chrome_bridge';
export interface ChromeBridgeStatus { installed: boolean; paired: boolean; extensionId: string; extensionPath: string; lastSync: number | null; message: string; pairingCode?: string; expiresAt?: number; pendingAccount?: { id: number; username: string }; experimentalRenewalEnabled: false; }
