export async function optimizeReceiptImage(
  file: File,
  maxSide = 1600
): Promise<File> {
  // Skip non-standard formats (e.g. HEIC) that canvas may not decode on desktop browsers
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".heic") || lowerName.endsWith(".heif")) {
    return file;
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = objectUrl;
      });

      const { naturalWidth: w, naturalHeight: h } = img;
      if (!w || !h) return file;

      // If already compact and under 1.2MB, send as-is
      if (Math.max(w, h) <= maxSide && file.size <= 1_200_000) {
        return file;
      }

      const scale = Math.min(1, maxSide / Math.max(w, h));
      const targetW = Math.max(1, Math.round(w * scale));
      const targetH = Math.max(1, Math.round(h * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.88)
      );
      if (!blob) return file;

      const baseName = file.name.replace(/\.[^.]+$/, "") || "receipt";
      return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return file;
  }
}

export async function generateSampleReceiptFile(): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = 560;
  canvas.height = 820;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas context unavailable");
  }

  ctx.fillStyle = "#fcfbf7";
  ctx.fillRect(0, 0, 560, 820);

  const fontFamily =
    '"Meiryo", "Yu Gothic", "Hiragino Sans", "Malgun Gothic", sans-serif';

  let y = 55;
  ctx.fillStyle = "#141414";
  ctx.font = `bold 25px ${fontFamily}`;
  ctx.fillText("【 領 収 書 】", 180, y);

  y += 46;
  ctx.fillStyle = "#1e1e1e";
  ctx.font = `bold 19px ${fontFamily}`;
  ctx.fillText("店舗名: セブン-イレブン 新宿西口店", 40, y);

  y += 30;
  ctx.fillStyle = "#3c3c3c";
  ctx.font = `17px ${fontFamily}`;
  ctx.fillText("TEL: 03-1234-5678   レジNo: 02", 40, y);

  y += 28;
  const todayStr = new Date().toISOString().slice(0, 10);
  ctx.fillText(`ご利用日時: ${todayStr} 12:45`, 40, y);

  y += 22;
  ctx.strokeStyle = "#666666";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(35, y);
  ctx.lineTo(525, y);
  ctx.stroke();

  y += 28;
  ctx.fillStyle = "#141414";
  ctx.font = `bold 18px ${fontFamily}`;
  ctx.fillText("品目名", 40, y);
  ctx.fillText("単価", 300, y);
  ctx.fillText("数量", 385, y);
  ctx.fillText("金額", 455, y);

  y += 14;
  ctx.strokeStyle = "#999999";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(35, y);
  ctx.lineTo(525, y);
  ctx.stroke();

  y += 32;
  const sampleItems = [
    ["明治 チョコ牛乳 300ml", "¥180", "1", "¥180", ""],
    ["直巻おにぎり ツナマヨ", "¥160", "2", "¥290", "  (セット値引 -¥30)"],
    ["ポテトチップス うすしお", "¥170", "1", "¥150", "  (クーポン割引 -¥20)"],
    ["除菌ウェットティッシュ", "¥220", "1", "¥220", ""],
    ["指定ゴミ袋 20L (10枚)", "¥150", "1", "¥150", ""],
  ];

  ctx.font = `17px ${fontFamily}`;
  for (const [name, unitP, qty, amt, discLine] of sampleItems) {
    ctx.fillStyle = "#191919";
    ctx.fillText(name, 40, y);
    ctx.fillText(unitP, 300, y);
    ctx.fillText(qty, 398, y);
    ctx.fillText(amt, 455, y);
    y += 28;
    if (discLine) {
      ctx.fillStyle = "#b42828";
      ctx.fillText(discLine, 45, y);
      y += 28;
    } else {
      y += 10;
    }
  }

  y += 8;
  ctx.strokeStyle = "#666666";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(35, y);
  ctx.lineTo(525, y);
  ctx.stroke();

  y += 32;
  ctx.fillStyle = "#323232";
  ctx.font = `17px ${fontFamily}`;
  ctx.fillText("小計 (税抜・割引後)", 40, y);
  ctx.fillText("¥910", 450, y);

  y += 30;
  ctx.fillText("消費税等 (8%/10%)", 40, y);
  ctx.fillText("¥80", 460, y);

  y += 40;
  ctx.fillStyle = "#0a0a0a";
  ctx.font = `bold 24px ${fontFamily}`;
  ctx.fillText("合計金額 (税込)", 40, y);
  ctx.fillText("¥990", 435, y);

  y += 24;
  ctx.strokeStyle = "#999999";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(35, y);
  ctx.lineTo(525, y);
  ctx.stroke();

  y += 32;
  ctx.fillStyle = "#1e1e1e";
  ctx.font = `17px ${fontFamily}`;
  ctx.fillText("決済手段: クレジットカード (一括)", 40, y);

  y += 28;
  ctx.fillStyle = "#3c3c3c";
  ctx.fillText("承認番号: 40928174", 40, y);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("Failed to generate sample image"));
    }, "image/png");
  });

  return new File([blob], `sample_receipt_${Date.now()}.png`, {
    type: "image/png",
  });
}
