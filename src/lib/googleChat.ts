export const GOOGLE_CHAT_CONSOLE_URL =
  'https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=herculian-subset-fkpm1';

export interface GoogleChatSpace {
  name: string;
  displayName?: string;
  spaceType?: string;
  type?: string;
  spaceThreadingState?: string;
}

export interface GoogleChatMessage {
  name: string;
  text?: string;
  createTime?: string;
  sender?: {
    name?: string;
    displayName?: string;
    type?: string;
  };
}

export class GoogleChatApiError extends Error {
  status: number;
  isAppNotConfigured: boolean;
  isAuthError: boolean;
  consoleUrl?: string;

  constructor(
    message: string,
    status: number,
    options?: { isAppNotConfigured?: boolean; isAuthError?: boolean }
  ) {
    super(message);
    this.name = 'GoogleChatApiError';
    this.status = status;
    this.isAppNotConfigured = Boolean(options?.isAppNotConfigured);
    this.isAuthError = Boolean(options?.isAuthError);
    if (this.isAppNotConfigured) {
      this.consoleUrl = GOOGLE_CHAT_CONSOLE_URL;
    }
  }
}

async function parseChatError(res: Response, fallback: string): Promise<GoogleChatApiError> {
  let rawMessage = fallback;
  try {
    const data = await res.json();
    rawMessage = data?.error?.message || fallback;
  } catch {
    // keep fallback message
  }

  const lower = rawMessage.toLowerCase();
  const isAppNotConfigured =
    res.status === 404 &&
    (lower.includes('google chat app not found') ||
      lower.includes('chat app') ||
      lower.includes('configure the app'));

  if (isAppNotConfigured) {
    return new GoogleChatApiError(
      'Google Chat app not found. Turn on the Chat API and configure the app name, avatar URL, and description in Google Cloud Console before calling the API.',
      404,
      { isAppNotConfigured: true }
    );
  }

  if (res.status === 401 || res.status === 403) {
    return new GoogleChatApiError(
      rawMessage ||
        'Access denied. Google Chat requires a Business or Enterprise Google Workspace account and granted Chat permissions.',
      res.status,
      { isAuthError: true }
    );
  }

  return new GoogleChatApiError(rawMessage, res.status);
}

export async function listChatSpaces(accessToken: string): Promise<GoogleChatSpace[]> {
  const res = await fetch('https://chat.googleapis.com/v1/spaces?pageSize=50', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    throw await parseChatError(res, 'Failed to list Google Chat spaces.');
  }

  const data = await res.json();
  return Array.isArray(data.spaces) ? data.spaces : [];
}

export async function listSpaceMessages(
  accessToken: string,
  spaceName: string
): Promise<GoogleChatMessage[]> {
  const res = await fetch(
    `https://chat.googleapis.com/v1/${spaceName}/messages?pageSize=20&orderBy=createTime%20desc`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    throw await parseChatError(res, 'Failed to load messages for this space.');
  }

  const data = await res.json();
  const messages: GoogleChatMessage[] = Array.isArray(data.messages) ? data.messages : [];
  return messages.reverse();
}

export async function sendChatMessage(
  accessToken: string,
  spaceName: string,
  text: string
): Promise<GoogleChatMessage> {
  const res = await fetch(`https://chat.googleapis.com/v1/${spaceName}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text }),
  });

  if (!res.ok) {
    throw await parseChatError(res, 'Failed to send message to Google Chat.');
  }

  return res.json();
}
