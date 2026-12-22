export interface MobileStatus {
  ip: string;
  code: string;
  fingerprint: string;
  paired: boolean;
  online: boolean;
  phone: {
    Device: string;
    Battery: number;
    Call: string;
    CallID: string;
    Result: string;
    Messages: { ID: string; Sender: string; Text: string }[] | null;
  };
  files: { ID: string; Name: string; Size: number }[] | null;
}

export async function mobile(Kind?: string, Target = '', Text = ''): Promise<MobileStatus> {
  const r = await fetch(
    '/api/kernel/mobile',
    Kind
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ Kind, Target, Text }),
        }
      : { cache: 'no-store' },
  );
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}
