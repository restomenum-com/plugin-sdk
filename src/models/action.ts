// Senkron aksiyon/hook isteği + yanıt sözleşmesi.
import type { Environment } from '../config.js';
import type { RequestActor } from './identity/requestActor.js';

export interface ActionRequest {
  id: string;
  type?: string;
  hook: string;
  tenantId: string;
  /**
   * Teslimin ortamı ('sandbox' | 'production') — her imzalı gövdede gelir. Header'daki
   * `X-Restomenum-Environment` imzasız kolaylık kopyasıdır — daima bu alanı kullan.
   */
  environment?: Environment;
  slot?: string;
  target: { type?: string; id: string };
  actor: RequestActor;
  /**
   * ⚠️ **OPSİYONEL — FALLBACK ZORUNLU.** Çağıranın **arayüz dili** (işletme ayarı değil: metni
   * OKUYACAK kişinin gördüğü dil). BCP-47 birincil alt-etiketi, küçük harf — `"de"`, `"tr"`, `"en"`.
   * Bölge alt-etiketi **üretilmez** (`de-DE` gelmez).
   *
   * **Ne için:** yanıttaki `message` düğmeye basan kişinin ekranında (toast/popup) gösterilir;
   * o metni bu dile göre yerelleştir.
   *
   * **Yoksa alan HİÇ GELMEZ** (`null` da değil): değer istemciden geldiği için platformun bildiği
   * dillere whitelist ediliyor, tanınmazsa konmuyor. "Her zaman gelir" varsayma — kendi varsayılan
   * diline düş.
   */
  locale?: string;
  /**
   * Form alanları — **yalnız** `type:"form"` butonlarında ve gate (before-hook) formlarında dolu (`ui:form` scope).
   * key → alan değeri; değer tipi alan tipine göre: text/textarea/select/date → string, number → number, checkbox → boolean.
   */
  formData?: Record<string, string | number | boolean>;
  occurredAt?: number;
  /**
   * **İleriye dönük (additive) alanlar** — platformun sonradan eklediği ve bu SDK sürümünün henüz
   * tanımadığı üst-seviye alanlar. Gövde imzalıdır → tanımadığın alan da özgündür; `unknown`
   * olarak okunur, kullanmadan önce tipini daralt.
   */
  [extra: string]: unknown;
}

export type ActionLevel = 'info' | 'success' | 'warning' | 'error';
export type ActionDisplay = 'toast' | 'popup';

/** Action ucunun döndüğü kanonik yanıt. `message` düz metindir (HTML değil). */
export interface ActionResponse {
  success: boolean;
  message: string;
  level?: ActionLevel;
  display?: ActionDisplay;
  data?: unknown;
}

/** Action yanıtı üretici (varsayılan display: toast). */
export function actionResponse(
  success: boolean,
  message: string,
  options: { level?: ActionLevel; display?: ActionDisplay; data?: unknown } = {},
): ActionResponse {
  const response: ActionResponse = { success, message, display: options.display ?? 'toast' };
  if (options.level !== undefined) response.level = options.level;
  if (options.data !== undefined) response.data = options.data;
  return response;
}
