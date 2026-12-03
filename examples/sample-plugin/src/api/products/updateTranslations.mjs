// POST /plugin-api/products/update-translations — Ürünün çoklu dil metinleri. Scope: translations:write (products:write açmaz).
// SDK 5.0.0+: client.products.updateTranslations({ id, languages }) -> { id, languages }
// Anahtar dil kodu DEĞİL ülke kodudur (İngilizce US; liste: SDK TRANSLATION_LANGUAGES). null o dili siler; gönderilmeyen dil korunur.
// Bu fonksiyon ürünü OKUMAZ: kayıtlı çeviriyi çağıran verir — ör. product.updated olayının data.languages'i (olay verisi
// products:read ister; izin yoksa veri boş {} gelir → o durumda current vermeden doğrudan yaz).
// ⚠ product.updated işleyicisinden çağırırken current'ı MUTLAKA ver: karşılaştırmasız yazma olayı yeniden tetikler (döngü).

/** Yalnız kayıttakinden farklı alanlar kalır: aynı metni yazmak product.updated'ı yeniden tetikler (döngü). */
function changedLanguages(current, wanted) {
  const changed = {};
  for (const [key, entry] of Object.entries(wanted)) {
    const saved = current?.[key];
    if (entry === null) {
      if (saved) changed[key] = null;
      continue;
    }
    // Mağaza başlığı kırpar (açıklamayı kırpmaz): kırpılmadan karşılaştırılırsa "Tea " her seferinde yeniden yazılırdı.
    const stored = typeof entry.title === 'string' ? { ...entry, title: entry.title.trim() } : entry;
    const fields = Object.fromEntries(Object.entries(stored).filter(([field, text]) => saved?.[field] !== text));
    if (Object.keys(fields).length > 0) changed[key] = fields;
  }
  return changed;
}

/**
 * `current` (kayıtlı çeviriler) verilirse yalnız değişeni yazar; değişen yoksa yazmaz, null döner.
 * `current` verilmezse karşılaştırma yapılmaz, istenen olduğu gibi yazılır (olay döngüsü riski olan akışta current ver).
 */
export async function updateTranslations(client, { id, languages, current }) {
  const changed = current === undefined ? languages : changedLanguages(current, languages);
  if (Object.keys(changed).length === 0) return null;
  return client.products.updateTranslations({ id, languages: changed });
}
