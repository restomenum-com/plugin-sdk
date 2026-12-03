// product.created — Ürün oluşturuldu. Katalogda yeni ürün açıldı.
// envelope.data (gerçek): { id, title, menuDescription(ana dil açıklaması, salt okunur), category(kategori ID'si — ad değil), price, tax, active,
//   image(CDN URL|null), barcode, barcodeType, stock, languages?, options[]{ id?, title, min, max, multiple, choices[]{ id, title, price } } }
// created/updated/deleted aynı şekil; yalnız type farklı. NOT: cost/recete ASLA gelmez (ticari sır).
// Önerilen scope: products:read.
export async function onProductCreated(envelope, ctx = {}) {
  const data = envelope.data;
  ctx.log?.(`product.created: ${data.id} "${data.title}" fiyat=${data.price} kategori=${data.category}`);
  // Eski/legacy kayıtlarda alan tümden düşebilir; SDK 5.0.0+ eksik/bozuk sayıyı null verir = bilinmiyor (0 DEĞİL, uydurma 0 yazma).
  ctx.log?.(`  aktif=${data.active} stok=${data.stock ?? "bilinmiyor"} kdv=${data.tax ?? "bilinmiyor"}`);
  // options[].min/max bazı kayıtlarda string gelebilir; choices[].id number — dayanıklı parse et.
  if (data.options?.length) ctx.log?.(`  ${data.options.length} seçenek grubu`);
  // (opsiyonel) tam/güncel ürünü Callback API'den çek: const fresh = await ctx.client?.products.get(data.id);
  // Kendi menü aynanı güncelle… (idempotency webhookRoute'ta envelope.id ile sağlanır).
}
