import { supabase } from "./supabase";

/** The Apps Script (on droosmng@gmail.com) sends; the site only asks it to. */
export async function askScript<T>(
  payload: Record<string, unknown>,
): Promise<T> {
  const { data: urlRow } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", "sheets_webapp_url")
    .maybeSingle();
  const url = urlRow?.value as string | undefined;
  if (!url)
    throw { message: "محتاج «لينك السكريبت» في التقارير ← ربط الشيتات." };
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw { message: "ادخل الموقع تاني" };
  const res = await fetch(url, {
    method: "POST",
    body: JSON.stringify({ access_token: token, ...payload }),
  });
  const out = (await res.json().catch(() => null)) as
    ({ ok: boolean; error?: string } & T) | null;
  // the script's own words (often English, from Google): shown as they are, not hidden behind «حصلت مشكلة»
  if (!out?.ok)
    throw {
      message: out?.error ? `السكريبت رد: ${out.error}` : "السكريبت مردش",
    };
  return out;
}
