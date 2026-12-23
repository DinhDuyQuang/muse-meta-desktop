/**
 * Shared types for the Telegram worker (TG-01). No Node built-ins.
 */

export interface TelegramAllowedChat {
  chatId: string;
  userId?: string;
  username?: string;
  pairedAt: string;
}

export interface TelegramPairingCode {
  code: string;
  expiresAt: string;
}

export interface TelegramWorkerStatus {
  running: boolean;
  paused: boolean;
  pid?: number;
  botUsername?: string;
  allowedChats: TelegramAllowedChat[];
  pairingCode?: TelegramPairingCode;
  autoStart: boolean;
  lastError?: string;
  activeSessions: number;
}
