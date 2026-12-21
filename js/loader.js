// Nạp song song các file HTML con trong partials/ và gắn thẳng vào DOM

export async function loadPartials() {
  const slots = Array.from(document.querySelectorAll("[data-partial]"));
  if (!slots.length) return;

  const loaded = await Promise.all(
    slots.map(async (slot) => {
      const url = slot.dataset.partial;
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Không thể nạp partial "${url}" (HTTP ${response.status})`);
      }
      const html = await response.text();
      return { slot, html };
    })
  );

  // Thay thế đồng loạt sau khi tải xong hết để tránh giao diện hiện giật từng mảnh
  for (const { slot, html } of loaded) {
    slot.outerHTML = html;
  }
}