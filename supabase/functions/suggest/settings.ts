export type CloudflareSettings = {
  apiUrl: string;
  accountId: string;
  token: string;
};

export type Settings = {
  supabaseUrl: string;
  /** Undefined until the owner has saved both secrets. */
  cloudflare: CloudflareSettings | undefined;
};

const CLOUDFLARE_API_URL = 'https://api.cloudflare.com/client/v4';

export function readSettings(
  readVariable: (name: string) => string | undefined,
): Settings {
  const read = (name: string) => readVariable(name)?.trim() ?? '';
  const accountId = read('CLOUDFLARE_ACCOUNT_ID');
  const token = read('CLOUDFLARE_AI_TOKEN');
  return {
    supabaseUrl: read('SUPABASE_URL'),
    cloudflare:
      accountId && token
        ? {
            apiUrl: read('CLOUDFLARE_API_URL') || CLOUDFLARE_API_URL,
            accountId,
            token,
          }
        : undefined,
  };
}
