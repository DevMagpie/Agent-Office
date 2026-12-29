import type { OllamaSettings, OllamaStatus } from '../src/simulation/types';

export interface OllamaChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const BLOCKED_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
]);

/**
 * Validates a user-configured Ollama server URL.
 * Allows http/https (including localhost/LAN since Ollama is typically self-hosted locally),
 * while blocking credentials in URLs and cloud instance metadata endpoints.
 */
export function validateOllamaBaseUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('Ollama base URL is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Ollama base URL must be a valid http:// or https:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Ollama base URL must use http:// or https://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credentials are not allowed inside the Ollama base URL.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(hostname) || hostname.startsWith('169.254.')) {
    throw new Error('Blocked metadata endpoint host.');
  }
  return new URL(parsed.origin);
}

export async function probeOllama(settings: OllamaSettings): Promise<OllamaStatus> {
  const checkedAt = new Date().toISOString();
  let originUrl: URL;
  try {
    originUrl = validateOllamaBaseUrl(settings.baseUrl);
  } catch (err) {
    return {
      connected: false,
      baseUrl: settings.baseUrl,
      models: [],
      error: err instanceof Error ? err.message : 'Invalid Ollama URL',
      checkedAt,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const tagsRes = await fetch(new URL('/api/tags', originUrl), {
      method: 'GET',
      signal: controller.signal,
    });

    if (!tagsRes.ok) {
      return {
        connected: false,
        baseUrl: originUrl.origin,
        models: [],
        error: `Ollama responded with HTTP ${tagsRes.status}`,
        checkedAt,
      };
    }

    const tagsData = (await tagsRes.json()) as {
      models?: Array<{ name?: string; model?: string }>;
    };
    const models = (tagsData.models ?? [])
      .map((m) => m.name || m.model || '')
      .filter(Boolean);

    let version: string | undefined;
    try {
      const verRes = await fetch(new URL('/api/version', originUrl), {
        method: 'GET',
        signal: controller.signal,
      });
      if (verRes.ok) {
        const verData = (await verRes.json()) as { version?: string };
        version = verData.version;
      }
    } catch {
      // Version endpoint is optional
    }

    return {
      connected: true,
      baseUrl: originUrl.origin,
      models,
      version,
      checkedAt,
    };
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'Connection timed out reaching Ollama server.'
        : 'Ollama server unreachable. Start Ollama locally or configure a reachable URL.';
    return {
      connected: false,
      baseUrl: originUrl.origin,
      models: [],
      error: message,
      checkedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function chatWithOllama(
  settings: OllamaSettings,
  model: string,
  messages: OllamaChatMessage[],
  signal?: AbortSignal,
): Promise<{ content: string; model: string }> {
  const originUrl = validateOllamaBaseUrl(settings.baseUrl);
  const chosenModel = model.trim() || settings.defaultModel.trim();
  if (!chosenModel) {
    throw new Error('No Ollama model configured.');
  }

  const controller = new AbortController();
  const timeoutMs = Math.max(5, settings.timeoutSeconds || 60) * 1000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      throw new Error('WALL_TIME_EXCEEDED');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetch(new URL('/api/chat', originUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: chosenModel,
        messages,
        stream: false,
        format: 'json',
        options: {
          temperature: settings.temperature ?? 0.7,
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Ollama HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      message?: { content?: string };
      response?: string;
      model?: string;
    };

    const content = data.message?.content ?? data.response ?? '';
    return { content, model: data.model ?? chosenModel };
  } catch (err) {
    if (signal?.aborted) {
      throw new Error('WALL_TIME_EXCEEDED');
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('WALL_TIME_EXCEEDED');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}
