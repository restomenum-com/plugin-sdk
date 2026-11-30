// Ortam yapılandırması — TEK kaynak. process.env yalnız burada okunur; başka dosya env'e dokunmaz.

const port = Number(process.env.PORT || 3000);

export const config = {
  port,
  // API kökü NORMALDE yapılandırılmaz: her kurulumun ORTAMINDAN çözülür (connect'in `environment`
  // parametresi / imzalı gövdedeki `environment` → SDK BASES). Tek bir köke sabitlemek, aynı eklentiyi
  // hem sandbox hem production'da kurulu tenant'larda YANLIŞ kökle konuşmaya yol açar.
  // RESTOMENUM_BASE yalnız YEREL GELİŞTİRME/proxy için bir override'dır; verilmezse undefined kalır.
  restomenumBase: process.env.RESTOMENUM_BASE ? process.env.RESTOMENUM_BASE.replace(/\/+$/, '') : undefined,
  // Portal'dan alınan plugin kimlikleri
  clientId: process.env.CLIENT_ID || '',
  clientSecret: process.env.CLIENT_SECRET || '',
  // Bu sunucunun herkese açık https kökü (manifest webhookUrl/connectUrl ile aynı registered domain)
  publicUrl: (process.env.PUBLIC_URL || `http://localhost:${port}`).replace(/\/+$/, ''),
  // (ops.) Geliştirme tetiği POST /test/messaging-send için parola (≥32 karakter). Tanımlı değilse uç KAPALI.
  testSendToken: process.env.TEST_SEND_TOKEN || '',
  // İmza replay penceresi SDK varsayılanıdır (±5 dk, SIGNATURE_TOLERANCE_SEC) — burada ayar gerekmez.
};

/** Zorunlu yapılandırma eksikse uyar (başlatmayı engellemez — placeholder ile çalışılabilir). */
export function assertConfig() {
  const missing = ['clientId', 'clientSecret'].filter((k) => !config[k]);
  if (missing.length) {
    console.warn(`⚠ eksik config: ${missing.join(', ')} — .env doldur (portal → eklenti → Client Secret üret).`);
  }
}
